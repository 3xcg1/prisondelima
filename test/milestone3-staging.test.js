import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import test, { before, after } from "node:test";
import { io } from "socket.io-client";
import { createConfig } from "../server/config.js";

const allowedOrigin = "https://pd-staging.onrender.com";
let port;
let child;

async function start() {
  const processHandle = spawn(process.execPath, ["server/server.js"], {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, NODE_ENV: "production", PORT: String(port), CLIENT_ORIGIN: "",
      RENDER: "true", RENDER_EXTERNAL_URL: allowedOrigin },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`Staging startup timed out: ${output}`)), 5_000);
    processHandle.once("error", (error) => { clearTimeout(timer); reject(error); });
    processHandle.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes('"event":"server.listening"')) { clearTimeout(timer); resolve(); }
    });
    processHandle.stderr.on("data", (chunk) => { output += chunk; });
    processHandle.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Staging exited ${code}: ${output}`)); });
  });
  return processHandle;
}

async function stop() {
  if (child && child.exitCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  }
}

before(async () => {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  child = await start();
});
after(stop);

test("production configuration requires an explicit browser origin", () => {
  assert.throws(() => createConfig({ NODE_ENV: "production" }), /CLIENT_ORIGIN/);
  assert.equal(createConfig({ NODE_ENV: "production", CLIENT_ORIGIN: allowedOrigin }).clientOrigin, allowedOrigin);
});

test("Render production uses only its assigned HTTPS origin unless explicitly overridden", () => {
  const env = { NODE_ENV: "production", RENDER: "true", RENDER_EXTERNAL_URL: allowedOrigin };
  assert.equal(createConfig(env).clientOrigin, allowedOrigin);
  const custom = "https://play.example.test";
  assert.equal(createConfig({ ...env, CLIENT_ORIGIN: custom }).clientOrigin, custom);
  assert.throws(() => createConfig({ ...env, CLIENT_ORIGIN: "http://localhost" }), /CLIENT_ORIGIN/);
  assert.throws(() => createConfig({ ...env, RENDER: "false" }), /CLIENT_ORIGIN/);
  assert.equal(createConfig({ ...env, NODE_ENV: "development" }).clientOrigin, null);
  for (const value of [undefined, "http://pd.onrender.com", allowedOrigin + ".invalid", allowedOrigin + "/path", custom]) {
    assert.throws(() => createConfig({ ...env, RENDER_EXTERNAL_URL: value }), /RENDER_EXTERNAL_URL/);
  }
});

function socketEvent(socket, event, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, listener); reject(new Error(`Timed out waiting for ${event}`)); }, timeout);
    const listener = (payload) => { clearTimeout(timer); resolve(payload); };
    socket.once(event, listener);
  });
}

async function connect(t, transport, origin) {
  const socket = io(`http://127.0.0.1:${port}`, {
    transports: [transport], reconnection: false, autoConnect: false,
    extraHeaders: { Origin: origin },
  });
  t.after(() => socket.close());
  return socket;
}

test("staging health endpoint exposes only readiness and serves the existing application", async () => {
  const health = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.match(health.headers.get("x-robots-tag"), /noindex/);
  const policy = health.headers.get("content-security-policy");
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /connect-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.deepEqual(await health.json(), { status: "ok" });
  assert.equal((await fetch(`http://127.0.0.1:${port}/lobby.html`)).status, 200);
});

for (const transport of ["websocket", "polling"]) {
  test(`production ${transport} permits the staging origin and rejects a foreign browser origin`, async (t) => {
    const allowed = await connect(t, transport, allowedOrigin);
    const ready = socketEvent(allowed, "connection:ready");
    allowed.connect();
    assert.equal(typeof (await ready).socketId, "string");
    const denied = await connect(t, transport, "https://foreign.example.test");
    const rejected = socketEvent(denied, "connect_error");
    denied.connect();
    await rejected;
    assert.equal(denied.connected, false);
  });
}

test("a socket exceeding the application event budget receives a safe rate-limit error", async (t) => {
  const socket = await connect(t, "websocket", allowedOrigin);
  const ready = socketEvent(socket, "connection:ready");
  socket.connect();
  const { socketId } = await ready;
  const limited = socketEvent(socket, "app:error");
  for (let index = 0; index < 121; index += 1) socket.emit("connection:ack", { socketId });
  const { error } = await limited;
  assert.equal(error.code, "RATE_LIMITED");
  assert.deepEqual(Object.keys(error).sort(), ["code", "message"]);
  assert.equal(socket.connected, true);
});

test("a WebSocket message above the 16-KiB limit closes the connection before room creation", async (t) => {
  const socket = await connect(t, "websocket", allowedOrigin);
  const ready = socketEvent(socket, "connection:ready");
  socket.connect();
  await ready;
  let created = false;
  socket.on("room:created", () => { created = true; });
  const closed = socketEvent(socket, "disconnect");
  socket.emit("room:create", { displayName: "x".repeat(17_000) });
  await closed;
  assert.equal(socket.connected, false);
  assert.equal(created, false);
});

test("server replacement ends the active match, rejects old recovery and permits a new room", async (t) => {
  const original = await connect(t, "websocket", allowedOrigin);
  let ready = socketEvent(original, "connection:ready");
  original.connect();
  await ready;
  const created = socketEvent(original, "room:created");
  original.emit("room:create", { displayName: "Before restart" });
  const identity = await created;
  const participants = [original];
  for (let index = 1; index < 3; index += 1) {
    const guest = await connect(t, "websocket", allowedOrigin);
    const connected = socketEvent(guest, "connection:ready");
    guest.connect();
    await connected;
    const joined = socketEvent(guest, "room:joined");
    guest.emit("room:join", { roomCode: identity.room.code, displayName: `Restart guest ${index}` });
    await joined;
    participants.push(guest);
  }
  for (const participant of participants) {
    const updated = socketEvent(participant, "room:updated");
    participant.emit("room:ready:update", { ready: true });
    await updated;
  }
  const started = socketEvent(original, "match:state");
  original.emit("room:start", {});
  const { match: activeMatch } = await started;
  assert.equal(activeMatch.players.length, 3);
  assert.equal(activeMatch.phase, "choosing");
  const locked = socketEvent(original, "match:state");
  original.emit("match:choose", { matchId: activeMatch.matchId, round: 1, choice: "cooperate" });
  assert.equal((await locked).match.ownChoice, "cooperate");
  original.close();
  await stop();
  child = await start();
  const replacement = await connect(t, "websocket", allowedOrigin);
  ready = socketEvent(replacement, "connection:ready");
  replacement.connect();
  await ready;
  const unavailable = socketEvent(replacement, "app:error");
  replacement.emit("room:resume", { reconnectToken: identity.reconnectToken });
  const { error } = await unavailable;
  assert.equal(error.code, "INVALID_RECONNECT_TOKEN");
  const fresh = socketEvent(replacement, "room:created");
  replacement.emit("room:create", { displayName: "After restart" });
  const newIdentity = await fresh;
  assert.notEqual(newIdentity.playerId, identity.playerId);
  assert.notEqual(newIdentity.reconnectToken, identity.reconnectToken);
  assert.equal(newIdentity.room.players.length, 1);
});
