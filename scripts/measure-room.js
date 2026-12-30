/** Local-only synthetic load. Run in a fresh Node process for each room size. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { registerSocketHandlers } from "../server/socket.js";
import { RoomRegistry } from "../server/room-model.js";
import { createLogger } from "../server/logger.js";

const count = Number(process.argv[2]);
assert.ok([2, 8, 20, 32, 40, 60].includes(count), "Pass a planned M3.5 room size");
// Stay inside the application event budget even in a tight burst.
const rounds = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 25, "Use 1 to 25 rounds per burst");
const reconnects = Number(process.argv[4] ?? 1);
assert.ok(Number.isInteger(reconnects) && reconnects >= 1 && reconnects < count, "Reconnect 1 to count - 1 guests");
const roomRegistry = new RoomRegistry({ maxPlayers: Math.max(3, count) });
const http = createServer();
const server = new Server(http, { maxHttpBufferSize: 16_384 });
const stop = registerSocketHandlers(server, createLogger({ write() {} }), { roomRegistry });
http.listen(0, "127.0.0.1");
await once(http, "listening");
const url = `http://127.0.0.1:${http.address().port}`;
const clients = [];
let bytes = 0;

function receive(socket, name, accept = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error(`Timeout waiting for ${name}`)), 15000);
    const failed = ({ error }) => finish(new Error(error.code));
    const listener = data => { if (accept(data)) finish(null, data); };
    function finish(error, data) {
      clearTimeout(timeout);
      socket.off(name, listener);
      socket.off("app:error", failed);
      if (error) reject(error);
      else resolve(data);
    }
    socket.on(name, listener);
    socket.on("app:error", failed);
  });
}

async function connect() {
  const socket = io(url, { transports: ["websocket"], autoConnect: false, reconnection: false });
  clients.push(socket);
  socket.on("match:state", payload => { bytes += Buffer.byteLength(JSON.stringify(payload)); });
  const ready = receive(socket, "connection:ready");
  socket.connect();
  await ready;
  return socket;
}

try {
  const players = await Promise.all(Array.from({ length: count }, connect));
  const [host, ...others] = players;
  const created = receive(host, "room:created");
  host.emit("room:create", { displayName: "Host" });
  const { room } = await created;
  const joined = await Promise.all(others.map((socket, index) => {
    const reply = receive(socket, "room:joined");
    socket.emit("room:join", { roomCode: room.code, displayName: `Guest ${index}` });
    return reply;
  }));
  const settings = receive(host, "room:settings:updated");
  host.emit("room:settings:update", { rounds, turnTimerSeconds: null });
  await settings;
  const ready = receive(host, "room:updated", ({ room }) => room.players.filter(p => p.ready).length === 2);
  for (const socket of players.slice(0, 2)) socket.emit("room:ready:update", { ready: true });
  await ready;
  const all = accept => Promise.all(players.map(socket => receive(socket, "match:state", accept)));
  const starting = all(({ match }) => match.phase === "choosing");
  host.emit("room:start", {});
  const [{ match: { matchId } }] = await starting;
  const expected = [];
  const submitTimes = [];
  const closeTimes = [];
  const advanceTimes = [];
  for (let round = 1; round <= rounds; round++) {
    const request = { matchId, round };
    const start = performance.now();
    for (const choiceVersion of [0, 1]) {
      const replies = all(({ match }) => match.round === round && match.ownChoiceVersion === choiceVersion + 1);
      players.forEach((socket, i) => socket.emit("match:choose", {
        ...request, choiceVersion, choice: i % 2 === choiceVersion ? "cooperate" : "defect",
      }));
      const snapshots = await replies;
      assert.ok(snapshots.every(({ match }) => match.history.length === 0 && match.historyOffset === round - 1));
    }
    const close = performance.now();
    const results = all(({ match }) => match.completedRounds === round);
    host.emit("match:close", request);
    const views = await results;
    submitTimes.push(close - start);
    closeTimes.push(performance.now() - close);
    const [entry] = views[0].match.history;
    expected.push(entry);
    for (const { match } of views) {
      assert.equal(match.phase, round === rounds ? "finished" : "reveal");
      assert.equal(match.historyOffset, round - 1);
      assert.deepEqual(match.history, [entry]);
      assert.equal(match.players.length, count);
      for (const player of match.players) {
        const move = entry.choices[player.playerId];
        assert.equal(player.score, round * (move === "cooperate" ? 3 * (count / 2 - 1) : 3 * count - 1));
      }
    }
    if (round < rounds) {
      const next = all(({ match }) => match.round === round + 1 && match.phase === "choosing");
      const advance = performance.now();
      players.forEach(socket => socket.emit("match:next", request));
      await next;
      advanceTimes.push(performance.now() - advance);
    }
  }
  const disconnected = receive(host, "room:updated", ({ room }) =>
    room.players.filter(p => !p.connected).length === reconnects);
  for (const guest of others.slice(0, reconnects)) guest.close();
  await disconnected;
  const recovery = performance.now();
  await Promise.all(joined.slice(0, reconnects).map(async ({ reconnectToken }) => {
    const replacement = await connect();
    const snapshot = receive(replacement, "match:state");
    replacement.emit("room:resume", { reconnectToken });
    const { match } = await snapshot;
    assert.equal(match.matchId, matchId);
    assert.deepEqual(match.history, expected);
  }));
  const p95 = times => times.length
    ? Math.round(times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]) : null;
  console.log(JSON.stringify({ count, rounds, reconnects, submitAndEditP95Ms: p95(submitTimes),
    closeP95Ms: p95(closeTimes), advanceP95Ms: p95(advanceTimes), recoverMs: Math.round(performance.now() - recovery),
    matchStateBytes: bytes, processPeakRssKiB: process.resourceUsage().maxRSS }));
} finally {
  clients.forEach(socket => socket.close());
  stop();
  await server.close();
}
