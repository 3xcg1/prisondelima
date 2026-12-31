import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";
import { createConfig } from "../server/config.js";
import { normalizeRoomCode, validateDisplayName } from "../public/js/lobby.js";
import { RoomRegistry, createRoomRecord } from "../server/room-model.js";
import {
  createRoomForSocket,
  cancelRoomCountdown,
  completeRoomCountdown,
  generateUniqueRoomCode,
  disconnectRoomMemberForSocket,
  expireDisconnectedRoomPlayer,
  issueReconnectTokenForSocket,
  joinRoomForSocket,
  resumeRoomPlayerForSocket,
  RECONNECT_GRACE_MS,
  requestRoomStartForSocket,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  setRoomReadyForSocket,
  updateRoomMatchSettingsForSocket,
  updateRoomVisibilityForSocket,
} from "../server/room-service.js";
import { validateRoomReadyUpdate, validateRoomResume, validateRoomSettingsUpdate } from "../server/validation.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let port;
let serverProcess;

function getAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

function startTestServer(testPort) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["server/server.js"], {
      cwd: projectRoot,
      env: { ...process.env, NODE_ENV: "test", PORT: String(testPort) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const timeout = setTimeout(() => {
      reject(new Error(`Test server did not start. Output: ${output}`));
    }, 5_000);

    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (chunk.toString().includes('"event":"server.listening"')) {
        clearTimeout(timeout);
        resolve(child);
      }
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Test server exited early with code ${code}. Output: ${output}`));
    });
  });
}

async function stopTestServer(child) {
  if (!child || child.exitCode !== null) {
    return;
  }

  await new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

function waitForEvent(socket, eventName, timeoutMs = 3_000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, timeoutMs);
    const onEvent = (...args) => {
      clearTimeout(timeout);
      resolve(args);
    };
    socket.once(eventName, onEvent);
  });
}

async function connectTestSocket(t) {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });
  t.after(() => socket.close());
  const ready = waitForEvent(socket, "connection:ready");
  socket.connect();
  const [{ socketId }] = await ready;
  return { socket, socketId };
}

async function createRoomWithClients(t, count) {
  const clients = [];
  const reconnectTokens = [];
  for (let index = 0; index < count; index += 1) clients.push(await connectTestSocket(t));
  const created = waitForEvent(clients[0].socket, "room:created");
  clients[0].socket.emit("room:create", { displayName: "Player 1" });
  const [{ room: initialRoom, reconnectToken }] = await created;
  let room = initialRoom;
  reconnectTokens.push(reconnectToken);
  for (let index = 1; index < count; index += 1) {
    const joined = waitForEvent(clients[index].socket, "room:joined");
    const updates = clients.slice(0, index).map((client) => waitForEvent(client.socket, "room:updated"));
    clients[index].socket.emit("room:join", { roomCode: room.code, displayName: `Player ${index + 1}` });
    const [{ room: joinedRoom, reconnectToken: token }] = await joined;
    room = joinedRoom;
    reconnectTokens.push(token);
    const snapshots = await Promise.all(updates);
    for (const [{ room: snapshot }] of snapshots) assert.deepEqual(snapshot, joinedRoom);
  }
  return { clients, room, reconnectTokens };
}

before(async () => {
  port = await getAvailablePort();
  serverProcess = await startTestServer(port);
});

after(async () => {
  await stopTestServer(serverProcess);
});

test("serves the frontend and returns a safe 404 response", async () => {
  const homeResponse = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(homeResponse.status, 200);
  const homeHtml = await homeResponse.text();
  assert.match(homeHtml, /Prisoner's Dilemma/);
  assert.match(homeHtml, /href="#create-room"/);

  const lobbyResponse = await fetch(`http://127.0.0.1:${port}/lobby.html`);
  assert.equal(lobbyResponse.status, 200);
  const lobbyHtml = await lobbyResponse.text();
  assert.match(lobbyHtml, /aria-label="Main navigation"/);
  assert.equal(homeHtml, lobbyHtml);
  assert.match(lobbyHtml, /href="#create-room"/);
  assert.match(lobbyHtml, /href="#join-room"/);
  assert.match(lobbyHtml, /id="create-room"/);
  assert.match(lobbyHtml, /id="join-room"/);
  assert.match(lobbyHtml, /id="room-start"/);
  assert.match(lobbyHtml, /id="room-leave"/);
  assert.match(lobbyHtml, />Leave Room<\/button>/);
  assert.match(lobbyHtml, /id="match-status"/);
  assert.match(lobbyHtml, /data-room-form="create"/);
  assert.match(lobbyHtml, /data-room-form="join"/);
  assert.match(lobbyHtml, /name="roomCode"/);
  assert.match(lobbyHtml, /data-form-feedback role="status" aria-live="polite"/);
  assert.match(lobbyHtml, /id="waiting-room"/);
  assert.match(lobbyHtml, /id="room-roster"/);
  assert.match(lobbyHtml, /id="room-notice"/);

  const missingResponse = await fetch(`http://127.0.0.1:${port}/missing`);
  assert.equal(missingResponse.status, 404);
  assert.deepEqual(await missingResponse.json(), {
    error: { code: "NOT_FOUND", message: "The requested resource was not found." },
  });
});

test("completes the validated Socket.IO connection handshake", async (t) => {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });
  t.after(() => socket.close());

  const ready = waitForEvent(socket, "connection:ready");
  socket.connect();
  const [{ socketId }] = await ready;
  assert.equal(typeof socketId, "string");
  assert.ok(socketId.length > 0);

  const acknowledged = waitForEvent(socket, "connection:acknowledged");
  socket.emit("connection:ack", { socketId });
  assert.deepEqual(await acknowledged, [{ socketId }]);
});

test("rejects an invalid Socket.IO payload with a safe error", async (t) => {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });
  t.after(() => socket.close());

  const ready = waitForEvent(socket, "connection:ready");
  socket.connect();
  await ready;

  const rejected = waitForEvent(socket, "app:error");
  socket.emit("connection:ack", { unexpected: true });
  assert.deepEqual(await rejected, [{
    error: { code: "INVALID_PAYLOAD", message: "Payload contains unsupported fields." },
  }]);
});

test("generates collision-free room codes and fails safely after bounded retries", () => {
  let randomCall = 0;
  const choices = [0, 1];
  const registry = { getByCode: (code) => (code === "AAAAAA" ? { code } : undefined) };
  const code = generateUniqueRoomCode(registry, {
    attempts: 2,
    randomInteger: () => choices[Math.floor(randomCall++ / ROOM_CODE_LENGTH)],
  });
  assert.equal(code, "BBBBBB");
  assert.equal(code.length, ROOM_CODE_LENGTH);
  assert.equal(ROOM_CODE_ALPHABET.length, 32);

  assert.throws(
    () => generateUniqueRoomCode({ getByCode: () => true }, { attempts: 1, randomInteger: () => 0 }),
    { code: "ROOM_CODE_UNAVAILABLE" },
  );
});

