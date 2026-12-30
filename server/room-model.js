/** Server-owned lobby room state. Network handlers must never accept this object from clients. */
export const ROOM_STATE = Object.freeze({
  WAITING: "waiting",
  COUNTDOWN: "countdown",
  IN_MATCH: "in_match",
});

export const ROOM_LIMITS = Object.freeze({
  MIN_PLAYERS_TO_START: 2,
  MIN_CONFIGURED_PLAYERS: 3,
  DEFAULT_MAX_PLAYERS: 20,
  // Engine ceiling for local capacity probes. Deployment configuration still caps rooms at 32.
  MAX_CONFIGURED_PLAYERS: 60,
  MAX_ACTIVE_ROOMS: 1_000,
});

export const SCORING_MODES = Object.freeze(["pairwise", "collective", "hybrid"]);

/** A team matchup must cover the current roster exactly once. */
export function validScoringRoster(players, mode, teams) {
  if (mode === "pairwise") return teams === undefined;
  if (!SCORING_MODES.includes(mode) || !Array.isArray(teams) || teams.length !== 2) return false;
  const remaining = new Set(players.map(player => player.playerId));
  for (const team of teams) {
    if (!Array.isArray(team) || !team.length || team.length > remaining.size) return false;
    for (const id of team) if (!remaining.delete(id)) return false;
  }
  return remaining.size === 0;
}

export const DEFAULT_SCORING_MODE = "pairwise";

export const MATCH_SETTING_LIMITS = Object.freeze({
  MIN_CUSTOM_ROUNDS: 1,
  MAX_CUSTOM_ROUNDS: 1_000,
  TURN_TIMER_SECONDS: Object.freeze([30, 60, 90]),
});

const ROOM_STATES = new Set(Object.values(ROOM_STATE));
const ROOM_TRANSITIONS = new Map([
  [ROOM_STATE.WAITING, new Set([ROOM_STATE.COUNTDOWN])],
  [ROOM_STATE.COUNTDOWN, new Set([ROOM_STATE.WAITING, ROOM_STATE.IN_MATCH])],
  [ROOM_STATE.IN_MATCH, new Set()],
]);

/**
 * Build the initial internal room record from server-assigned room and host data.
 * Code generation and client-facing room creation belong to M2-02.
 */
export function createRoomRecord({ code, host, createdAt = Date.now(), maxPlayers = ROOM_LIMITS.DEFAULT_MAX_PLAYERS }) {
  if (typeof code !== "string" || code.trim().length === 0) {
    throw new TypeError("Room code must be a non-empty string.");
  }
  if (!host || typeof host.playerId !== "string" || !host.playerId ||
      typeof host.displayName !== "string" || !host.displayName.trim() ||
      typeof host.socketId !== "string" || !host.socketId) {
    throw new TypeError("Room host must have a server player ID, display name, and socket ID.");
  }
  if (!Number.isFinite(createdAt) || createdAt < 0) {
    throw new TypeError("Room creation time must be a non-negative timestamp.");
  }
  if (!Number.isInteger(maxPlayers) || maxPlayers < ROOM_LIMITS.MIN_CONFIGURED_PLAYERS || maxPlayers > ROOM_LIMITS.MAX_CONFIGURED_PLAYERS) {
    throw new RangeError(`maxPlayers must be between ${ROOM_LIMITS.MIN_CONFIGURED_PLAYERS} and ${ROOM_LIMITS.MAX_CONFIGURED_PLAYERS}.`);
  }

  const normalizedCode = code.trim().toUpperCase();
  const player = {
    playerId: host.playerId,
    displayName: host.displayName.trim(),
    socketId: host.socketId,
    ready: false,
    joinOrder: 0,
  };

  return {
    code: normalizedCode,
    maxPlayers,
    state: ROOM_STATE.WAITING,
    hostPlayerId: player.playerId,
    players: [player],
    settings: { scoringMode: DEFAULT_SCORING_MODE, rounds: 5, turnTimerSeconds: null, visibility: "private" },
    createdAt,
  };
}

