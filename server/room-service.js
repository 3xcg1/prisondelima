import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { ValidationError } from "./errors.js";
import { ROOM_LIMITS, ROOM_STATE, createRoomRecord, transitionRoomState } from "./room-model.js";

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
  let hostChanged = false;
  if (wasHost && result.room.state !== ROOM_STATE.IN_MATCH) {
    const successor = [...result.room.players]
      .filter((player) => player.socketId !== null)
      .sort((left, right) => left.joinOrder - right.joinOrder)[0];
    if (successor) {
      result.room.hostPlayerId = successor.playerId;
      hostChanged = true;
    }
  }
  return { ...result, wasHost, hostChanged, countdownCancelled };
}

export function resumeRoomPlayerForSocket({ registry, socketId, reconnectToken, now = Date.now }) {
  if (registry.getForSocket(socketId)) {
    throw new ValidationError("This connection already belongs to a room.", "ALREADY_IN_ROOM");
  }
  const reconnectTokenHash = hashReconnectToken(reconnectToken);
  const existing = registry.findPlayerByReconnectTokenHash(reconnectTokenHash);
  if (!existing) {
    throw new ValidationError("This reconnect link is no longer valid.", "INVALID_RECONNECT_TOKEN");
  }
  if (existing.player.socketId !== null) {
    throw new ValidationError("The previous connection is still closing. Retry room recovery shortly.", "PLAYER_STILL_CONNECTED");
  }
  if (existing.room.state === ROOM_STATE.IN_MATCH) {
    throw new ValidationError("This room is no longer eligible for lobby recovery.", "ROOM_NOT_RESUMABLE");
  }
  if (!Number.isFinite(existing.player.disconnectedAt) ||
      now() - existing.player.disconnectedAt > RECONNECT_GRACE_MS) {
    throw new ValidationError("The lobby recovery window has expired.", "RECONNECT_WINDOW_EXPIRED");
  }
  const replacementToken = randomBytes(32).toString("base64url");
  const rebound = registry.resumePlayer(socketId, reconnectTokenHash, hashReconnectToken(replacementToken));
  if (!rebound) throw new ValidationError("This reconnect link is no longer valid.", "INVALID_RECONNECT_TOKEN");
  const currentHost = rebound.room.players.find((player) => player.playerId === rebound.room.hostPlayerId);
  let hostChanged = false;
  if (rebound.room.state !== ROOM_STATE.IN_MATCH && currentHost?.socketId === null) {
    const successor = [...rebound.room.players]
      .filter((player) => player.socketId !== null)
      .sort((left, right) => left.joinOrder - right.joinOrder)[0];
    if (successor) {
      rebound.room.hostPlayerId = successor.playerId;
      hostChanged = true;
    }
  }
  return { ...rebound, hostChanged, reconnectToken: replacementToken, previousReconnectTokenHash: reconnectTokenHash };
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
  if (room.players.length >= ROOM_LIMITS.MAX_PLAYERS) {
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
  if (previousHost?.socketId === null) joinedRoom.hostPlayerId = joinedRoom.players.at(-1).playerId;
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

export function updateRoomMatchSettingsForSocket({ registry, socketId, rounds, turnTimerSeconds }) {
  const room = requireRoomHost(registry, socketId);
  if (room.state !== ROOM_STATE.WAITING) {
    throw new ValidationError("Room settings can only be changed while waiting.", "ROOM_NOT_EDITABLE");
  }
  room.settings.rounds = rounds;
  room.settings.turnTimerSeconds = turnTimerSeconds;
  return room;
}

/** Start only when the host requests it and both connected players are ready. */
export function requestRoomStartForSocket({ registry, socketId }) {
  const room = requireRoomHost(registry, socketId);
  if (room.state !== ROOM_STATE.WAITING || room.players.length !== ROOM_LIMITS.MAX_PLAYERS ||
      !room.players.every((player) => player.ready && typeof player.socketId === "string")) {
    throw new ValidationError("Both players must be ready before the match can start.", "ROOM_NOT_READY");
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

export function isValidRoomCode(roomCode) {
  return typeof roomCode === "string" && ROOM_CODE_PATTERN.test(roomCode);
}
