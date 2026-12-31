import { ValidationError } from "./errors.js";
import { createMatchController } from "./match-service.js";
import { ROOM_STATE, RoomRegistry, serializePublicRoom } from "./room-model.js";
import {
  createRoomForSocket,
  confirmRoomRecoveryForSocket,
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

function roomMetrics(room, registry) {
  return {
    roomCode: room.code,
    state: room.state,
    playerCount: room.players.length,
    activeRoomCount: registry.size,
  };
}

/** Register current connection and room-lifecycle events; other lobby/game events remain future work. */
export function registerSocketHandlers(io, logger, { roomRegistry = new RoomRegistry() } = {}) {
  const countdownTimers = new Map();
  const reconnectTimers = new Map();
  const matches = createMatchController(io, logger, roomRegistry);
  let closing = false;

  const broadcastCountdownTick = (roomCode, secondsRemaining) => {
    const room = roomRegistry.getByCode(roomCode);
    if (!room || room.state !== ROOM_STATE.COUNTDOWN) {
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
        logger.info("room.match_started", roomMetrics(activeRoom, roomRegistry));
        io.to(roomCode).emit("room:updated", { room: publicRoom });
        io.to(roomCode).emit("room:started", { room: publicRoom });
        matches.start(activeRoom);
      }, 1_000);
      countdownTimers.set(roomCode, timer);
      return;
    }
    const timer = setTimeout(() => broadcastCountdownTick(roomCode, secondsRemaining - 1), 1_000);
    countdownTimers.set(roomCode, timer);
  };

  io.on("connection", (socket) => {
    matches.register(socket);
    logger.info("socket.connected", { socketId: socket.id });
    // The old transport may take a full heartbeat cycle to be marked disconnected.
    const { pingInterval, pingTimeout } = io.engine.opts;
    socket.emit("connection:ready", {
      socketId: socket.id,
      resumeRetryWindowMs: pingInterval + pingTimeout + RECONNECT_GRACE_MS,
    });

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
      async ({ displayName, settings }) => {
        const room = createRoomForSocket({
          registry: roomRegistry,
          socketId: socket.id,
          displayName,
        });
        if (settings) Object.assign(room.settings, settings);
        const reconnectToken = issueReconnectTokenForSocket({ registry: roomRegistry, socketId: socket.id });
        await socket.join(room.code);
        logger.info("room.created", {
          ...roomMetrics(room, roomRegistry),
          hostPlayerId: room.hostPlayerId,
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
          ...roomMetrics(room, roomRegistry),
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
        }
        await socket.join(result.room.code);
        const publicRoom = serializePublicRoom(result.room);
        io.to(result.room.code).emit("room:updated", { room: publicRoom });
        socket.emit("room:resumed", {
          room: publicRoom,
          playerId: result.player.playerId,
          reconnectToken: result.reconnectToken,
        });
        matches.resumed(result.room);
        logger.info("room.player_resumed", {
          ...roomMetrics(result.room, roomRegistry),
          playerId: result.player.playerId,
          hostChanged: result.hostChanged,
          hostPlayerId: result.hostChanged ? result.room.hostPlayerId : undefined,
        });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:resume:confirm",
      validateRoomResume,
      ({ reconnectToken }) => {
        confirmRoomRecoveryForSocket({ registry: roomRegistry, socketId: socket.id, reconnectToken });
      },
      logger,
    );

    registerValidatedHandler(
      socket,
      "room:leave",
      validateRoomLeave,
      async () => {
        const result = leaveRoomForSocket({ registry: roomRegistry, socketId: socket.id });
        matches.departed(result.room, "A participant left. The shared match has ended.");
        const roomCode = result.room.code;
        await socket.leave(roomCode);

        if (result.room.state === ROOM_STATE.COUNTDOWN) {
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
          ...roomMetrics(result.room, roomRegistry),
          playerId: result.player.playerId,
          roomClosed: result.closed,
          hostChanged: result.hostChanged,
          hostPlayerId: result.hostChanged ? result.room.hostPlayerId : undefined,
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
          ...roomMetrics(room, roomRegistry),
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
        const room = !Object.hasOwn(settings, "rounds")
          ? updateRoomVisibilityForSocket({ registry: roomRegistry, socketId: socket.id, visibility: settings.visibility })
          : updateRoomMatchSettingsForSocket({ registry: roomRegistry, socketId: socket.id, ...settings });
        logger.info("room.settings_updated", {
          ...roomMetrics(room, roomRegistry),
          settings: { ...settings, teams: undefined },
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
        logger.info("room.countdown_started", { ...roomMetrics(room, roomRegistry), seconds: COUNTDOWN_SECONDS });
        io.to(room.code).emit("room:updated", { room: publicRoom });
        broadcastCountdownTick(room.code, COUNTDOWN_SECONDS);
      },
      logger,
    );

    socket.on("disconnect", (reason) => {
      if (closing) return;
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
        ...roomMetrics(room, roomRegistry),
        playerId: player.playerId,
        hostChanged: result.hostChanged,
        hostPlayerId: result.hostChanged ? room.hostPlayerId : undefined,
      });

      if (player.reconnectTokenHash) {
        const reconnectTokenHash = player.reconnectTokenHash;
        const timer = setTimeout(() => {
          reconnectTimers.delete(reconnectTokenHash);
          const expired = expireDisconnectedRoomPlayer({ registry: roomRegistry, reconnectTokenHash });
          if (!expired) return;
          matches.departed(expired.room, "A participant did not reconnect within 30 seconds. The shared match has ended.");
          if (expired.closed) {
            io.to(room.code).emit("room:closed", { roomCode: room.code, reason: "empty" });
          } else {
            io.to(room.code).emit("room:updated", { room: serializePublicRoom(expired.room) });
          }
          logger.info("room.reconnect_window_expired", {
            ...roomMetrics(expired.room, roomRegistry),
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
  return () => {
    closing = true;
    matches.close();
    for (const timer of countdownTimers.values()) clearTimeout(timer);
    for (const timer of reconnectTimers.values()) clearTimeout(timer);
    countdownTimers.clear();
    reconnectTimers.clear();
  };
}
