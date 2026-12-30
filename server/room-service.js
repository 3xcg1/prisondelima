import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { ValidationError } from "./errors.js";
import { validScoringRoster, ROOM_LIMITS, ROOM_STATE, createRoomRecord, promoteRoomHost, transitionRoomState } from "./room-model.js";

export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_ATTEMPTS = 5;
const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);
export const RECONNECT_GRACE_MS = 30_000;

function hashReconnectToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function issueReconnectTokenForSocket({ registry, socketId }) {
  const room = registry.getForSocket(socketId);
  const player = room?.players.find((member) => member.socketId === socketId);
  if (!room || !player) throw new ValidationError("This connection is not in a room.", "NOT_IN_ROOM");
  const reconnectToken = randomBytes(32).toString("base64url");
  player.reconnectTokenHash = hashReconnectToken(reconnectToken);
  return reconnectToken;
}

export function disconnectRoomMemberForSocket({ registry, socketId, now = Date.now }) {
  const result = registry.markDisconnected(socketId, now());
  if (!result) return undefined;
  const wasHost = result.player.playerId === result.room.hostPlayerId;
  const countdownCancelled = result.room.state === ROOM_STATE.COUNTDOWN && Boolean(cancelRoomCountdown(result.room));
  const hostChanged = wasHost && result.room.state !== ROOM_STATE.IN_MATCH &&
    promoteRoomHost(result.room, { connectedOnly: true });
  return { ...result, wasHost, hostChanged, countdownCancelled };
}

export function resumeRoomPlayerForSocket({ registry, socketId, reconnectToken, now = Date.now }) {
  if (registry.getForSocket(socketId)) {
    throw new ValidationError("This connection already belongs to a room.", "ALREADY_IN_ROOM");
  }
  const reconnectTokenHash = hashReconnectToken(reconnectToken);
  const existing = registry.findPlayerByReconnectTokenHash(reconnectTokenHash) ||
    registry.findPlayerByPendingReconnectTokenHash(reconnectTokenHash);
  if (!existing) {
    throw new ValidationError("This reconnect link is no longer valid.", "INVALID_RECONNECT_TOKEN");
  }
  if (existing.player.socketId !== null) {
    throw new ValidationError("The previous connection is still closing. Retry room recovery shortly.", "PLAYER_STILL_CONNECTED");
  }
  if (existing.room.state === ROOM_STATE.IN_MATCH && !existing.room.match) {
    throw new ValidationError("This room is no longer eligible for lobby recovery.", "ROOM_NOT_RESUMABLE");
  }
  if (!Number.isFinite(existing.player.disconnectedAt) ||
      now() - existing.player.disconnectedAt > RECONNECT_GRACE_MS) {
    throw new ValidationError("The lobby recovery window has expired.", "RECONNECT_WINDOW_EXPIRED");
  }
  const replacementToken = randomBytes(32).toString("base64url");
  const previousReconnectTokenHash = existing.player.reconnectTokenHash;
  const rebound = registry.resumePlayer(socketId, previousReconnectTokenHash, hashReconnectToken(replacementToken));
  if (!rebound) throw new ValidationError("This reconnect link is no longer valid.", "INVALID_RECONNECT_TOKEN");
  rebound.player.previousReconnectTokenHash = reconnectTokenHash;
  const currentHost = rebound.room.players.find((player) => player.playerId === rebound.room.hostPlayerId);
  const hostChanged = rebound.room.state !== ROOM_STATE.IN_MATCH && currentHost?.socketId === null &&
    promoteRoomHost(rebound.room, { connectedOnly: true });
  return { ...rebound, hostChanged, reconnectToken: replacementToken, previousReconnectTokenHash };
}

export function confirmRoomRecoveryForSocket({ registry, socketId, reconnectToken }) {
  const room = registry.getForSocket(socketId);
  const player = room?.players.find((member) => member.socketId === socketId);
  if (!player || player.reconnectTokenHash !== hashReconnectToken(reconnectToken)) {
    throw new ValidationError("This reconnect credential is no longer current.", "INVALID_RECONNECT_TOKEN");
  }
  delete player.previousReconnectTokenHash;
}

