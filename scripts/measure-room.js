/** Local-only synthetic load. Run in a fresh Node process for each room size. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { registerSocketHandlers } from "../server/socket.js";
import { RECONNECT_GRACE_MS } from "../server/room-service.js";
import { RoomRegistry } from "../server/room-model.js";
import { createLogger } from "../server/logger.js";

const count = Number(process.argv[2]);
assert.ok([2, 8, 20, 32, 40, 60].includes(count), "Pass a planned M3.5 room size");
// Stay inside the application event budget even in a tight burst.
const rounds = Number(process.argv[3] ?? 1);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 25, "Use 1 to 25 rounds per burst");
const reconnects = Number(process.argv[4] ?? 1);
assert.ok(Number.isInteger(reconnects) && reconnects >= 1 && reconnects < count, "Reconnect 1 to count - 1 guests");
const scoringMode = process.argv[5] ?? "pairwise";
assert.ok(["pairwise", "collective", "hybrid"].includes(scoringMode), "Unknown scoring mode");
const simultaneous = process.argv[6] === "deadlines";
assert.ok(!process.argv[6] || simultaneous, "Optional scenario is deadlines");
assert.ok(!simultaneous || rounds === 1, "Use one round for the simultaneous deadline scenario");
const roomRegistry = new RoomRegistry({ maxPlayers: Math.max(3, count) });
const http = createServer();
const server = new Server(http, { maxHttpBufferSize: 16_384 });
const stop = registerSocketHandlers(server, createLogger({ write() {} }), { roomRegistry });
http.listen(0, "127.0.0.1");
await once(http, "listening");
const url = `http://127.0.0.1:${http.address().port}`;
const clients = [];
let bytes = 0;
let messages = 0;
const startBarrier = Promise.withResolvers();
let roomsReady = 0;

function receive(socket, name, accept = () => true, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error(`Timeout waiting for ${name}`)), timeoutMs);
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
  socket.on("match:state", payload => { messages++; bytes += Buffer.byteLength(JSON.stringify(payload)); });
  const ready = receive(socket, "connection:ready");
  socket.connect();
  await ready;
  return socket;
}

async function exerciseRoom() {
  const players = await Promise.all(Array.from({ length: count }, connect));
  const [host, ...others] = players;
  const created = receive(host, "room:created");
  host.emit("room:create", { displayName: "Host" });
  const { room, playerId } = await created;
  const joined = await Promise.all(others.map((socket, index) => {
    const reply = receive(socket, "room:joined");
    socket.emit("room:join", { roomCode: room.code, displayName: `Guest ${index}` });
    return reply;
  }));
  const settings = receive(host, "room:settings:updated");
  const ids = [playerId, ...joined.map(p => p.playerId)];
  const teams = [ids.filter((_, i) => i % 2 === 0), ids.filter((_, i) => i % 2 === 1)];
  const requested = { rounds, turnTimerSeconds: simultaneous ? 30 : null, scoringMode };
  if (scoringMode !== "pairwise") requested.teams = teams;
  host.emit("room:settings:update", requested);
  assert.equal((await settings).room.settings.scoringMode, scoringMode);
  const ready = receive(host, "room:updated", ({ room }) => room.players.filter(p => p.ready).length === 2);
  for (const socket of players.slice(0, 2)) socket.emit("room:ready:update", { ready: true });
  await ready;
  const all = accept => Promise.all(players.map(socket => receive(socket, "match:state", accept)));
  const starting = all(({ match }) => match.phase === "choosing");
  if (simultaneous) {
    // Start both real countdowns together, even when room setup takes different amounts of time.
    if (++roomsReady === 2) startBarrier.resolve();
    await startBarrier.promise;
  }
  host.emit("room:start", {});
  const [{ match: { matchId, deadline } }] = await starting;
  const expired = simultaneous ? Promise.all(players.map(socket => receive(socket, "match:state",
    ({ match }) => match.completedRounds === 1, 45000))) : null;
  let deadlineLagMs;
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
    const results = expired ?? all(({ match }) => match.completedRounds === round);
    if (!simultaneous) host.emit("match:close", request);
    const views = await results;
    if (simultaneous) {
      deadlineLagMs = Date.now() - deadline;
      assert.ok(deadlineLagMs >= 0 && deadlineLagMs < 15000);
    }
    submitTimes.push(close - start);
    closeTimes.push(performance.now() - close);
    const [entry] = views[0].match.history;
    expected.push(entry);
    for (const { match } of views) {
      assert.equal(match.phase, round === rounds ? "finished" : "reveal");
      assert.equal(match.historyOffset, round - 1);
      assert.deepEqual(match.history, [entry]);
      assert.equal(match.players.length, count);
      assert.equal(match.settings.scoringMode, scoringMode);
      if (requested.teams) assert.deepEqual(entry.teamResults.map(t => t.payoff), [5, 0]);
      for (const player of match.players) {
        const cooperates = teams[1].includes(player.playerId);
        assert.equal(entry.choices[player.playerId], cooperates ? "cooperate" : "defect");
        const personal = cooperates ? 3 * (count / 2 - 1) : 3 * count - 1;
        const team = cooperates ? 0 : 5;
        const award = scoringMode === "pairwise" ? personal : scoringMode === "collective" ? team : (personal + team) / 2;
        assert.equal(entry.points[player.playerId], award);
        assert.equal(player.score, round * award);
        assert.equal(entry.totals[player.playerId], player.score);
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
    assert.equal(match.settings.scoringMode, scoringMode);
    assert.deepEqual(match.history, expected);
    for (const player of match.players) assert.equal(player.score, expected.at(-1).totals[player.playerId]);
  }));
  const p95 = times => times.length
    ? Math.round(times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]) : null;
  const recoverMs = Math.round(performance.now() - recovery);
  assert.ok(recoverMs < RECONNECT_GRACE_MS, "Guest recovery exceeded the reconnect grace period");
  return { submitAndEditP95Ms: p95(submitTimes), deadline: deadline ?? undefined, deadlineLagMs,
    closeP95Ms: simultaneous ? undefined : p95(closeTimes), advanceP95Ms: p95(advanceTimes), recoverMs };
}

try {
  const measurements = simultaneous
    ? { rooms: await Promise.all([exerciseRoom(), exerciseRoom()]) }
    : await exerciseRoom();
  console.log(JSON.stringify({ count, rounds, reconnects, scoringMode, ...measurements,
    matchStateMessages: messages, matchStateBytes: bytes, processPeakRssKiB: process.resourceUsage().maxRSS }));
} finally {
  clients.forEach(socket => socket.close());
  stop();
  await server.close();
}
