import assert from "node:assert/strict";
import test from "node:test";
import {
  ROOM_LIMITS,
  ROOM_STATE,
  RoomRegistry,
  assertRoomRecord,
  createRoomRecord,
  promoteRoomHost,
  serializePublicRoom,
  transitionRoomState,
} from "../server/room-model.js";

function host(playerId = "player-host", socketId = "socket-host") {
  return { playerId, displayName: "Host", socketId };
}

test("room model defines a bounded waiting room owned by a server-assigned host", () => {
  const room = createRoomRecord({
    code: "  ab12cd  ",
    host: { ...host(), displayName: "  Host  " },
    createdAt: 123,
  });

  assert.equal(room.code, "AB12CD");
  assert.equal(room.state, ROOM_STATE.WAITING);
  assert.equal(room.hostPlayerId, "player-host");
  assert.equal(room.players[0].displayName, "Host");
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].ready, false);
  assert.deepEqual(room.settings, { rounds: 5, turnTimerSeconds: null, visibility: "private", scoringMode: "pairwise" });
  assert.equal(room.createdAt, 123);
  assert.equal(ROOM_LIMITS.MIN_PLAYERS_TO_START, 2);
  assert.equal(ROOM_LIMITS.DEFAULT_MAX_PLAYERS, 20);
  assert.equal(ROOM_LIMITS.MAX_ACTIVE_ROOMS, 1_000);
});

test("public state is ordered, JSON-serialisable, and omits transport/internal fields", () => {
  const room = createRoomRecord({ code: "AB12CD", host: host(), createdAt: 123 });
  room.players.push({
    playerId: "player-guest",
    displayName: "Guest",
    socketId: "socket-secret-guest",
    ready: true,
    joinOrder: 1,
    reconnectCredential: "private-credential",
  });

  const publicRoom = serializePublicRoom(room);
  const json = JSON.stringify(publicRoom);

  assert.deepEqual(publicRoom.players.map(({ playerId }) => playerId), ["player-host", "player-guest"]);
  assert.equal(publicRoom.players[0].isHost, true);
  assert.equal(publicRoom.players[1].isHost, false);
  assert.equal(publicRoom.players[1].connected, true);
  assert.equal(json.includes("socket-secret"), false);
  assert.equal(json.includes("reconnectCredential"), false);
  assert.equal(json.includes("createdAt"), false);
  assert.deepEqual(JSON.parse(json), publicRoom);
});

test("room lifecycle accepts only the declared states and enforces player capacity and host membership", () => {
  const room = createRoomRecord({ code: "AB12CD", host: host() });
  for (const state of Object.values(ROOM_STATE)) {
    room.state = state;
    assert.equal(assertRoomRecord(room), room);
  }

  room.state = "finished";
  assert.throws(() => assertRoomRecord(room), /unsupported state/);
  room.state = ROOM_STATE.WAITING;
  room.players.push({ playerId: "guest", displayName: "Guest", socketId: "socket-guest", ready: false, joinOrder: 1 });
  assert.equal(assertRoomRecord(room), room);
  room.players.push({ playerId: "third", displayName: "Third", socketId: "socket-third", ready: false, joinOrder: 2 });
  for (let i = 3; i < 20; i += 1) room.players.push({ playerId: `p${i}`, displayName: `Player ${i}`, socketId: `s${i}`, ready: false, joinOrder: i });
  assert.equal(assertRoomRecord(room), room);
  room.players.push({ playerId: "overflow", displayName: "Overflow", socketId: "s-overflow", ready: false, joinOrder: 20 });
  assert.throws(() => assertRoomRecord(room), /between 1 and 20 players/);

  room.players.splice(1);
  room.hostPlayerId = "missing-player";
  assert.throws(() => assertRoomRecord(room), /host must be a member/);
});

test("room lifecycle permits countdown cancellation and match start, and rejects skipped or backward transitions", () => {
  const room = createRoomRecord({ code: "AB12CD", host: host() });
  assert.throws(() => transitionRoomState(room, ROOM_STATE.IN_MATCH), /cannot transition from waiting/);

  transitionRoomState(room, ROOM_STATE.COUNTDOWN);
  transitionRoomState(room, ROOM_STATE.WAITING);
  transitionRoomState(room, ROOM_STATE.COUNTDOWN);
  transitionRoomState(room, ROOM_STATE.IN_MATCH);
  assert.equal(room.state, ROOM_STATE.IN_MATCH);
  assert.throws(() => transitionRoomState(room, ROOM_STATE.WAITING), /cannot transition from in_match/);
});