export function expireDisconnectedRoomPlayer({ registry, reconnectTokenHash }) {
  return registry.expireDisconnectedPlayer(reconnectTokenHash);
}

/** Generate a human-readable code without ambiguous characters, retrying collisions. */
export function generateUniqueRoomCode(registry, {
  attempts = ROOM_CODE_ATTEMPTS,
  randomInteger = randomInt,
} = {}) {
  if (!Number.isInteger(attempts) || attempts < 1) {
    throw new RangeError("Room-code attempts must be a positive integer.");
  }

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let code = "";
    for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
      const alphabetIndex = randomInteger(0, ROOM_CODE_ALPHABET.length);
      if (!Number.isInteger(alphabetIndex) || alphabetIndex < 0 || alphabetIndex >= ROOM_CODE_ALPHABET.length) {
        throw new TypeError("Random source returned an invalid room-code index.");
      }
      code += ROOM_CODE_ALPHABET[alphabetIndex];
    }
    if (!registry.getByCode(code)) return code;
  }

  throw new ValidationError("A room could not be created. Please try again.", "ROOM_CODE_UNAVAILABLE");
}

/** Create and register a room using only identity and room data assigned server-side. */
export function createRoomForSocket({
  registry,
  socketId,
  displayName,
  createId = randomUUID,
  randomInteger = randomInt,
  now = Date.now,
}) {
  if (registry.getForSocket(socketId)) {
    throw new ValidationError("This connection already belongs to a room.", "ALREADY_IN_ROOM");
  }
  if (registry.size >= registry.maxRooms) {
    throw new ValidationError("The server has reached its active room limit.", "ROOM_CAPACITY_REACHED");
  }

  const code = generateUniqueRoomCode(registry, { randomInteger });
  const room = createRoomRecord({
    code,
    host: { playerId: createId(), displayName, socketId },
    createdAt: now(),
    maxPlayers: registry.maxPlayers,
  });
  registry.add(room);
  return room;
}

/** Resolve a room code and atomically add a validated player to an open room. */
export function joinRoomForSocket({ registry, socketId, roomCode, displayName, createId = randomUUID }) {
  if (registry.getForSocket(socketId)) {
    throw new ValidationError("This connection already belongs to a room.", "ALREADY_IN_ROOM");
  }

  const room = registry.getByCode(roomCode);
  if (!room) {
    throw new ValidationError("No room was found for that code.", "ROOM_NOT_FOUND");
  }
  if (room.state !== ROOM_STATE.WAITING) {
    throw new ValidationError("This room is no longer accepting players.", "ROOM_NOT_JOINABLE");
  }
  if (room.players.length >= room.maxPlayers) {
    throw new ValidationError("This room is full.", "ROOM_FULL");
  }

  const normalizedName = displayName.toLowerCase();
  if (room.players.some((player) => player.displayName.toLowerCase() === normalizedName)) {
    throw new ValidationError("That display name is already in use in this room.", "DUPLICATE_PLAYER_NAME");
  }

  const joinOrder = Math.max(...room.players.map((player) => player.joinOrder)) + 1;
  const previousHost = room.players.find((player) => player.playerId === room.hostPlayerId);
  const joinedRoom = registry.addPlayer(room.code, {
    playerId: createId(),
    displayName,
    socketId,
    ready: false,
    joinOrder,
  });
  if (previousHost?.socketId === null) promoteRoomHost(joinedRoom, { connectedOnly: true });
  return joinedRoom;
}

/** Remove the authoritative member for a socket and clean up its room when needed. */
export function leaveRoomForSocket({ registry, socketId }) {
  const result = registry.leaveForSocket(socketId);
  if (!result) {
    throw new ValidationError("This connection is not in a room.", "NOT_IN_ROOM");
  }
  return result;
}

