import { randomUUID } from "node:crypto";
import { ValidationError } from "./errors.js";
import {
  createMatch, submitChoice, closeRound, expireTurn, acknowledgeRound, abortMatch, endMatch, createPublishSerializer,
} from "./gameEngine.js";
import { requireRoomHost, returnRoomToWaiting } from "./room-service.js";
import { serializePublicRoom } from "./room-model.js";
import {
  registerValidatedHandler, validateMatchChoice, validateMatchRound, validateMatchIdentity,
} from "./validation.js";

/** Coordinate engine state with transport. Hidden state is projected per member. */
export function createMatchController(io, logger, registry) {
  const turnTimers = new Map();
  const publishedTransitions = new WeakMap();

  function clearTurnTimer(roomCode) {
    clearTimeout(turnTimers.get(roomCode));
    turnTimers.delete(roomCode);
  }

  // Coalesce simultaneous participation or acknowledgement updates. Any immediate
  // broadcast (including closure) supersedes the pending snapshot.
  const pendingUpdates = new WeakMap();

  function publish(room, recipient = null) {
    if (!recipient && pendingUpdates.has(room)) {
      clearImmediate(pendingUpdates.get(room));
      pendingUpdates.delete(room);
    }
    if (!room.match) return;
    const match = room.match;
    const transition = `${match.phase}:${match.round}:${match.history.length}`;
    if (publishedTransitions.get(match) !== transition) {
      logger.info("match.state_changed", {
        roomCode: room.code, matchId: match.matchId, phase: match.phase,
        round: match.round, completedRounds: match.history.length, playerCount: match.players.length,
      });
      publishedTransitions.set(match, transition);
    }
    const serializeFor = createPublishSerializer(match);
    for (const player of recipient ? [recipient] : room.players) {
      if (player.socketId) {
        const socket = io.sockets.sockets.get(player.socketId);
        if (!socket) continue;
        const previous = socket.data.matchHistory;
        const historyOffset = previous?.matchId === match.matchId ? previous.count : 0;
        socket.emit("match:state", { match: serializeFor(player.playerId, { historyOffset, hostPlayerId: room.hostPlayerId }) });
        socket.data.matchHistory = { matchId: match.matchId, count: match.history.length };
      }
    }
  }

  function queueUpdate(room, recipient = null) {
    if (pendingUpdates.has(room)) return;
    const { match } = room;
    pendingUpdates.set(room, setImmediate(() => {
      pendingUpdates.delete(room);
      if (room.match === match) publish(room, recipient);
    }));
  }

  function scheduleTurn(room) {
    clearTurnTimer(room.code);
    const match = room.match;
    if (!match || match.phase !== "choosing" || match.deadline === null) return;
    const { matchId, round, deadline } = match;
    const timer = setTimeout(() => {
      turnTimers.delete(room.code);
      const current = registry.getByCode(room.code);
      if (current?.match !== match || match.matchId !== matchId || match.round !== round ||
          match.phase !== "choosing" || match.deadline !== deadline) return;
      expireTurn(match, Date.now());
      publish(current);
      scheduleTurn(current);
    }, Math.max(0, deadline - Date.now()));
    timer.unref?.();
    turnTimers.set(room.code, timer);
  }

  function start(room) {
    room.match = createMatch({ matchId: randomUUID(), players: room.players, settings: room.settings });
    publish(room);
    scheduleTurn(room);
  }

  // Network events never suspend play or create another deadline. Settle an
  // overdue round before publishing a recovery snapshot or handling departure.
  function settleDeadline(room) {
    if (!room.match) return;
    const { match } = room;
    if (match.deadline !== null && Date.now() >= match.deadline) {
      expireTurn(match);
      clearTurnTimer(room.code);
    }
  }

  function resumed(room) {
    if (!room.match) return;
    settleDeadline(room);
    publish(room);
  }

  function departed(room, reason) {
    if (!room.match) return;
    settleDeadline(room);
    abortMatch(room.match, reason);
    clearTurnTimer(room.code);
    publish(room);
  }

  function memberMatch(socket, matchId) {
    const room = registry.getForSocket(socket.id);
    const player = room?.players.find((entry) => entry.socketId === socket.id);
    if (!player || !room.match) throw new ValidationError("You are not in an active match.", "NOT_IN_MATCH");
    if (room.match.matchId !== matchId) throw new ValidationError("This match is no longer current.", "STALE_MATCH");
    return { room, player, match: room.match };
  }

  // Use one server timestamp for admission and mutation, even if the timer is delayed.
  function checkDeadline(room) {
    const { match } = room;
    const now = Date.now();
    if (match.phase === "choosing" && match.deadline !== null && now >= match.deadline) {
      expireTurn(match, now);
      clearTurnTimer(room.code);
      publish(room);
      throw new ValidationError("The turn deadline has passed.", "TURN_EXPIRED");
    }
    return now;
  }

  function register(socket) {
    registerValidatedHandler(socket, "match:choose", validateMatchChoice, (payload) => {
      const { room, player, match } = memberMatch(socket, payload.matchId);
      submitChoice(match, player.playerId, payload, checkDeadline(room));
      // Never notify unrelated guests, even with a redacted packet. Its timing
      // would still announce that someone submitted.
      publish(room, player);
      if (payload.choiceVersion === 0 && player.playerId !== room.hostPlayerId) {
        const host = room.players.find(member => member.playerId === room.hostPlayerId);
        if (host) queueUpdate(room, host);
      }
    }, logger);

    registerValidatedHandler(socket, "match:close", validateMatchRound, (payload) => {
      const { room, match } = memberMatch(socket, payload.matchId);
      requireRoomHost(registry, socket.id);
      closeRound(match, payload, checkDeadline(room));
      clearTurnTimer(room.code);
      publish(room);
    }, logger);

    registerValidatedHandler(socket, "match:next", validateMatchRound, (payload) => {
      const { room, player, match } = memberMatch(socket, payload.matchId);
      acknowledgeRound(match, player.playerId, payload);
      if (match.phase === "reveal") {
        queueUpdate(room);
      } else {
        publish(room);
        scheduleTurn(room);
      }
    }, logger);

    registerValidatedHandler(socket, "match:end", validateMatchRound, ({ matchId, round }) => {
      const { room, match } = memberMatch(socket, matchId);
      requireRoomHost(registry, socket.id);
      if (round !== match.round) throw new ValidationError("This reveal has ended.", "STALE_ROUND");
      endMatch(match);
      publish(room);
      scheduleTurn(room);
    }, logger);

    registerValidatedHandler(socket, "match:return", validateMatchIdentity, ({ matchId }) => {
      const { room } = memberMatch(socket, matchId);
      requireRoomHost(registry, socket.id);
      returnRoomToWaiting(room);
      clearTurnTimer(room.code);
      io.to(room.code).emit("room:updated", { room: serializePublicRoom(room) });
    }, logger);
  }

  function close() {
    for (const timer of turnTimers.values()) clearTimeout(timer);
    turnTimers.clear();
  }

  return { start, resumed, departed, register, close };
}
