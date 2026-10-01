import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";
import { createConfig } from "../server/config.js";
import { RoomRegistry, createRoomRecord } from "../server/room-model.js";
import { createRoomForSocket, generateUniqueRoomCode, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "../server/room-service.js";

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

function waitForEvent(socket, eventName) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, 3_000);
    const onEvent = (...args) => {
      clearTimeout(timeout);
      resolve(args);
    };
    socket.once(eventName, onEvent);
  });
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
  assert.match(await homeResponse.text(), /Prisoner's Dilemma/);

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
  const [{ room }] = await created;
  assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(room.state, "waiting");
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].displayName, "Alice");
  assert.equal(room.players[0].isHost, true);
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

test("rejects invalid configuration", () => {
  assert.throws(
    () => createConfig({ PORT: "not-a-port" }),
    { code: "INVALID_CONFIGURATION" },
  );
});