/** Update readiness only for the member mapped to this socket in a waiting room. */
export function setRoomReadyForSocket({ registry, socketId, ready }) {
  const room = registry.getForSocket(socketId);
  const player = room?.players.find((member) => member.socketId === socketId);
  if (!room || !player) {
    throw new ValidationError("This connection is not in a room.", "NOT_IN_ROOM");
  }
  if (room.state !== ROOM_STATE.WAITING) {
    throw new ValidationError("Readiness can only be changed while the room is waiting.", "ROOM_NOT_WAITING");
  }

  player.ready = ready;
  return room;
}

/** Resolve the authoritative member for this socket and require host ownership. */
export function requireRoomHost(registry, socketId) {
  const room = registry.getForSocket(socketId);
  const member = room?.players.find((player) => player.socketId === socketId);
  if (!room || !member || member.playerId !== room.hostPlayerId) {
    throw new ValidationError("Only the room host can perform this operation.", "FORBIDDEN");
  }
  return room;
}

export function updateRoomVisibilityForSocket({ registry, socketId, visibility }) {
  const room = requireRoomHost(registry, socketId);
  if (room.state !== ROOM_STATE.WAITING) {
    throw new ValidationError("Room settings can only be changed while waiting.", "ROOM_NOT_EDITABLE");
  }
  room.settings.visibility = visibility;
  return room;
}

export function updateRoomMatchSettingsForSocket({ registry, socketId, rounds, turnTimerSeconds, visibility, scoringMode, teams }) {
  const room = requireRoomHost(registry, socketId);
  if (room.state !== ROOM_STATE.WAITING) {
    throw new ValidationError("Room settings can only be changed while waiting.", "ROOM_NOT_EDITABLE");
  }
  if (scoringMode !== undefined) {
    if (!validScoringRoster(room.players, scoringMode, teams)) {
      throw new ValidationError("Check scoring mode and team membership.", "INVALID_ROOM_SETTING");
    }
    room.settings.scoringMode = scoringMode;
    if (teams) room.settings.teams = teams.map(team => [...team]);
    else delete room.settings.teams;
  }
  room.settings.rounds = rounds;
  room.settings.turnTimerSeconds = turnTimerSeconds;
  if (visibility !== undefined) room.settings.visibility = visibility;
  return room;
}

/** Start only when the host requests it and at least two connected players are ready. */
export function requestRoomStartForSocket({ registry, socketId }) {
  const room = requireRoomHost(registry, socketId);
  const eligiblePlayers = room.players.filter((player) => player.ready && typeof player.socketId === "string");
  if (room.state !== ROOM_STATE.WAITING || eligiblePlayers.length < ROOM_LIMITS.MIN_PLAYERS_TO_START) {
    throw new ValidationError(`At least ${ROOM_LIMITS.MIN_PLAYERS_TO_START} connected players must be ready before the match can start.`, "ROOM_NOT_READY");
  }
  if (!validScoringRoster(room.players, room.settings.scoringMode, room.settings.teams)) {
    throw new ValidationError("Update teams for the current roster.", "INVALID_ROOM_SETTING");
  }
  transitionRoomState(room, ROOM_STATE.COUNTDOWN);
  return room;
}

export function cancelRoomCountdown(room) {
  if (room?.state !== ROOM_STATE.COUNTDOWN) return false;
  transitionRoomState(room, ROOM_STATE.WAITING);
  return room;
}

export function completeRoomCountdown(room) {
  if (room?.state !== ROOM_STATE.COUNTDOWN) return false;
  transitionRoomState(room, ROOM_STATE.IN_MATCH);
  return room;
}

/** Reset only a completed/aborted match; generic backwards transitions remain illegal. */
export function returnRoomToWaiting(room) {
  if (room.state !== ROOM_STATE.IN_MATCH || !["finished", "aborted"].includes(room.match?.phase)) {
    throw new ValidationError("The match must finish before returning to the lobby.", "INVALID_MATCH_PHASE");
  }
  delete room.match;
  room.state = ROOM_STATE.WAITING;
  for (const player of room.players) player.ready = false;
  return room;
}

export function isValidRoomCode(roomCode) {
  return typeof roomCode === "string" && ROOM_CODE_PATTERN.test(roomCode);
}