test("rejects room creation when the active-room limit is reached", () => {
  const registry = new RoomRegistry({ maxRooms: 1 });
  registry.add(createRoomRecord({
    code: "AAAAAA",
    host: { playerId: "existing-host", displayName: "Existing", socketId: "existing-socket" },
  }));

  assert.throws(
    () => createRoomForSocket({ registry, socketId: "new-socket", displayName: "New Host" }),
    { code: "ROOM_CAPACITY_REACHED" },
  );
});

test("creates a room with server-assigned host identity and returns only public room state", async (t) => {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });
  t.after(() => socket.close());

  const ready = waitForEvent(socket, "connection:ready");
  socket.connect();
  const [{ socketId }] = await ready;

  const rejected = waitForEvent(socket, "app:error");
  socket.emit("room:create", { displayName: "Alice", code: "FORGED1", hostPlayerId: "client-host" });
  assert.equal((await rejected)[0].error.code, "INVALID_PAYLOAD");

  const created = waitForEvent(socket, "room:created");
  socket.emit("room:create", { displayName: "  Alice  " });
  const [{ room, playerId }] = await created;
  assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(room.state, "waiting");
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].displayName, "Alice");
  assert.equal(room.players[0].isHost, true);
  assert.equal(playerId, room.hostPlayerId);
  assert.match(room.hostPlayerId, /^[0-9a-f-]{36}$/i);
  assert.notEqual(room.hostPlayerId, socketId);
  assert.equal(JSON.stringify(room).includes("socketId"), false);

  const alreadyInRoom = waitForEvent(socket, "app:error");
  socket.emit("room:create", { displayName: "Alice again" });
  assert.equal((await alreadyInRoom)[0].error.code, "ALREADY_IN_ROOM");
});

test("rejects invalid room-create display names", async (t) => {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });
  t.after(() => socket.close());

  const ready = waitForEvent(socket, "connection:ready");
  socket.connect();
  await ready;

  const rejected = waitForEvent(socket, "app:error");
  socket.emit("room:create", { displayName: "   " });
  assert.equal((await rejected)[0].error.code, "INVALID_DISPLAY_NAME");

  for (const displayName of ["A".repeat(25), "Invalid\u0001Name"]) {
    const invalidName = waitForEvent(socket, "app:error");
    socket.emit("room:create", { displayName });
    assert.equal((await invalidName)[0].error.code, "INVALID_DISPLAY_NAME");
  }
});

test("room supports three players and synchronizes the authoritative roster to every member", async (t) => {
  const hostClient = await connectTestSocket(t);
  const joiningClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);

  const created = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await created;

  const hostRosterUpdate = waitForEvent(hostClient.socket, "room:updated");
  const joiningRosterUpdate = waitForEvent(joiningClient.socket, "room:updated");
  const joined = waitForEvent(joiningClient.socket, "room:joined");
  joiningClient.socket.emit("room:join", {
    roomCode: createdRoom.code.toLowerCase(),
    displayName: "Guest",
  });
  const [{ room: joinedRoom, playerId: joiningPlayerId }] = await joined;
  const [{ room: hostUpdatedRoom }] = await hostRosterUpdate;
  const [{ room: joiningUpdatedRoom }] = await joiningRosterUpdate;

  assert.equal(joinedRoom.code, createdRoom.code);
  for (const updatedRoom of [hostUpdatedRoom, joiningUpdatedRoom]) {
    assert.equal(updatedRoom.code, createdRoom.code);
    assert.deepEqual(updatedRoom.players.map(({ displayName }) => displayName), ["Host", "Guest"]);
  }
  assert.deepEqual(joinedRoom.players.map(({ displayName }) => displayName), ["Host", "Guest"]);
  assert.equal(joinedRoom.players[0].isHost, true);
  assert.equal(joinedRoom.players[1].isHost, false);
  assert.equal(joinedRoom.players[1].connected, true);
  assert.equal(joiningPlayerId, joinedRoom.players[1].playerId);

  const alreadyJoined = waitForEvent(joiningClient.socket, "app:error");
  joiningClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest Again" });
  assert.equal((await alreadyJoined)[0].error.code, "ALREADY_IN_ROOM");

  const hostThirdRoster = waitForEvent(hostClient.socket, "room:updated");
  const joiningThirdRoster = waitForEvent(joiningClient.socket, "room:updated");
  const thirdRoster = waitForEvent(thirdClient.socket, "room:updated");
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  const [{ room: thirdRoom }] = await thirdJoined;
  for (const [{ room: snapshot }] of await Promise.all([hostThirdRoster, joiningThirdRoster, thirdRoster])) {
    assert.deepEqual(snapshot, thirdRoom);
  }
  assert.deepEqual(thirdRoom.players.map(({ displayName }) => displayName), ["Host", "Guest", "Third"]);
});

test("room capacity is 20 and the 21st player is rejected", async (t) => {
  const { clients, room } = await createRoomWithClients(t, 20);
  assert.equal(room.players.length, 20);
  const newcomer = await connectTestSocket(t);
  const rejected = waitForEvent(newcomer.socket, "app:error");
  newcomer.socket.emit("room:join", { roomCode: room.code, displayName: "Player 21" });
  assert.equal((await rejected)[0].error.code, "ROOM_FULL");
});

test("returns stable errors for malformed, nonexistent, and duplicate-name joins", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const malformed = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:join", { roomCode: "bad", displayName: "Guest" });
  assert.equal((await malformed)[0].error.code, "INVALID_ROOM_CODE");

  const missing = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:join", { roomCode: "222222", displayName: "Guest" });
  assert.equal((await missing)[0].error.code, "ROOM_NOT_FOUND");

  const created = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Dana" });
  const [{ room }] = await created;

  const duplicateName = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:join", { roomCode: room.code, displayName: "  dAnA " });
  assert.equal((await duplicateName)[0].error.code, "DUPLICATE_PLAYER_NAME");

  const validJoin = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: room.code, displayName: "Eli" });
  const [{ room: joinedRoom }] = await validJoin;
  assert.equal(joinedRoom.players.length, 2);
});