/** Return a JSON-safe projection that contains no transport or internal fields. */
export function serializePublicRoom(room) {
  assertRoomRecord(room);
  return {
    code: room.code,
    state: room.state,
    hostPlayerId: room.hostPlayerId,
    settings: structuredClone(room.settings),
    players: [...room.players]
      .sort((left, right) => left.joinOrder - right.joinOrder)
      .map((player) => ({
        playerId: player.playerId,
        displayName: player.displayName,
        isHost: player.playerId === room.hostPlayerId,
        ready: player.ready,
        connected: typeof player.socketId === "string" && player.socketId.length > 0,
      })),
  };
}

/**
 * Validate a room at the ownership boundary before it enters the in-memory registry.
 * Internal room records remain mutable to trusted server-side services only.
 */
export function assertRoomRecord(room) {
  if (!room || typeof room !== "object" || typeof room.code !== "string" || !room.code) {
    throw new TypeError("Room record must have a code.");
  }
  if (room.code !== room.code.trim().toUpperCase()) {
    throw new TypeError("Room code must be normalized to uppercase.");
  }
  if (!ROOM_STATES.has(room.state)) {
    throw new TypeError("Room record has an unsupported state.");
  }
  const maxPlayers = room.maxPlayers ?? ROOM_LIMITS.DEFAULT_MAX_PLAYERS;
  if (!Number.isInteger(maxPlayers) || maxPlayers < ROOM_LIMITS.MIN_CONFIGURED_PLAYERS || maxPlayers > ROOM_LIMITS.MAX_CONFIGURED_PLAYERS ||
      !Array.isArray(room.players) || room.players.length === 0 || room.players.length > maxPlayers) {
    throw new TypeError(`Room must contain between 1 and ${maxPlayers} players.`);
  }
  const playerIds = new Set();
  const joinOrders = new Set();
  for (const player of room.players) {
    if (!player || typeof player.playerId !== "string" || !player.playerId ||
        typeof player.displayName !== "string" || !player.displayName.trim() || player.displayName !== player.displayName.trim() ||
        !(player.socketId === null || (typeof player.socketId === "string" && player.socketId.length > 0)) ||
        typeof player.ready !== "boolean" || !Number.isInteger(player.joinOrder) || player.joinOrder < 0) {
      throw new TypeError("Room contains an invalid player record.");
    }
    if (playerIds.has(player.playerId) || joinOrders.has(player.joinOrder)) {
      throw new TypeError("Room player IDs and join order values must be unique.");
    }
    playerIds.add(player.playerId);
    joinOrders.add(player.joinOrder);
  }
  if (!room.players.some((player) => player.playerId === room.hostPlayerId)) {
    throw new TypeError("Room host must be a member of the room.");
  }
  if (!room.settings || typeof room.settings !== "object" ||
      !SCORING_MODES.includes(room.settings.scoringMode) ||
      !(room.settings.rounds === null || (Number.isInteger(room.settings.rounds) &&
        room.settings.rounds >= MATCH_SETTING_LIMITS.MIN_CUSTOM_ROUNDS &&
        room.settings.rounds <= MATCH_SETTING_LIMITS.MAX_CUSTOM_ROUNDS)) ||
      !(room.settings.turnTimerSeconds === null || MATCH_SETTING_LIMITS.TURN_TIMER_SECONDS.includes(room.settings.turnTimerSeconds)) ||
      !["public", "private"].includes(room.settings.visibility)) {
    throw new TypeError("Room settings are incomplete or invalid.");
  }
  if (!Number.isFinite(room.createdAt) || room.createdAt < 0) {
    throw new TypeError("Room creation time must be a non-negative timestamp.");
  }
  return room;
}

