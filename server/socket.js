import { ValidationError } from "./errors.js";
import { RoomRegistry, serializePublicRoom } from "./room-model.js";
import {
  createRoomForSocket,
  joinRoomForSocket,
  requestRoomStartForSocket,
  updateRoomVisibilityForSocket,
} from "./room-service.js";
import {
  registerValidatedHandler,
  validateConnectionAcknowledgement,
  validateRoomCreate,
  validateRoomJoin,
  validateRoomSettingsUpdate,
  validateRoomStartRequest,
} from "./validation.js";

/** Register current connection events and M2 room creation; other room/game events remain future work. */
export function registerSocketHandlers(io, logger, { roomRegistry = new RoomRegistry() } = {}) {
  io.on("connection", (socket) => {
    logger.info("socket.connected", { socketId: socket.id });
    socket.emit("connection:ready", { socketId: socket.id });

    registerValidatedHandler(
      socket,
      "connection:ack",
      validateConnectionAcknowledgement,
      ({ socketId }) => {
        if (socketId !== socket.id) {
          throw new ValidationError("socketId does not match this connection.");
        }
        logger.info("socket.connection_acknowledged", { socketId: socket.id });
        socket.emit("connection:acknowledged", { socketId: socket.id });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:create",
      validateRoomCreate,
      ({ displayName }) => {
        const room = createRoomForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          displayName,
        });
        logger.info("room.created", {
          roomCode: room.code,
          hostPlayerId: room.hostPlayerId,
          activeRoomCount: roomRegistry.size,
        });
        socket.emit("room:created", { room: serializePublicRoom(room) });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:join",
      validateRoomJoin,
      ({ roomCode, displayName }) => {
        const room = joinRoomForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          roomCode,
          displayName,
        });
        logger.info("room.player_joined", {
          roomCode: room.code,
          playerCount: room.players.length,
        });
        socket.emit("room:joined", { room: serializePublicRoom(room) });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:settings:update",
      validateRoomSettingsUpdate,
      ({ visibility }) => {
        const room = updateRoomVisibilityForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          visibility,
        });
        logger.info("room.settings_updated", {
          roomCode: room.code,
          setting: "visibility",
          value: visibility,
        });
        socket.emit("room:settings:updated", { room: serializePublicRoom(room) });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:start",
      validateRoomStartRequest,
      () => requestRoomStartForSocket({ registry: roomRegistry, socketId: socket.id }),
      logger,
    );

    socket.on("disconnect", (reason) => {
      // A heartbeat only detects an unreachable transport. Room/session recovery
      // belongs to the authoritative room model introduced in Milestone 2.
      if (reason === "ping timeout") {
        logger.warn("socket.liveness_timeout", { socketId: socket.id });
      }
      logger.info("socket.disconnected", { socketId: socket.id, reason });
    });
  });
}