test("room operations authorize the registered host before changing settings or requesting a start", () => {
  const registry = new RoomRegistry();
  const room = createRoomRecord({
    code: "AB12CD",
    host: { playerId: "host-id", displayName: "Host", socketId: "host-socket" },
  });
  registry.add(room);
  registry.addPlayer(room.code, {
    playerId: "guest-id",
    displayName: "Guest",
    socketId: "guest-socket",
    ready: false,
    joinOrder: 1,
  });

  assert.equal(updateRoomVisibilityForSocket({
    registry,
    socketId: "host-socket",
    visibility: "public",
  }).settings.visibility, "public");
  assert.throws(() => updateRoomVisibilityForSocket({
    registry,
    socketId: "guest-socket",
    visibility: "private",
  }), { code: "FORBIDDEN" });
  assert.equal(room.settings.visibility, "public");

  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "guest-socket" }), { code: "FORBIDDEN" });
  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "host-socket" }), { code: "ROOM_NOT_READY" });
  assert.equal(room.state, "waiting");
});

test("readiness changes are resolved from socket membership and only allowed while waiting", () => {
  const registry = new RoomRegistry();
  const room = createRoomRecord({
    code: "AB12CD",
    host: { playerId: "host-id", displayName: "Host", socketId: "host-socket" },
  });
  registry.add(room);
  registry.addPlayer(room.code, {
    playerId: "guest-id",
    displayName: "Guest",
    socketId: "guest-socket",
    ready: false,
    joinOrder: 1,
  });

  assert.equal(setRoomReadyForSocket({ registry, socketId: "guest-socket", ready: true }), room);
  assert.equal(room.players[1].ready, true);
  assert.throws(
    () => setRoomReadyForSocket({ registry, socketId: "unknown-socket", ready: true }),
    { code: "NOT_IN_ROOM" },
  );

  room.state = "countdown";
  assert.throws(
    () => setRoomReadyForSocket({ registry, socketId: "host-socket", ready: true }),
    { code: "ROOM_NOT_WAITING" },
  );
});

test("ready update payload accepts only a boolean ready value", () => {
  assert.deepEqual(validateRoomReadyUpdate({ ready: true }), { ready: true });
  assert.deepEqual(validateRoomReadyUpdate({ ready: false }), { ready: false });
  assert.throws(() => validateRoomReadyUpdate({ ready: "true" }), { code: "INVALID_READY_STATE" });
  assert.throws(() => validateRoomReadyUpdate({ ready: true, playerId: "forged" }), { code: "INVALID_PAYLOAD" });
});

test("match settings validate bounded rounds and the supported timer choices", () => {
  assert.deepEqual(validateRoomSettingsUpdate({ rounds: 5, turnTimerSeconds: 30 }), { rounds: 5, turnTimerSeconds: 30 });
  assert.deepEqual(validateRoomSettingsUpdate({ rounds: 1000, turnTimerSeconds: 90 }), { rounds: 1000, turnTimerSeconds: 90 });
  assert.deepEqual(validateRoomSettingsUpdate({ rounds: null, turnTimerSeconds: null }), { rounds: null, turnTimerSeconds: null });
  for (const rounds of [0, 1001, 2.5, "10", "unlimited"]) {
    assert.throws(() => validateRoomSettingsUpdate({ rounds, turnTimerSeconds: null }), { code: "INVALID_ROOM_SETTING" });
  }
  for (const turnTimerSeconds of [15, 45, "30", false]) {
    assert.throws(() => validateRoomSettingsUpdate({ rounds: 5, turnTimerSeconds }), { code: "INVALID_ROOM_SETTING" });
  }
  assert.throws(() => validateRoomSettingsUpdate({ rounds: 5 }), { code: "INVALID_PAYLOAD" });
  assert.deepEqual(validateRoomSettingsUpdate({ visibility: "public" }), { visibility: "public" });
});

test("reconnect payload accepts only a well-formed private token", () => {
  assert.deepEqual(validateRoomResume({ reconnectToken: "A".repeat(43) }), { reconnectToken: "A".repeat(43) });
  assert.throws(() => validateRoomResume({ reconnectToken: "short" }), { code: "INVALID_RECONNECT_TOKEN" });
  assert.throws(() => validateRoomResume({ reconnectToken: "A".repeat(43), playerId: "forged" }), { code: "INVALID_PAYLOAD" });
});

test("only the host can update match settings while waiting", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  registry.addPlayer(room.code, { playerId: "guest-id", displayName: "Guest", socketId: "guest-socket", ready: false, joinOrder: 1 });
  assert.equal(updateRoomMatchSettingsForSocket({ registry, socketId: "host-socket", rounds: 20, turnTimerSeconds: 60 }), room);
  assert.deepEqual(room.settings, { rounds: 20, turnTimerSeconds: 60, visibility: "private", scoringMode: "pairwise" });
  assert.throws(() => updateRoomMatchSettingsForSocket({ registry, socketId: "guest-socket", rounds: 50, turnTimerSeconds: 90 }), { code: "FORBIDDEN" });
  const before = { ...room.settings };
  for (const scoringMode of ["collective", "hybrid"]) {
    assert.throws(() => updateRoomMatchSettingsForSocket({
      registry, socketId: "host-socket", rounds: 50, turnTimerSeconds: 90, visibility: "public", scoringMode,
    }), { code: "INVALID_ROOM_SETTING" });
    assert.deepEqual(room.settings, before);
  }
  assert.equal(room.settings.rounds, 20);
  room.state = "countdown";
  assert.throws(() => updateRoomMatchSettingsForSocket({ registry, socketId: "host-socket", rounds: 50, turnTimerSeconds: 90 }), { code: "ROOM_NOT_EDITABLE" });
});

test("match start requires two connected ready members and follows legal countdown transitions", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  room.players[0].ready = true;
  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "host-socket" }), { code: "ROOM_NOT_READY" });
  registry.addPlayer(room.code, { playerId: "guest-id", displayName: "Guest", socketId: "guest-socket", ready: false, joinOrder: 1 });
  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "host-socket" }), { code: "ROOM_NOT_READY" });
  room.players.forEach((player) => { player.ready = true; });
  room.players[1].socketId = null;
  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "host-socket" }), { code: "ROOM_NOT_READY" });
  room.players[1].socketId = "guest-socket";
  assert.equal(requestRoomStartForSocket({ registry, socketId: "host-socket" }), room);
  assert.equal(room.state, "countdown");
  assert.throws(() => requestRoomStartForSocket({ registry, socketId: "host-socket" }), { code: "ROOM_NOT_READY" });
  assert.equal(cancelRoomCountdown(room), room);
  assert.equal(room.state, "waiting");
  assert.equal(requestRoomStartForSocket({ registry, socketId: "host-socket" }), room);
  assert.equal(completeRoomCountdown(room), room);
  assert.equal(room.state, "in_match");
});

