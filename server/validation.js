import { ValidationError } from "./errors.js";
import { isValidRoomCode } from "./room-service.js";
import { MATCH_SETTING_LIMITS } from "./room-model.js";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireExactKeys(payload, expectedKeys) {
  const receivedKeys = Object.keys(payload);
  if (
    receivedKeys.length !== expectedKeys.length ||
    receivedKeys.some((key) => !expectedKeys.includes(key))
  ) {
    throw new ValidationError("Payload contains unsupported fields.");
  }
}

/**
 * A reusable registration wrapper for every client-originated Socket.IO event.
 * Validators return a safe, normalised payload or throw ValidationError.
 */
export function registerValidatedHandler(socket, eventName, validate, handler, logger) {
  socket.on(eventName, async (payload) => {
    try {
      const validPayload = validate(payload);
      await handler(validPayload);
    } catch (error) {
      const clientError = error instanceof ValidationError
        ? error
        : new ValidationError("The request could not be processed.", "INVALID_EVENT");

      logger.warn("socket.event_rejected", {
        socketId: socket.id,
        event: eventName,
        code: clientError.code,
      });
      socket.emit("app:error", { error: { code: clientError.code, message: clientError.message } });
    }
  });
}

export function validateConnectionAcknowledgement(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["socketId"]);

  if (typeof payload.socketId !== "string" || payload.socketId.length === 0 || payload.socketId.length > 100) {
    throw new ValidationError("socketId must be a non-empty string no longer than 100 characters.");
  }

  return { socketId: payload.socketId };
}

function normalizeDisplayName(value) {
  if (typeof value !== "string") {
    throw new ValidationError("displayName must be a string.", "INVALID_DISPLAY_NAME");
  }
  const displayName = value.trim();
  if (displayName.length === 0 || displayName.length > 24 || /[\u0000-\u001f\u007f]/.test(displayName)) {
    throw new ValidationError("displayName must be 1 to 24 characters without control characters.", "INVALID_DISPLAY_NAME");
  }
  return displayName;
}

export function validateRoomCreate(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["displayName"]);

  return { displayName: normalizeDisplayName(payload.displayName) };
}

export function validateRoomJoin(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["roomCode", "displayName"]);

  if (typeof payload.roomCode !== "string") {
    throw new ValidationError("roomCode must be a string.", "INVALID_ROOM_CODE");
  }
  const roomCode = payload.roomCode.trim().toUpperCase();
  if (!isValidRoomCode(roomCode)) {
    throw new ValidationError("Room code must be six letters or numbers in the supported format.", "INVALID_ROOM_CODE");
  }

  return { roomCode, displayName: normalizeDisplayName(payload.displayName) };
}

export function validateRoomResume(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["reconnectToken"]);
  if (typeof payload.reconnectToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(payload.reconnectToken)) {
    throw new ValidationError("Reconnect token is invalid.", "INVALID_RECONNECT_TOKEN");
  }
  return { reconnectToken: payload.reconnectToken };
}

export function validateRoomSettingsUpdate(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  const keys = Object.keys(payload);
  if (keys.length === 1 && keys[0] === "visibility") {
    if (!["public", "private"].includes(payload.visibility)) {
      throw new ValidationError("visibility must be public or private.", "INVALID_ROOM_SETTING");
    }
    return { visibility: payload.visibility };
  }
  const includesVisibility = Object.hasOwn(payload, "visibility");
  requireExactKeys(payload, includesVisibility
    ? ["rounds", "turnTimerSeconds", "visibility"]
    : ["rounds", "turnTimerSeconds"]);
  if (includesVisibility && !["public", "private"].includes(payload.visibility)) {
    throw new ValidationError("visibility must be public or private.", "INVALID_ROOM_SETTING");
  }
  if (!(payload.rounds === null || (Number.isInteger(payload.rounds) &&
      payload.rounds >= MATCH_SETTING_LIMITS.MIN_CUSTOM_ROUNDS &&
      payload.rounds <= MATCH_SETTING_LIMITS.MAX_CUSTOM_ROUNDS))) {
    throw new ValidationError("rounds must be unlimited or an integer from 1 to 1000.", "INVALID_ROOM_SETTING");
  }
  if (!(payload.turnTimerSeconds === null || MATCH_SETTING_LIMITS.TURN_TIMER_SECONDS.includes(payload.turnTimerSeconds))) {
    throw new ValidationError("turnTimerSeconds must be 30, 60, 90, or null for no timer.", "INVALID_ROOM_SETTING");
  }
  return { rounds: payload.rounds, turnTimerSeconds: payload.turnTimerSeconds,
    ...(includesVisibility ? { visibility: payload.visibility } : {}) };
}

export function validateRoomStartRequest(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, []);
  return {};
}

export function validateRoomLeave(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, []);
  return {};
}

export function validateRoomReadyUpdate(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["ready"]);
  if (typeof payload.ready !== "boolean") {
    throw new ValidationError("ready must be a boolean.", "INVALID_READY_STATE");
  }
  return { ready: payload.ready };
}