/** Apply one legal lifecycle transition; business preconditions belong to the caller. */
export function transitionRoomState(room, nextState) {
  assertRoomRecord(room);
  if (!ROOM_STATES.has(nextState) || !ROOM_TRANSITIONS.get(room.state).has(nextState)) {
    throw new Error(`Room cannot transition from ${room.state} to ${nextState}.`);
  }
  room.state = nextState;
  return room;
}

/** Promote the earliest eligible member and report whether host ownership changed. */
export function promoteRoomHost(room, { connectedOnly = false } = {}) {
  const currentHost = room.players.find((player) => player.playerId === room.hostPlayerId);
  if (connectedOnly && currentHost && currentHost.socketId !== null) return false;

  const successor = room.players
    .filter((player) => player.playerId !== room.hostPlayerId &&
      (!connectedOnly || player.socketId !== null))
    .sort((left, right) => Number(left.socketId === null) - Number(right.socketId === null) ||
      left.joinOrder - right.joinOrder)[0];
  if (!successor) return false;

  room.hostPlayerId = successor.playerId;
  return true;
}

/**
 * Process-local registry for trusted server services. It does not generate room codes
 * or handle network events; Socket.IO handlers delegate to services around this model.
 */
export class RoomRegistry {
  #rooms = new Map();
  #roomBySocketId = new Map();
  #maxRooms;
  #maxPlayers;

  constructor({ maxRooms = ROOM_LIMITS.MAX_ACTIVE_ROOMS, maxPlayers = ROOM_LIMITS.DEFAULT_MAX_PLAYERS } = {}) {
    if (!Number.isInteger(maxRooms) || maxRooms < 1 || maxRooms > ROOM_LIMITS.MAX_ACTIVE_ROOMS) {
      throw new RangeError(`maxRooms must be between 1 and ${ROOM_LIMITS.MAX_ACTIVE_ROOMS}.`);
    }
    this.#maxRooms = maxRooms;
    if (!Number.isInteger(maxPlayers) || maxPlayers < ROOM_LIMITS.MIN_CONFIGURED_PLAYERS || maxPlayers > ROOM_LIMITS.MAX_CONFIGURED_PLAYERS) {
      throw new RangeError(`maxPlayers must be between ${ROOM_LIMITS.MIN_CONFIGURED_PLAYERS} and ${ROOM_LIMITS.MAX_CONFIGURED_PLAYERS}.`);
    }
    this.#maxPlayers = maxPlayers;
  }

  get size() {
    return this.#rooms.size;
  }

  get maxRooms() {
    return this.#maxRooms;
  }