test("lobby recovery rebinds the same player, rotates credentials, and rejects stale sockets", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  const oldToken = issueReconnectTokenForSocket({ registry, socketId: "host-socket" });
  assert.throws(() => resumeRoomPlayerForSocket({ registry, socketId: "duplicate-socket", reconnectToken: oldToken }), { code: "PLAYER_STILL_CONNECTED" });
  joinRoomForSocket({ registry, socketId: "guest-socket", roomCode: room.code, displayName: "Guest", createId: () => "guest-id" });
  issueReconnectTokenForSocket({ registry, socketId: "guest-socket" });
  room.players[0].ready = true;

  const disconnected = disconnectRoomMemberForSocket({ registry, socketId: "host-socket", now: () => 100 });
  assert.equal(disconnected.room.players[0].socketId, null);
  assert.equal(disconnected.room.players[0].ready, true);
  assert.equal(disconnected.room.hostPlayerId, "guest-id");
  assert.throws(() => setRoomReadyForSocket({ registry, socketId: "host-socket", ready: false }), { code: "NOT_IN_ROOM" });

  const resumed = resumeRoomPlayerForSocket({ registry, socketId: "host-reconnected", reconnectToken: oldToken, now: () => 101 });
  assert.equal(resumed.player.playerId, "host-id");
  assert.equal(resumed.room.hostPlayerId, "guest-id");
  assert.equal(resumed.player.ready, true);
  assert.notEqual(resumed.reconnectToken, oldToken);
  assert.throws(() => resumeRoomPlayerForSocket({ registry, socketId: "stale-replay", reconnectToken: oldToken, now: () => 102 }), { code: "PLAYER_STILL_CONNECTED" });
  assert.throws(() => setRoomReadyForSocket({ registry, socketId: "host-socket", ready: false }), { code: "NOT_IN_ROOM" });
  assert.throws(() => updateRoomMatchSettingsForSocket({ registry, socketId: "host-socket", rounds: 20, turnTimerSeconds: null }), { code: "FORBIDDEN" });
  assert.equal(setRoomReadyForSocket({ registry, socketId: "host-reconnected", ready: false }), room);
  assert.equal(resumed.player.ready, false);
});

test("lobby recovery expires disconnected players after the grace window", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  const token = issueReconnectTokenForSocket({ registry, socketId: "host-socket" });
  disconnectRoomMemberForSocket({ registry, socketId: "host-socket", now: () => 1_000 });
  assert.throws(() => resumeRoomPlayerForSocket({
    registry,
    socketId: "too-late",
    reconnectToken: token,
    now: () => 1_001 + RECONNECT_GRACE_MS,
  }), { code: "RECONNECT_WINDOW_EXPIRED" });
  const expired = expireDisconnectedRoomPlayer({ registry, reconnectTokenHash: room.players[0].reconnectTokenHash });
  assert.equal(expired.closed, true);
  assert.equal(registry.size, 0);
});

test("a disconnected guest expires without removing the connected host, and the slot can be reused", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  const guest = joinRoomForSocket({ registry, socketId: "guest-socket", roomCode: room.code, displayName: "Guest", createId: () => "guest-id" });
  issueReconnectTokenForSocket({ registry, socketId: "guest-socket" });
  const tokenHash = guest.players[1].reconnectTokenHash;
  disconnectRoomMemberForSocket({ registry, socketId: "guest-socket", now: () => 1_000 });

  const expired = expireDisconnectedRoomPlayer({ registry, reconnectTokenHash: tokenHash });
  assert.equal(expired.closed, false);
  assert.equal(expired.hostChanged, false);
  assert.equal(registry.getByCode(room.code), room);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostPlayerId, "host-id");
  assert.equal(registry.getForSocket("host-socket"), room);

  const replacement = joinRoomForSocket({ registry, socketId: "replacement-socket", roomCode: room.code, displayName: "Replacement", createId: () => "replacement-id" });
  assert.equal(replacement.players.length, 2);
  assert.equal(replacement.players[1].displayName, "Replacement");
});

test("a disconnected member may resume at the grace boundary, but not after it", () => {
  const registry = new RoomRegistry();
  createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  const token = issueReconnectTokenForSocket({ registry, socketId: "host-socket" });
  disconnectRoomMemberForSocket({ registry, socketId: "host-socket", now: () => 10_000 });

  const resumed = resumeRoomPlayerForSocket({
    registry,
    socketId: "boundary-socket",
    reconnectToken: token,
    now: () => 10_000 + RECONNECT_GRACE_MS,
  });
  assert.equal(resumed.player.socketId, "boundary-socket");
  const secondDisconnectAt = 10_000 + RECONNECT_GRACE_MS;
  disconnectRoomMemberForSocket({ registry, socketId: "boundary-socket", now: () => secondDisconnectAt });
  assert.throws(() => resumeRoomPlayerForSocket({
    registry,
    socketId: "late-socket",
    reconnectToken: resumed.reconnectToken,
    now: () => secondDisconnectAt + RECONNECT_GRACE_MS + 1,
  }), { code: "RECONNECT_WINDOW_EXPIRED" });
});

test("a room in countdown or in-match state rejects new joins", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  registry.addPlayer(room.code, { playerId: "guest-id", displayName: "Guest", socketId: "guest-socket", ready: false, joinOrder: 1 });
  room.state = "countdown";
  assert.throws(() => joinRoomForSocket({ registry, socketId: "third-socket", roomCode: room.code, displayName: "Third" }), { code: "ROOM_NOT_JOINABLE" });
  room.state = "in_match";
  assert.throws(() => joinRoomForSocket({ registry, socketId: "third-socket", roomCode: room.code, displayName: "Third" }), { code: "ROOM_NOT_JOINABLE" });
  assert.equal(room.players.length, 2);
});

test("joining a room with a disconnected sole host promotes the connected joiner", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host-socket", displayName: "Host", createId: () => "host-id", randomInteger: () => 0 });
  disconnectRoomMemberForSocket({ registry, socketId: "host-socket", now: () => 100 });
  assert.equal(room.hostPlayerId, "host-id");

  const joined = joinRoomForSocket({ registry, socketId: "guest-socket", roomCode: room.code, displayName: "Guest", createId: () => "guest-id" });
  assert.equal(joined.hostPlayerId, "guest-id");
  assert.equal(joined.players[0].socketId, null);
  assert.equal(registry.getForSocket("guest-socket"), room);
});

