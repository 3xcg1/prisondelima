import { ValidationError } from "./errors.js";
import { RoomRegistry, serializePublicRoom } from "./room-model.js";
import {
  createRoomForSocket,
  cancelRoomCountdown,
  completeRoomCountdown,
  disconnectRoomMemberForSocket,
  expireDisconnectedRoomPlayer,
  issueReconnectTokenForSocket,
  joinRoomForSocket,
  leaveRoomForSocket,
  requestRoomStartForSocket,
  RECONNECT_GRACE_MS,
  resumeRoomPlayerForSocket,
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
  validateRoomResume,
  validateRoomSettingsUpdate,
  validateRoomStartRequest,
} from "./validation.js";

const COUNTDOWN_SECONDS = 3;

/** Register current connection and room-lifecycle events; other lobby/game events remain future work. */
export function registerSocketHandlers(io, logger, { roomRegistry = new RoomRegistry() } = {}) {
  const countdownTimers = new Map();
  const reconnectTimers = new Map();

  const broadcastCountdownTick = (roomCode, secondsRemaining) => {
    const room = roomRegistry.getByCode(roomCode);
    if (!room || room.state !== "countdown") {
      countdownTimers.delete(roomCode);
      return;
    }
    io.to(roomCode).emit("room:countdown", {
      room: serializePublicRoom(room),
      secondsRemaining,
    });
    if (secondsRemaining === 1) {
      const timer = setTimeout(() => {
        countdownTimers.delete(roomCode);
        const activeRoom = roomRegistry.getByCode(roomCode);
        if (!activeRoom || !completeRoomCountdown(activeRoom)) return;
        const publicRoom = serializePublicRoom(activeRoom);
        logger.info("room.match_started", { roomCode });
        io.to(roomCode).emit("room:updated", { room: publicRoom });
        io.to(roomCode).emit("room:started", { room: publicRoom });
      }, 1_000);
      countdownTimers.set(roomCode, timer);
      return;
    }
    const timer = setTimeout(() => broadcastCountdownTick(roomCode, secondsRemaining - 1), 1_000);
    countdownTimers.set(roomCode, timer);
  };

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
        const reconnectToken = issueReconnectTokenForSocket({ registry: roomRegistry, socketId: socket.id });
        await socket.join(room.code);
        logger.info("room.created", {
          roomCode: room.code,
          hostPlayerId: room.hostPlayerId,
          activeRoomCount: roomRegistry.size,
        });
        socket.emit("room:created", { room: serializePublicRoom(room), playerId: room.hostPlayerId, reconnectToken });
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
        const reconnectToken = issueReconnectTokenForSocket({ registry: roomRegistry, socketId: socket.id });
        await socket.join(room.code);
        logger.info("room.player_joined", {
          roomCode: room.code,
          playerCount: room.players.length,
        });
        io.to(room.code).emit("room:updated", { room: serializePublicRoom(room) });
        const playerId = room.players.find((player) => player.socketId === socket.id)?.playerId;
        socket.emit("room:joined", { room: serializePublicRoom(room), playerId, reconnectToken });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:resume",
      validateRoomResume,
      async ({ reconnectToken }) => {
        const result = resumeRoomPlayerForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          reconnectToken,
        });
        const oldTokenHash = result.previousReconnectTokenHash;
        if (oldTokenHash) {
          clearTimeout(reconnectTimers.get(oldTokenHash));
          reconnectTimers.delete(oldTokenHash);
          delete result.player.previousReconnectTokenHash;
        }
        await socket.join(result.room.code);
        const publicRoom = serializePublicRoom(result.room);
        io.to(result.room.code).emit("room:updated", { room: publicRoom });
        socket.emit("room:resumed", {
          room: publicRoom,
          playerId: result.player.playerId,
          reconnectToken: result.reconnectToken,
        });
        logger.info("room.player_resumed", {
          roomCode: result.room.code,
          playerId: result.player.playerId,
          hostChanged: result.hostChanged,
          hostPlayerId: result.hostChanged ? result.room.hostPlayerId : undefined,
        });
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

        if (result.room.state === "countdown") {
          clearTimeout(countdownTimers.get(roomCode));
          countdownTimers.delete(roomCode);
          if (!result.closed) {
            cancelRoomCountdown(result.room);
            io.to(roomCode).emit("room:countdown:cancelled", {
              room: serializePublicRoom(result.room),
            });
          }
        }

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
      () => {
        const room = requestRoomStartForSocket({ registry: roomRegistry, socketId: socket.id });
        const publicRoom = serializePublicRoom(room);
        logger.info("room.countdown_started", { roomCode: room.code, seconds: COUNTDOWN_SECONDS });
        io.to(room.code).emit("room:updated", { room: publicRoom });
        broadcastCountdownTick(room.code, COUNTDOWN_SECONDS);
      },
      logger,
    );

    socket.on("disconnect", (reason) => {
      if (reason === "ping timeout") {
        logger.warn("socket.liveness_timeout", { socketId: socket.id });
      }
      logger.info("socket.disconnected", { socketId: socket.id, reason });

      const result = disconnectRoomMemberForSocket({ registry: roomRegistry, socketId: socket.id });
      if (!result) return;
      const { room, player } = result;
      if (result.countdownCancelled) {
        clearTimeout(countdownTimers.get(room.code));
        countdownTimers.delete(room.code);
        io.to(room.code).emit("room:countdown:cancelled", { room: serializePublicRoom(room) });
      }
      io.to(room.code).emit("room:updated", { room: serializePublicRoom(room) });
      logger.info("room.player_disconnected", {
        roomCode: room.code,
        playerId: player.playerId,
        hostChanged: result.hostChanged,
        hostPlayerId: result.hostChanged ? room.hostPlayerId : undefined,
      });

      if (room.state !== "in_match" && player.reconnectTokenHash) {
        const reconnectTokenHash = player.reconnectTokenHash;
        const timer = setTimeout(() => {
          reconnectTimers.delete(reconnectTokenHash);
          const expired = expireDisconnectedRoomPlayer({ registry: roomRegistry, reconnectTokenHash });
          if (!expired) return;
          if (expired.closed) {
            io.to(room.code).emit("room:closed", { roomCode: room.code, reason: "empty" });
          } else {
            io.to(room.code).emit("room:updated", { room: serializePublicRoom(expired.room) });
          }
          logger.info("room.reconnect_window_expired", {
            roomCode: room.code,
            playerId: expired.player.playerId,
            roomClosed: expired.closed,
            hostChanged: expired.hostChanged,
          });
        }, RECONNECT_GRACE_MS);
        timer.unref?.();
        reconnectTimers.set(reconnectTokenHash, timer);
      }
    });
  });
}
