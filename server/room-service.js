import { randomInt, randomUUID } from "node:crypto";
import { ValidationError } from "./errors.js";
import { createRoomRecord } from "./room-model.js";

export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_ATTEMPTS = 5;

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