test("host can update a room setting while non-host updates and start attempts are forbidden", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;

  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await joinedEvent;

  const updatedEvent = waitForEvent(hostClient.socket, "room:settings:updated");
  hostClient.socket.emit("room:settings:update", { visibility: "public" });
  const [{ room: updatedRoom }] = await updatedEvent;
  assert.equal(updatedRoom.settings.visibility, "public");

  const deniedSetting = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:settings:update", { visibility: "private" });
  assert.equal((await deniedSetting)[0].error.code, "FORBIDDEN");

  const deniedStart = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:start", {});
  assert.equal((await deniedStart)[0].error.code, "FORBIDDEN");

  const hostStart = waitForEvent(hostClient.socket, "app:error");
  hostClient.socket.emit("room:start", {});
  assert.equal((await hostStart)[0].error.code, "ROOM_NOT_READY");
  assert.equal(updatedRoom.state, "waiting");
});

test("room start gates readiness and broadcasts the same countdown and match-start state", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;

  const singlePlayerDenied = waitForEvent(hostClient.socket, "app:error");
  hostClient.socket.emit("room:start", {});
  assert.equal((await singlePlayerDenied)[0].error.code, "ROOM_NOT_READY");

  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  const hostJoinedSnapshot = waitForEvent(hostClient.socket, "room:updated");
  const guestJoinedSnapshot = waitForEvent(guestClient.socket, "room:updated");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await Promise.all([joinedEvent, hostJoinedSnapshot, guestJoinedSnapshot]);
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const rosterUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  await Promise.all([thirdJoined, ...rosterUpdates]);
  // Wait for each snapshot on every socket before listening for countdown.
  for (const client of [hostClient, guestClient]) {
    const updates = [hostClient, guestClient, thirdClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
    client.socket.emit("room:ready:update", { ready: true });
    await Promise.all(updates);
    if (client === hostClient) {
      const oneReadyDenied = waitForEvent(hostClient.socket, "app:error");
      hostClient.socket.emit("room:start", {});
      assert.equal((await oneReadyDenied)[0].error.code, "ROOM_NOT_READY");
    }
  }

  const received = { host: [], guest: [], third: [] };
  const record = (key) => ({ room, secondsRemaining }) => received[key].push({ state: room.state, secondsRemaining });
  hostClient.socket.on("room:countdown", record("host"));
  guestClient.socket.on("room:countdown", record("guest"));
  thirdClient.socket.on("room:countdown", record("third"));
  const startedHost = waitForEvent(hostClient.socket, "room:started", 5_000);
  const startedGuest = waitForEvent(guestClient.socket, "room:started", 5_000);
  const startedThird = waitForEvent(thirdClient.socket, "room:started", 5_000);
  const countdownStateHost = waitForEvent(hostClient.socket, "room:updated");
  const countdownStateGuest = waitForEvent(guestClient.socket, "room:updated");
  const countdownStateThird = waitForEvent(thirdClient.socket, "room:updated");
  hostClient.socket.emit("room:start", {});
  const [[{ room: hostCountdown }], [{ room: guestCountdown }], [{ room: thirdCountdown }], [{ room: hostStarted }], [{ room: guestStarted }], [{ room: thirdStarted }]] = await Promise.all([
    countdownStateHost, countdownStateGuest, countdownStateThird, startedHost, startedGuest, startedThird,
  ]);
  assert.equal(hostCountdown.state, "countdown");
  assert.equal(guestCountdown.state, "countdown");
  assert.equal(thirdCountdown.state, "countdown");
  assert.equal(hostStarted.state, "in_match");
  assert.deepEqual(guestStarted, hostStarted);
  assert.deepEqual(thirdStarted, hostStarted);
  assert.deepEqual(received.host.map(({ secondsRemaining }) => secondsRemaining), [3, 2, 1]);
  assert.deepEqual(received.guest, received.host);
  assert.deepEqual(received.third, received.host);
});

test("an explicit leave cancels an active countdown and returns the remaining room to waiting", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;
  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  const hostJoinedSnapshot = waitForEvent(hostClient.socket, "room:updated");
  const guestJoinedSnapshot = waitForEvent(guestClient.socket, "room:updated");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await Promise.all([joinedEvent, hostJoinedSnapshot, guestJoinedSnapshot]);
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const rosterUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  await Promise.all([thirdJoined, ...rosterUpdates]);

  for (const client of [hostClient, guestClient, thirdClient]) {
    const updates = [hostClient, guestClient, thirdClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
    client.socket.emit("room:ready:update", { ready: true });
    await Promise.all(updates);
  }

  const hostCountdown = waitForEvent(hostClient.socket, "room:countdown");
  const guestCountdown = waitForEvent(guestClient.socket, "room:countdown");
  const thirdCountdown = waitForEvent(thirdClient.socket, "room:countdown");
  const hostRoomUpdate = waitForEvent(hostClient.socket, "room:updated");
  const guestRoomUpdate = waitForEvent(guestClient.socket, "room:updated");
  const thirdRoomUpdate = waitForEvent(thirdClient.socket, "room:updated");
  hostClient.socket.emit("room:start", {});
  await Promise.all([hostCountdown, guestCountdown, thirdCountdown, hostRoomUpdate, guestRoomUpdate, thirdRoomUpdate]);

  const cancelled = waitForEvent(hostClient.socket, "room:countdown:cancelled");
  const remainingRoom = waitForEvent(hostClient.socket, "room:updated");
  const left = waitForEvent(guestClient.socket, "room:left");
  guestClient.socket.emit("room:leave", {});
  const [[{ room: cancelledRoom }], [{ room: waitingRoom }]] = await Promise.all([cancelled, remainingRoom]);
  assert.equal(cancelledRoom.state, "waiting");
  assert.equal(waitingRoom.state, "waiting");
  assert.deepEqual(waitingRoom.players.map(({ displayName, isHost }) => ({ displayName, isHost })), [
    { displayName: "Host", isHost: true }, { displayName: "Third", isHost: false },
  ]);
  assert.equal((await left)[0].closed, false);
});

