import { ValidationError } from "./errors.js";
import { RoomRegistry, serializePublicRoom } from "./room-model.js";
import {
  createRoomForSocket,
  joinRoomForSocket,
  leaveRoomForSocket,
  requestRoomStartForSocket,
  setRoomReadyForSocket,
  updateRoomMatchSettingsForSocket,
  updateRoomVisibilityForSocket,
} from "./room-service.js";
import {
  registerValidatedHandler,
  validateConnectionAcknowledgement,
  validateRoomCreate,
  validateRoomJoin,
  validateRoomLeave,
  validateRoomReadyUpdate,
  validateRoomSettingsUpdate,
  validateRoomStartRequest,
} from "./validation.js";

/** Register current connection and room-lifecycle events; other lobby/game events remain future work. */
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
      async ({ displayName }) => {
        const room = createRoomForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          displayName,
        });
        await socket.join(room.code);
        logger.info("room.created", {
          roomCode: room.code,
          hostPlayerId: room.hostPlayerId,
          activeRoomCount: roomRegistry.size,
        });
        socket.emit("room:created", { room: serializePublicRoom(room), playerId: room.hostPlayerId });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:join",
      validateRoomJoin,
      async ({ roomCode, displayName }) => {
        const room = joinRoomForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          roomCode,
          displayName,
        });
        await socket.join(room.code);
        logger.info("room.player_joined", {
          roomCode: room.code,
          playerCount: room.players.length,
        });
        io.to(room.code).emit("room:updated", { room: serializePublicRoom(room) });
        const playerId = room.players.find((player) => player.socketId === socket.id)?.playerId;
        socket.emit("room:joined", { room: serializePublicRoom(room), playerId });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:leave",
      validateRoomLeave,
      async () => {
        const result = leaveRoomForSocket({ registry: roomRegistry, socketId: socket.id });
        const roomCode = result.room.code;
        await socket.leave(roomCode);

        if (result.closed) {
          io.to(roomCode).emit("room:closed", { roomCode, reason: "empty" });
        } else {
          io.to(roomCode).emit("room:updated", { room: serializePublicRoom(result.room) });
        }

        logger.info("room.player_left", {
          roomCode,
          playerId: result.player.playerId,
          roomClosed: result.closed,
          hostChanged: result.hostChanged,
          hostPlayerId: result.hostChanged ? result.room.hostPlayerId : undefined,
          activeRoomCount: roomRegistry.size,
        });
        socket.emit("room:left", { roomCode, closed: result.closed });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:ready:update",
      validateRoomReadyUpdate,
      ({ ready }) => {
        const room = setRoomReadyForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          ready,
        });
        const publicRoom = serializePublicRoom(room);
        logger.info("room.player_readiness_updated", {
          roomCode: room.code,
          playerId: room.players.find((player) => player.socketId === socket.id)?.playerId,
          ready,
        });
        io.to(room.code).emit("room:updated", { room: publicRoom });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:settings:update",
      validateRoomSettingsUpdate,
      (settings) => {
        const room = Object.hasOwn(settings, "visibility")
          ? updateRoomVisibilityForSocket({ registry: roomRegistry, socketId: socket.id, visibility: settings.visibility })
          : updateRoomMatchSettingsForSocket({ registry: roomRegistry, socketId: socket.id, ...settings });
        logger.info("room.settings_updated", {
          roomCode: room.code,
          settings,
        });
        const publicRoom = serializePublicRoom(room);
        io.to(room.code).emit("room:updated", { room: publicRoom });
        socket.emit("room:settings:updated", { room: publicRoom });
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