test("room registry enforces active-room limits, unique codes, and one-room-per-socket ownership", () => {
  const registry = new RoomRegistry({ maxRooms: 1 });
  const room = createRoomRecord({ code: "AB12CD", host: host() });

  registry.add(room);
  assert.equal(registry.size, 1);
  assert.equal(registry.getByCode(" ab12cd "), room);
  assert.equal(registry.getForSocket("socket-host"), room);
  assert.throws(() => registry.add(createRoomRecord({ code: "AB12CD", host: host("other", "socket-other") })), /already registered/);
  assert.throws(() => registry.add(createRoomRecord({ code: "EF34GH", host: host("other", "socket-other") })), /limit reached/);

  const secondRegistry = new RoomRegistry();
  secondRegistry.add(room);
  assert.throws(() => secondRegistry.add(createRoomRecord({ code: "EF34GH", host: host("other", "socket-host") })), /only one registered room/);
});

test("empty-room cleanup removes its room and membership indexes but preserves non-empty rooms", () => {
  const registry = new RoomRegistry();
  const room = createRoomRecord({ code: "AB12CD", host: host() });
  registry.add(room);

  assert.equal(registry.removeEmpty(room.code), false);
  room.players.length = 0;
  assert.equal(registry.removeEmpty(room.code), true);
  assert.equal(registry.size, 0);
  assert.equal(registry.getByCode(room.code), undefined);
  assert.equal(registry.getForSocket("socket-host"), undefined);
  assert.equal(registry.removeEmpty(room.code), false);
});

test("leaving removes socket membership and promotes the earliest remaining player when host leaves", () => {
  const registry = new RoomRegistry();
  const room = createRoomRecord({ code: "AB12CD", host: host() });
  registry.add(room);
  registry.addPlayer(room.code, {
    playerId: "player-guest",
    displayName: "Guest",
    socketId: "socket-guest",
    ready: false,
    joinOrder: 1,
  });

  const hostLeave = registry.leaveForSocket("socket-host");
  assert.equal(hostLeave.closed, false);
  assert.equal(hostLeave.hostChanged, true);
  assert.equal(hostLeave.room.hostPlayerId, "player-guest");
  assert.equal(hostLeave.remainingPlayers.length, 1);
  assert.equal(registry.getByCode(room.code), room);
  assert.equal(registry.getForSocket("socket-host"), undefined);
  assert.equal(registry.getForSocket("socket-guest"), room);
  assert.equal(registry.size, 1);
  assert.equal(registry.leaveForSocket("socket-host"), undefined);
});

test("connected-only host promotion waits for a disconnected host and preserves the successor", () => {
  const room = createRoomRecord({ code: "AB12CD", host: host() });
  room.players.push({ playerId: "player-guest", displayName: "Guest", socketId: null, ready: false, joinOrder: 1 });
  assert.equal(promoteRoomHost(room, { connectedOnly: true }), false);
  assert.equal(room.hostPlayerId, "player-host");
  room.players[1].socketId = "socket-guest";
  room.players[0].socketId = null;
  assert.equal(promoteRoomHost(room, { connectedOnly: true }), true);
  assert.equal(room.hostPlayerId, "player-guest");
  assert.equal(promoteRoomHost(room, { connectedOnly: true }), false);
  assert.equal(room.hostPlayerId, "player-guest");
});

for (const removal of ["leave", "expiry"]) {
  test(`host ${removal} prefers the earliest connected successor and retains an offline fallback`, () => {
    const registry = new RoomRegistry();
    const room = registry.add(createRoomRecord({ code: "ABC234", host: host() }));
    for (const [index, id] of ["offline", "first", "second"].entries()) {
      registry.addPlayer(room.code, { ...host(id, id), ready: false, joinOrder: index + 1 });
    }
    registry.markDisconnected("offline", 10);
    if (removal === "leave") registry.leaveForSocket("socket-host");
    else {
      registry.markDisconnected("socket-host", 20).player.reconnectTokenHash = "expired";
      registry.expireDisconnectedPlayer("expired");
    }
    assert.equal(room.hostPlayerId, "first");
    registry.leaveForSocket("first");
    assert.equal(room.hostPlayerId, "second");
    registry.leaveForSocket("second");
    assert.equal(room.hostPlayerId, "offline");
  });
}
