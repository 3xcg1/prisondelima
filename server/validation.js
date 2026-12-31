import { ValidationError } from "./errors.js";
import { isValidRoomCode } from "./room-service.js";
import { MATCH_SETTING_LIMITS, SCORING_MODES } from "./room-model.js";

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
      const now = Date.now();
      const window = socket.data.eventWindow;
      if (!window || now - window.startedAt >= 10_000) {
        socket.data.eventWindow = { startedAt: now, count: 0 };
      }
      socket.data.eventWindow.count += 1;
      if (socket.data.eventWindow.count > 120) {
        throw new ValidationError("Too many requests. Wait a moment and try again.", "RATE_LIMITED");
      }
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
      const response = { error: { code: clientError.code, message: clientError.message } };
      if (eventName.startsWith("match:")) response.event = eventName;
      socket.emit("app:error", response);
    }
  });
}

function validateMatchPayload(payload, extraKeys) {
  if (!isPlainObject(payload)) throw new ValidationError("Payload must be an object.");
  requireExactKeys(payload, ["matchId", ...extraKeys]);
  if (typeof payload.matchId !== "string" || payload.matchId.length < 1 || payload.matchId.length > 100) {
    throw new ValidationError("A valid match ID is required.", "INVALID_MATCH_ID");
  }
  if (extraKeys.includes("round") && (!Number.isSafeInteger(payload.round) || payload.round < 1)) {
    throw new ValidationError("A valid round is required.", "STALE_ROUND");
  }
  return payload;
}

export function validateMatchChoice(payload) {
  const versioned = isPlainObject(payload) && Object.hasOwn(payload, "choiceVersion");
  validateMatchPayload(payload, versioned ? ["round", "choice", "choiceVersion"] : ["round", "choice"]);
  const choiceVersion = versioned ? payload.choiceVersion : 0;
  if (!Number.isSafeInteger(choiceVersion) || choiceVersion < 0) {
    throw new ValidationError("Invalid choice version.", "INVALID_CHOICE_VERSION");
  }
  if (!["cooperate", "defect"].includes(payload.choice)) {
    throw new ValidationError("Choose cooperate or defect.", "INVALID_CHOICE");
  }
  return { matchId: payload.matchId, round: payload.round, choice: payload.choice, choiceVersion };
}

export function validateMatchRound(payload) {
  validateMatchPayload(payload, ["round"]);
  return { matchId: payload.matchId, round: payload.round };
}

export function validateMatchIdentity(payload) {
  validateMatchPayload(payload, []);
  return { matchId: payload.matchId };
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
  const displayName = normalizeDisplayName(payload.displayName);
  if (!Object.hasOwn(payload, "settings")) {
    requireExactKeys(payload, ["displayName"]);
    return { displayName };
  }
  requireExactKeys(payload, ["displayName", "settings"]);
  if (!isPlainObject(payload.settings)) throw new ValidationError("Invalid initial settings.");
  requireExactKeys(payload.settings, ["rounds", "turnTimerSeconds", "visibility", "scoringMode"]);
  return { displayName, settings: validateRoomSettingsUpdate(payload.settings) };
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
  const includesScoring = Object.hasOwn(payload, "scoringMode");
  const includesTeams = Object.hasOwn(payload, "teams");
  const fields = ["rounds", "turnTimerSeconds"];
  if (includesTeams && includesScoring) fields.push("teams");
  if (includesVisibility) fields.push("visibility");
  if (includesScoring) fields.push("scoringMode");
  requireExactKeys(payload, fields);
  if (includesScoring && !SCORING_MODES.includes(payload.scoringMode)) {
    throw new ValidationError("Invalid scoring mode.", "INVALID_ROOM_SETTING");
  }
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
    ...(includesTeams ? { teams: payload.teams } : {}),
    ...(includesScoring ? { scoringMode: payload.scoringMode } : {}),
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