test("unexpected host disconnect preserves the lobby, migrates host, and reconnect restores the same member", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom, reconnectToken }] = await createdEvent;
  assert.equal(typeof reconnectToken, "string");
  assert.equal(JSON.stringify(createdRoom).includes("reconnectToken"), false);
  assert.equal(JSON.stringify(createdRoom).includes("reconnectTokenHash"), false);

  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  const hostJoinedSnapshot = waitForEvent(hostClient.socket, "room:updated");
  const guestJoinedSnapshot = waitForEvent(guestClient.socket, "room:updated");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  const [{ room: joinedRoom, reconnectToken: guestToken }] = await joinedEvent;
  await Promise.all([hostJoinedSnapshot, guestJoinedSnapshot]);
  assert.equal(typeof guestToken, "string");
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const thirdJoinUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  const [{ room: withThird }] = await thirdJoined;
  await Promise.all(thirdJoinUpdates);
  assert.equal(withThird.players.length, 3);

  const hostSettings = waitForEvent(hostClient.socket, "room:updated");
  const guestSettings = waitForEvent(guestClient.socket, "room:updated");
  const thirdSettings = waitForEvent(thirdClient.socket, "room:updated");
  const settingsAck = waitForEvent(hostClient.socket, "room:settings:updated");
  hostClient.socket.emit("room:settings:update", { rounds: 20, turnTimerSeconds: 60 });
  await Promise.all([hostSettings, guestSettings, thirdSettings, settingsAck]);

  const hostReady = waitForEvent(hostClient.socket, "room:updated");
  const guestReady = waitForEvent(guestClient.socket, "room:updated");
  const thirdReady = waitForEvent(thirdClient.socket, "room:updated");
  hostClient.socket.emit("room:ready:update", { ready: true });
  await Promise.all([hostReady, guestReady, thirdReady]);

  const disconnectedSnapshot = waitForEvent(guestClient.socket, "room:updated");
  const thirdDisconnectedSnapshot = waitForEvent(thirdClient.socket, "room:updated");
  hostClient.socket.disconnect();
  const [{ room: disconnectedRoom }] = await disconnectedSnapshot;
  const [{ room: thirdDisconnectedRoom }] = await thirdDisconnectedSnapshot;
  assert.deepEqual(thirdDisconnectedRoom, disconnectedRoom);
  assert.equal(disconnectedRoom.players[0].connected, false);
  assert.equal(disconnectedRoom.players[0].ready, true);
  assert.equal(disconnectedRoom.players[1].isHost, true);

  const resumedClient = await connectTestSocket(t);
  const resumed = waitForEvent(resumedClient.socket, "room:resumed");
  const reconnectedSnapshot = waitForEvent(guestClient.socket, "room:updated");
  const thirdReconnectedSnapshot = waitForEvent(thirdClient.socket, "room:updated");
  resumedClient.socket.emit("room:resume", { reconnectToken });
  const [{ room: resumedRoom, playerId, reconnectToken: rotatedToken }] = await resumed;
  const [{ room: guestRoom }] = await reconnectedSnapshot;
  const [{ room: thirdRoom }] = await thirdReconnectedSnapshot;
  assert.equal(playerId, createdRoom.players[0].playerId);
  assert.notEqual(rotatedToken, reconnectToken);
  assert.deepEqual(resumedRoom, guestRoom);
  assert.deepEqual(resumedRoom, thirdRoom);
  assert.equal(resumedRoom.players[0].connected, true);
  assert.equal(resumedRoom.players[0].ready, true);
  assert.deepEqual(resumedRoom.settings, { rounds: 20, turnTimerSeconds: 60, visibility: "private", scoringMode: "pairwise" });
  assert.equal(resumedRoom.players[0].isHost, false);
  assert.equal(resumedRoom.players[1].isHost, true);

  // A confirmed replacement permanently retires the old token.
  resumedClient.socket.emit("room:resume:confirm", { reconnectToken: rotatedToken });
  const barrier = waitForEvent(resumedClient.socket, "connection:acknowledged");
  resumedClient.socket.emit("connection:ack", { socketId: resumedClient.socket.id });
  await barrier;
  const staleCredentialClient = await connectTestSocket(t);
  const staleTokenError = waitForEvent(staleCredentialClient.socket, "app:error");
  staleCredentialClient.socket.emit("room:resume", { reconnectToken });
  assert.equal((await staleTokenError)[0].error.code, "INVALID_RECONNECT_TOKEN");
});

test("unexpected guest disconnect is restored by the private token without a new join or duplicate player", async (t) => {
  const { clients, room, reconnectTokens } = await createRoomWithClients(t, 4);
  const [host, guest, third, fourth] = clients;
  const originalId = room.players[1].playerId;
  const readinessUpdates = clients.map(({ socket }) => waitForEvent(socket, "room:updated"));
  guest.socket.emit("room:ready:update", { ready: true });
  await Promise.all(readinessUpdates);
  const updateHost = waitForEvent(host.socket, "room:updated");
  const updateThird = waitForEvent(third.socket, "room:updated");
  const updateFourth = waitForEvent(fourth.socket, "room:updated");
  guest.socket.disconnect();
  const [[{ room: disconnected }], [{ room: disconnectedThird }], [{ room: disconnectedFourth }]] = await Promise.all([updateHost, updateThird, updateFourth]);
  assert.deepEqual(disconnected, disconnectedThird);
  assert.deepEqual(disconnected, disconnectedFourth);
  assert.equal(disconnected.players.length, 4);
  assert.equal(disconnected.players[1].connected, false);

  const restoredClient = await connectTestSocket(t);
  const restored = waitForEvent(restoredClient.socket, "room:resumed");
  const rosterHost = waitForEvent(host.socket, "room:updated");
  const rosterThird = waitForEvent(third.socket, "room:updated");
  const rosterFourth = waitForEvent(fourth.socket, "room:updated");
  restoredClient.socket.emit("room:resume", { reconnectToken: reconnectTokens[1] });
  const [{ room: restoredRoom, playerId, reconnectToken: rotated }] = await restored;
  assert.equal(playerId, originalId);
  assert.notEqual(rotated, reconnectTokens[1]);
  assert.equal(restoredRoom.players.length, 4);
  assert.equal(restoredRoom.players[1].ready, true);
  assert.equal(restoredRoom.players.filter(({ playerId: id }) => id === originalId).length, 1);
  assert.deepEqual((await rosterHost)[0].room, restoredRoom);
  assert.deepEqual((await rosterThird)[0].room, restoredRoom);
  assert.deepEqual((await rosterFourth)[0].room, restoredRoom);

  const stale = waitForEvent(guest.socket, "app:error");
  guest.socket.connect();
  await waitForEvent(guest.socket, "connection:ready");
  guest.socket.emit("room:resume", { reconnectToken: reconnectTokens[1] });
  assert.equal((await stale)[0].error.code, "PLAYER_STILL_CONNECTED");
});

