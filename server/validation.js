import { ValidationError } from "./errors.js";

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

export function validateRoomCreate(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Payload must be an object.");
  }
  requireExactKeys(payload, ["displayName"]);

  if (typeof payload.displayName !== "string") {
    throw new ValidationError("displayName must be a string.", "INVALID_DISPLAY_NAME");
  }
  const displayName = payload.displayName.trim();
  if (displayName.length === 0 || displayName.length > 24 || /[\u0000-\u001f\u007f]/.test(displayName)) {
    throw new ValidationError("displayName must be 1 to 24 characters without control characters.", "INVALID_DISPLAY_NAME");
  }

  return { displayName };
}