  get maxPlayers() { return this.#maxPlayers; }

  add(room) {
    assertRoomRecord(room);
    if (room.maxPlayers !== this.#maxPlayers) {
      throw new Error("Room capacity must match the registry configuration.");
    }
    if (this.#rooms.has(room.code)) {
      throw new Error("Room code is already registered.");
    }
    if (this.#rooms.size >= this.#maxRooms) {
      throw new Error("Active room limit reached.");
    }

    const socketIds = room.players
      .map((player) => player.socketId)
      .filter((socketId) => typeof socketId === "string" && socketId.length > 0);
    if (new Set(socketIds).size !== socketIds.length || socketIds.some((id) => this.#roomBySocketId.has(id))) {
      throw new Error("A socket can belong to only one registered room.");
    }

    this.#rooms.set(room.code, room);
    for (const socketId of socketIds) this.#roomBySocketId.set(socketId, room.code);
    return room;
  }

  getByCode(code) {
    return this.#rooms.get(typeof code === "string" ? code.trim().toUpperCase() : "");
  }

  getForSocket(socketId) {
    const code = this.#roomBySocketId.get(socketId);
    return code ? this.#rooms.get(code) : undefined;
  }

  markDisconnected(socketId, disconnectedAt = Date.now()) {
    const room = this.getForSocket(socketId);
    const player = room?.players.find((member) => member.socketId === socketId);
    if (!room || !player) return undefined;
    this.#roomBySocketId.delete(socketId);
    player.socketId = null;
    player.disconnectedAt = disconnectedAt;
    return { room, player };
  }

  resumePlayer(socketId, reconnectTokenHash, rotatedTokenHash) {
    if (this.#roomBySocketId.has(socketId)) return undefined;
    for (const room of this.#rooms.values()) {
      const player = room.players.find((member) => member.reconnectTokenHash === reconnectTokenHash);
      if (!player || player.socketId !== null) continue;
      player.socketId = socketId;
      player.reconnectTokenHash = rotatedTokenHash;
      delete player.disconnectedAt;
      this.#roomBySocketId.set(socketId, room.code);
      return { room, player };
    }
    return undefined;
  }

  findPlayerByReconnectTokenHash(reconnectTokenHash) {
    for (const room of this.#rooms.values()) {
      const player = room.players.find((member) => member.reconnectTokenHash === reconnectTokenHash);
      if (player) return { room, player };
    }
    return undefined;
  }

  /** Include closing sockets so the service can reject overlap as retryable. */
  findPlayerByPendingReconnectTokenHash(reconnectTokenHash) {
    for (const room of this.#rooms.values()) {
      const player = room.players.find((member) => member.previousReconnectTokenHash === reconnectTokenHash);
      if (player) return { room, player };
    }
    return undefined;
  }

  expireDisconnectedPlayer(reconnectTokenHash) {
    for (const room of this.#rooms.values()) {
      const playerIndex = room.players.findIndex((member) => member.reconnectTokenHash === reconnectTokenHash);
      if (playerIndex < 0) continue;
      const player = room.players[playerIndex];
      if (player.socketId !== null) return undefined;
      room.players.splice(playerIndex, 1);
      const wasHost = player.playerId === room.hostPlayerId;
      const closed = room.players.length === 0;
      const hostChanged = wasHost && !closed && promoteRoomHost(room);
      if (closed) this.#forgetRoom(room);
      return { room, player, closed, hostChanged };
    }
    return undefined;
  }

  addPlayer(code, player) {
    const room = this.getByCode(code);
    if (!room) throw new Error("Room is not registered.");
    if (room.players.length >= room.maxPlayers) throw new Error("Room is full.");
    if (typeof player?.socketId !== "string" || this.#roomBySocketId.has(player.socketId)) {
      throw new Error("A socket can belong to only one registered room.");
    }

    assertRoomRecord({ ...room, players: [...room.players, player] });
    room.players.push(player);
    this.#roomBySocketId.set(player.socketId, room.code);
    return room;
  }

  leaveForSocket(socketId) {
    const room = this.getForSocket(socketId);
    if (!room) return undefined;

    const playerIndex = room.players.findIndex((player) => player.socketId === socketId);
    if (playerIndex < 0) {
      this.#roomBySocketId.delete(socketId);
      return undefined;
    }

    const [player] = room.players.splice(playerIndex, 1);
    const remainingPlayers = [...room.players];
    const wasHost = player.playerId === room.hostPlayerId;
    const closed = room.players.length === 0;
    const hostChanged = wasHost && !closed && promoteRoomHost(room);
    this.#roomBySocketId.delete(socketId);
    if (closed) this.#forgetRoom(room);

    return { room, player, remainingPlayers, closed, hostChanged };
  }

  /** Delete a room only after its last player has been removed by the owning service. */
  removeEmpty(code) {
    const room = this.getByCode(code);
    if (!room || room.players.length !== 0) return false;

    this.#forgetRoom(room);
    return true;
  }

  #forgetRoom(room) {
    this.#rooms.delete(room.code);
    for (const player of room.players) {
      if (player.socketId && this.#roomBySocketId.get(player.socketId) === room.code) {
        this.#roomBySocketId.delete(player.socketId);
      }
    }
  }
}