test("unexpected disconnect during countdown cancels the countdown and migrates the host", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;
  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  const hostJoined = waitForEvent(hostClient.socket, "room:updated");
  const guestJoined = waitForEvent(guestClient.socket, "room:updated");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await Promise.all([joinedEvent, hostJoined, guestJoined]);
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const rosterUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  await Promise.all([thirdJoined, ...rosterUpdates]);

  for (const sender of [hostClient, guestClient, thirdClient]) {
    const updates = [hostClient, guestClient, thirdClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
    sender.socket.emit("room:ready:update", { ready: true });
    await Promise.all(updates);
  }
  const hostCountdown = waitForEvent(hostClient.socket, "room:countdown");
  const guestCountdown = waitForEvent(guestClient.socket, "room:countdown");
  const thirdCountdown = waitForEvent(thirdClient.socket, "room:countdown");
  hostClient.socket.emit("room:start", {});
  await Promise.all([hostCountdown, guestCountdown, thirdCountdown]);

  const cancelled = waitForEvent(guestClient.socket, "room:countdown:cancelled");
  const updated = waitForEvent(guestClient.socket, "room:updated");
  hostClient.socket.disconnect();
  const [[{ room: cancelledRoom }], [{ room: updatedRoom }]] = await Promise.all([cancelled, updated]);
  assert.equal(cancelledRoom.state, "waiting");
  assert.equal(updatedRoom.state, "waiting");
  assert.equal(updatedRoom.players[0].connected, false);
  assert.equal(updatedRoom.players[1].isHost, true);
});

test("host match settings are broadcast to both clients and non-host changes are rejected", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;
  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await joinedEvent;

  const hostSnapshot = waitForEvent(hostClient.socket, "room:updated");
  const guestSnapshot = waitForEvent(guestClient.socket, "room:updated");
  const hostAck = waitForEvent(hostClient.socket, "room:settings:updated");
  hostClient.socket.emit("room:settings:update", { rounds: 20, turnTimerSeconds: 60 });
  const [{ room: hostRoom }] = await hostSnapshot;
  const [{ room: guestRoom }] = await guestSnapshot;
  assert.deepEqual(hostRoom.settings, { rounds: 20, turnTimerSeconds: 60, visibility: "private", scoringMode: "pairwise" });
  assert.deepEqual(guestRoom.settings, hostRoom.settings);
  assert.deepEqual((await hostAck)[0].room.settings, hostRoom.settings);

  const denied = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:settings:update", { rounds: 50, turnTimerSeconds: 90 });
  assert.equal((await denied)[0].error.code, "FORBIDDEN");
});

test("guest can explicitly leave and remaining members receive the updated roster", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;

  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  const [{ reconnectToken }] = await joinedEvent;

  const rosterUpdate = waitForEvent(hostClient.socket, "room:updated");
  const leftEvent = waitForEvent(guestClient.socket, "room:left");
  guestClient.socket.emit("room:leave", {});
  const [{ room: updatedRoom }] = await rosterUpdate;
  assert.deepEqual(updatedRoom.players.map(({ displayName }) => displayName), ["Host"]);
  assert.equal(updatedRoom.players[0].isHost, true);
  assert.deepEqual((await leftEvent)[0], { roomCode: createdRoom.code, closed: false });

  const restorationDenied = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:resume", { reconnectToken });
  assert.equal((await restorationDenied)[0].error.code, "INVALID_RECONNECT_TOKEN");

  const notInRoom = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:leave", {});
  assert.equal((await notInRoom)[0].error.code, "NOT_IN_ROOM");

  const rejoinedByFreshRoom = waitForEvent(guestClient.socket, "room:created");
  guestClient.socket.emit("room:create", { displayName: "Guest again" });
  assert.notEqual((await rejoinedByFreshRoom)[0].room.code, createdRoom.code);
});

test("explicit host leave promotes the remaining player and announces the updated host", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom, reconnectToken }] = await createdEvent;
  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await joinedEvent;
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const joinUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  await Promise.all([thirdJoined, ...joinUpdates]);

  const rosterUpdate = waitForEvent(guestClient.socket, "room:updated");
  const thirdRosterUpdate = waitForEvent(thirdClient.socket, "room:updated");
  const leftEvent = waitForEvent(hostClient.socket, "room:left");
  hostClient.socket.emit("room:leave", {});
  const [{ room: migratedRoom }] = await rosterUpdate;
  const [{ room: thirdMigratedRoom }] = await thirdRosterUpdate;
  assert.deepEqual(thirdMigratedRoom, migratedRoom);
  assert.deepEqual(migratedRoom.players.map(({ displayName, isHost }) => ({ displayName, isHost })), [
    { displayName: "Guest", isHost: true }, { displayName: "Third", isHost: false },
  ]);
  assert.equal(migratedRoom.hostPlayerId, migratedRoom.players[0].playerId);
  assert.deepEqual((await leftEvent)[0], { roomCode: createdRoom.code, closed: false });

  const noHostRestore = waitForEvent(hostClient.socket, "app:error");
  hostClient.socket.emit("room:resume", { reconnectToken });
  assert.equal((await noHostRestore)[0].error.code, "INVALID_RECONNECT_TOKEN");

  const settingsUpdated = waitForEvent(guestClient.socket, "room:settings:updated");
  guestClient.socket.emit("room:settings:update", { visibility: "public" });
  assert.equal((await settingsUpdated)[0].room.settings.visibility, "public");

  const departedHostCreatesRoom = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Former host" });
  assert.notEqual((await departedHostCreatesRoom)[0].room.code, createdRoom.code);
});

test("host and guest ready/unready transitions broadcast authoritative state to every member", async (t) => {
  const hostClient = await connectTestSocket(t);
  const guestClient = await connectTestSocket(t);
  const thirdClient = await connectTestSocket(t);
  const createdEvent = waitForEvent(hostClient.socket, "room:created");
  hostClient.socket.emit("room:create", { displayName: "Host" });
  const [{ room: createdRoom }] = await createdEvent;
  const joinedEvent = waitForEvent(guestClient.socket, "room:joined");
  guestClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Guest" });
  await joinedEvent;
  const thirdJoined = waitForEvent(thirdClient.socket, "room:joined");
  const joinedUpdates = [hostClient, guestClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
  thirdClient.socket.emit("room:join", { roomCode: createdRoom.code, displayName: "Third" });
  await Promise.all([thirdJoined, ...joinedUpdates]);

  const invalidReady = waitForEvent(guestClient.socket, "app:error");
  guestClient.socket.emit("room:ready:update", { ready: "yes" });
  assert.equal((await invalidReady)[0].error.code, "INVALID_READY_STATE");

  const verifyReadyBroadcast = async (socket, ready, expectedReadyByName) => {
    const clientUpdates = [hostClient, guestClient, thirdClient].map(({ socket }) => waitForEvent(socket, "room:updated"));
    socket.emit("room:ready:update", { ready });
    const snapshots = await Promise.all(clientUpdates);
    for (const [{ room }] of snapshots) {
      assert.deepEqual(
        room.players.map((player) => [player.displayName, player.ready]),
        expectedReadyByName,
      );
    }
  };

  await verifyReadyBroadcast(hostClient.socket, true, [["Host", true], ["Guest", false], ["Third", false]]);
  await verifyReadyBroadcast(guestClient.socket, true, [["Host", true], ["Guest", true], ["Third", false]]);
  await verifyReadyBroadcast(hostClient.socket, false, [["Host", false], ["Guest", true], ["Third", false]]);
  await verifyReadyBroadcast(thirdClient.socket, true, [["Host", false], ["Guest", true], ["Third", true]]);
  await verifyReadyBroadcast(guestClient.socket, false, [["Host", false], ["Guest", false], ["Third", true]]);
});

test("rejects invalid configuration", () => {
  assert.throws(
    () => createConfig({ PORT: "not-a-port" }),
    { code: "INVALID_CONFIGURATION" },
  );
  assert.equal(createConfig({ MAX_ROOM_PLAYERS: "20" }).maxRoomPlayers, 20);
  assert.throws(() => createConfig({ MAX_ROOM_PLAYERS: "2" }), { code: "INVALID_CONFIGURATION" });
  assert.throws(() => createConfig({ MAX_ROOM_PLAYERS: "33" }), { code: "INVALID_CONFIGURATION" });
});

test("lobby form helpers normalize valid values and reject invalid names and room codes", () => {
  assert.deepEqual(validateDisplayName("  Alice  "), { value: "Alice" });
  assert.deepEqual(validateDisplayName("A".repeat(24)), { value: "A".repeat(24) });
  assert.ok(validateDisplayName("   ").error);
  assert.ok(validateDisplayName("A".repeat(25)).error);
  assert.ok(validateDisplayName("Bad\nName").error);

  assert.deepEqual(normalizeRoomCode(" abc234 "), { value: "ABC234" });
  assert.ok(normalizeRoomCode("ABC23").error);
  assert.ok(normalizeRoomCode("ABC23I").error);
});

test("combined visibility, rounds and timer updates are atomic, synchronized and host-only", async (t) => {
  const { clients } = await createRoomWithClients(t, 3);
  const [host, guest] = clients;
  const settings = { rounds: 37, turnTimerSeconds: 60, visibility: "public", scoringMode: "pairwise" };
  for (const scoringMode of ["collective", "hybrid"]) {
    for (const [client, code] of [[guest, "FORBIDDEN"], [host, "INVALID_ROOM_SETTING"]]) {
      const denied = waitForEvent(client.socket, "app:error");
      client.socket.emit("room:settings:update", { ...settings, scoringMode });
      assert.equal((await denied)[0].error.code, code);
    }
  }
  for (const scoringMode of [null, 1, {}, "unknown"]) {
    assert.throws(() => validateRoomSettingsUpdate({ ...settings, scoringMode }), { code: "INVALID_ROOM_SETTING" });
  }
  assert.deepEqual(validateRoomSettingsUpdate(settings), settings);
  assert.throws(() => validateRoomSettingsUpdate({ ...settings, visibility: "secret" }), { code: "INVALID_ROOM_SETTING" });
  assert.throws(() => validateRoomSettingsUpdate({ ...settings, rounds: 0 }), { code: "INVALID_ROOM_SETTING" });
  const updates = clients.map(({ socket }) => waitForEvent(socket, "room:updated"));
  const confirmation = waitForEvent(host.socket, "room:settings:updated");
  host.socket.emit("room:settings:update", settings);
  for (const [{ room }] of await Promise.all(updates)) assert.deepEqual(room.settings, settings);
  assert.deepEqual((await confirmation)[0].room.settings, settings);
  const forbidden = waitForEvent(guest.socket, "app:error");
  guest.socket.emit("room:settings:update", { rounds: 10, turnTimerSeconds: null, visibility: "private" });
  assert.equal((await forbidden)[0].error.code, "FORBIDDEN");
  const invalid = waitForEvent(host.socket, "app:error");
  host.socket.emit("room:settings:update", { ...settings, rounds: 0 });
  assert.equal((await invalid)[0].error.code, "INVALID_ROOM_SETTING");
  const unchanged = waitForEvent(host.socket, "room:settings:updated");
  host.socket.emit("room:settings:update", { visibility: "public" });
  assert.deepEqual((await unchanged)[0].room.settings, settings);
});

test("team settings require an exact roster at save and at start", () => {
  const registry = new RoomRegistry();
  const room = createRoomForSocket({ registry, socketId: "host", displayName: "Host", createId: () => "h", randomInteger: () => 0 });
  room.players[0].ready = true;
  registry.addPlayer(room.code, { playerId: "g", displayName: "Guest", socketId: "guest", ready: true, joinOrder: 1 });
  const request = { registry, socketId: "host", rounds: 3, turnTimerSeconds: 30, scoringMode: "hybrid" };
  for (const teams of [null, [], [["h"], []], [["g"], ["g"]], [["h"], ["unknown"]], [["h", "g"]]]) {
    assert.throws(() => updateRoomMatchSettingsForSocket({ ...request, teams }), { code: "INVALID_ROOM_SETTING" });
    assert.equal(room.settings.scoringMode, "pairwise");
  }
  updateRoomMatchSettingsForSocket({ ...request, teams: [["h"], ["g"]] });
  registry.addPlayer(room.code, { playerId: "new", displayName: "New", socketId: "new", ready: true, joinOrder: 2 });
  assert.throws(() => requestRoomStartForSocket(request), { code: "INVALID_ROOM_SETTING" });
  assert.equal(room.state, "waiting");
  updateRoomMatchSettingsForSocket({ ...request, scoringMode: "pairwise" });
  assert.equal(room.settings.teams, undefined);
  assert.equal(requestRoomStartForSocket(request).state, "countdown");
});

test("invalid create settings cannot create a partial room or inject team membership", async t => {
  const { socket } = await connectTestSocket(t);
  const settings = { rounds: 7, turnTimerSeconds: 60, scoringMode: "hybrid", visibility: "public" };
  for (const invalid of [{ rounds: 0 }, { visibility: "unknown" }, { turnTimerSeconds: 1 },
    { scoringMode: "unknown" }, { teams: [["forged"], ["other"]] }]) {
    const denied = waitForEvent(socket, "app:error");
    socket.emit("room:create", { displayName: "Host", settings: { ...settings, ...invalid } });
    await denied;
  }
  const created = waitForEvent(socket, "room:created");
  socket.emit("room:create", { displayName: "Host", settings });
  assert.deepEqual((await created)[0].room.settings, settings);
});
