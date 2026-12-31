import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import test, { before, after } from "node:test";
import { io } from "socket.io-client";

let server;
let address;
let output = "";

function event(socket, name, predicate = () => true, timeout = 6_000) {
  return new Promise((resolve, reject) => {
    const listener = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(name, listener);
      resolve(payload);
    };
    const timer = setTimeout(() => {
      socket.off(name, listener);
      reject(new Error(`Timed out waiting for ${name}`));
    }, timeout);
    socket.on(name, listener);
  });
}

before(async () => {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  address = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["server/server.js"], {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), MAX_ROOM_PLAYERS: "20" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server startup timed out: ${output}`)), 5_000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes('"event":"server.listening"')) { clearTimeout(timer); resolve(); }
    });
    server.stderr.on("data", (chunk) => { output += chunk; });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Server exited ${code}: ${output}`)); });
  });
});

after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, "close");
    server.kill();
    await exited;
    // Check both streams after they drain. Never print potentially sensitive output.
    assert.ok(!/"(?:reconnectToken|ownChoice|choices|choice|votes)"\s*:|"(?:defect|cooperate)"/.test(output),
      "server logs must omit credentials and private game data");
  }
});

async function connect(t) {
  const socket = io(address, { autoConnect: false, reconnection: false, transports: ["websocket"] });
  t.after(() => socket.close());
  const ready = event(socket, "connection:ready");
  socket.connect();
  await ready;
  const player = { socket, snapshots: [], latest: null };
  socket.on("match:state", ({ match }) => { player.snapshots.push(match); player.latest = match; });
  return player;
}

async function matchRoom(t, count, rounds = 1, turnTimerSeconds = null, scoringMode = "pairwise") {
  const players = [];
  for (let index = 0; index < count; index += 1) players.push(await connect(t));
  const created = event(players[0].socket, "room:created");
  players[0].socket.emit("room:create", { displayName: "Player 1" });
  const initial = await created;
  Object.assign(players[0], { playerId: initial.playerId, reconnectToken: initial.reconnectToken });
  for (let index = 1; index < count; index += 1) {
    const joined = event(players[index].socket, "room:joined");
    players[index].socket.emit("room:join", { roomCode: initial.room.code, displayName: `Player ${index + 1}` });
    const identity = await joined;
    Object.assign(players[index], { playerId: identity.playerId, reconnectToken: identity.reconnectToken });
  }
  const settings = event(players[0].socket, "room:settings:updated");
  const ids = players.map(p => p.playerId);
  const teams = scoringMode === "pairwise" ? {} : { teams: [ids.slice(0, 2), ids.slice(2)] };
  players[0].socket.emit("room:settings:update", { rounds, turnTimerSeconds, scoringMode, ...teams });
  await settings;
  // Start with exactly two ready members even in larger rooms.
  for (const player of players.slice(0, 2)) {
    const updated = event(player.socket, "room:updated", ({ room }) => room.players.find((member) => member.playerId === player.playerId)?.ready);
    player.socket.emit("room:ready:update", { ready: true });
    await updated;
  }
  const starting = players.map((player) => event(player.socket, "match:state", ({ match }) => match.phase === "choosing"));
  players[0].socket.emit("room:start", {});
  for (const { match } of await Promise.all(starting)) {
    assert.equal(match.players.length, count);
    assert.equal(match.settings.scoringMode, scoringMode);
  }
  return { players, code: initial.room.code };
}

function choose(player, choice, round = player.latest.round) {
  player.socket.emit("match:choose", { matchId: player.latest.matchId, round, choice });
}

async function closeWhenReady(host) {
  const ready = (match) => match.phase === "choosing" && match.players.every((p) => p.submitted);
  if (!ready(host.latest)) await event(host.socket, "match:state", ({ match }) => ready(match));
  const { matchId, round } = host.latest;
  host.socket.emit("match:close", { matchId, round });
}

async function rejected(player, name, payload) {
  const failure = event(player.socket, "app:error");
  player.socket.emit(name, payload);
  const { error } = await failure;
  assert.equal(typeof error.code, "string");
  assert.equal(typeof error.message, "string");
  assert.equal("stack" in error, false);
  return error;
}

test("only the host can close a fully submitted round and reveal the latest private edits once", async (t) => {
  const { players: [host, guest] } = await matchRoom(t, 2);
  const request = { matchId: host.latest.matchId, round: 1 };
  assert.equal((await rejected(host, "room:settings:update", {
    rounds: 20, turnTimerSeconds: 60, scoringMode: "pairwise",
  })).code, "ROOM_NOT_EDITABLE");
  assert.equal((await rejected(host, "match:close", request)).code, "VOTES_INCOMPLETE");
  await rejected(host, "match:close", { ...request, score: 1 });
  await rejected(host, "match:choose", { ...request, choice: "defect", choiceVersion: -1 });
  const initial = guest.latest;
  const ready = event(host.socket, "match:state", ({ match }) => match.players.every(p => p.submitted));
  choose(host, "cooperate");
  choose(guest, "cooperate");
  assert.equal((await ready).match.phase, "choosing");
  assert.equal((await rejected(guest, "match:close", request)).code, "FORBIDDEN");
  const publicSnapshotCount = host.snapshots.length;
  const edited = event(guest.socket, "match:state", ({ match }) => match.ownChoiceVersion === 2);
  guest.socket.emit("match:choose", { ...request, choice: "defect", choiceVersion: 1 });
  const { match: privateEdit } = await edited;
  assert.equal(privateEdit.ownChoice, "defect");
  assert.equal(privateEdit.revision, initial.revision);
  assert.deepEqual(privateEdit.players.filter(p => "submitted" in p).map(p => p.playerId), [guest.playerId]);
  assert.equal((await rejected(guest, "match:choose", { ...request, choice: "cooperate" })).code, "STALE_CHOICE");
  assert.ok(host.snapshots.every(m => !JSON.stringify(m).includes('"defect"') && m.history.length === 0));
  const final = [host, guest].map(p => event(p.socket, "match:state", ({ match }) => match.phase === "finished"));
  await closeWhenReady(host);
  const [a, b] = await Promise.all(final);
  assert.equal(host.snapshots.length, publicSnapshotCount + 1, "private edits do not publish to the host");
  assert.deepEqual(a.match.history, b.match.history);
  assert.deepEqual(a.match.history[0].points, { [host.playerId]: 0, [guest.playerId]: 5 });
  assert.equal((await rejected(host, "match:close", request)).code, "INVALID_MATCH_PHASE");
  assert.equal(host.snapshots.filter(m => m.phase === "finished").length, 1);
});

test("three active players resolve every pair, share final results, and can return to the lobby", async (t) => {
  const { players } = await matchRoom(t, 3);
  const final = players.map((player) => event(player.socket, "match:state", ({ match }) => match.phase === "finished"));
  choose(players[0], "cooperate");
  choose(players[1], "cooperate");
  choose(players[2], "defect");
  await closeWhenReady(players[0]);
  const snapshots = (await Promise.all(final)).map(({ match }) => match);
  const expected = { [players[0].playerId]: 3, [players[1].playerId]: 3, [players[2].playerId]: 10 };
  for (const match of snapshots) {
    assert.equal(match.history.length, 1);
    assert.deepEqual(match.history[0].points, expected);
    assert.deepEqual(Object.fromEntries(match.players.map((player) => [player.playerId, player.score])), expected);
    assert.deepEqual(match.history, snapshots[0].history);
    assert.equal(match.revision, snapshots[0].revision);
  }
  await rejected(players[1], "match:return", { matchId: snapshots[0].matchId });
  const waiting = players.map((player) => event(player.socket, "room:updated", ({ room }) => room.state === "waiting"));
  players[0].socket.emit("match:return", { matchId: snapshots[0].matchId });
  for (const { room } of await Promise.all(waiting)) {
    assert.equal(room.players.length, 3);
    assert.ok(room.players.every((player) => !player.ready));
  }
});

test("twenty active players keep choices hidden through submission nineteen and resolve exactly once", async (t) => {
  const { players } = await matchRoom(t, 20);
  const beforeFinal = event(players[0].socket, "match:state", ({ match }) => match.players.filter((player) => player.submitted).length === 19);
  for (const player of players.slice(0, 19)) choose(player, "cooperate");
  const { match: hostView } = await beforeFinal;
  assert.equal(hostView.players.filter(p => p.submitted).length, 19);
  const hidden = players[19].latest;
  assert.equal(players[19].snapshots.length, 1, "an idle guest receives no participation updates");
  assert.equal(hidden.players.filter(p => Object.hasOwn(p, "submitted")).length, 1);
  assert.equal(hidden.phase, "choosing");
  assert.equal(hidden.history.length, 0);
  assert.equal(hidden.ownChoice, null);
  assert.ok(hidden.players.every((player) => !Object.hasOwn(player, "choice")));
  assert.equal(JSON.stringify(hidden).includes('"cooperate"'), false);
  const final = players.map((player) => event(player.socket, "match:state", ({ match }) => match.phase === "finished"));
  choose(players[19], "defect");
  await closeWhenReady(players[0]);
  const results = (await Promise.all(final)).map(({ match }) => match);
  for (const match of results) {
    assert.equal(match.players.length, 20);
    assert.equal(match.history.length, 1);
    assert.equal(Object.keys(match.history[0].choices).length, 20);
    assert.deepEqual(match.history, results[0].history);
    for (const player of match.players) assert.equal(player.score, player.playerId === players[19].playerId ? 95 : 54);
  }
  await rejected(players[19], "match:choose", { matchId: results[0].matchId, round: 1, choice: "defect" });
  assert.equal(players[19].latest.history.length, 1);
});

test("gameplay rejects forged, extra, stale, duplicate, wrong-room and unauthorized requests", async (t) => {
  const { players } = await matchRoom(t, 3, 2);
  const [host, guest, third] = players;
  const payload = { matchId: host.latest.matchId, round: 1, choice: "cooperate" };
  for (const invalid of [
    { ...payload, playerId: guest.playerId },
    { ...payload, score: 999 },
    { ...payload, choice: "invalid" },
    { ...payload, matchId: "unrelated-match" },
    { ...payload, round: 2 },
  ]) await rejected(host, "match:choose", invalid);
  const outsider = await connect(t);
  const outsideRoom = event(outsider.socket, "room:created");
  outsider.socket.emit("room:create", { displayName: "Different room" });
  await outsideRoom;
  await rejected(outsider, "match:choose", payload);
  await rejected(guest, "match:next", { matchId: payload.matchId, round: 1 });
  const locked = event(host.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(host, "cooperate");
  await locked;
  await rejected(host, "match:choose", { ...payload, choice: "defect" });
  const reveal = event(host.socket, "match:state", ({ match }) => match.phase === "reveal");
  choose(guest, "cooperate");
  choose(third, "defect");
  await closeWhenReady(host);
  const { match: firstReveal } = await reveal;
  assert.equal(firstReveal.historyOffset, 0);
  assert.equal(firstReveal.completedRounds, 1);
  const advance = players.map((player) => event(player.socket, "match:state", ({ match }) => match.round === 2 && match.phase === "choosing"));
  const waitingForThird = event(host.socket, "match:state", ({ match }) => match.players.filter((player) => player.acknowledged).length === 2);
  host.socket.emit("match:next", { matchId: payload.matchId, round: 1 });
  guest.socket.emit("match:next", { matchId: payload.matchId, round: 1 });
  const { match: waiting } = await waitingForThird;
  assert.equal(waiting.phase, "reveal");
  assert.equal(waiting.round, 1);
  assert.equal((await rejected(host, "match:next", { matchId: payload.matchId, round: 1 })).code, "ROUND_ACKNOWLEDGED");
  third.socket.emit("match:next", { matchId: payload.matchId, round: 1 });
  await Promise.all(advance);
  assert.equal((await rejected(host, "match:next", { matchId: payload.matchId, round: 1 })).code, "STALE_ROUND");
  await rejected(host, "match:choose", payload);
  const finished = event(host.socket, "match:state", ({ match }) => match.phase === "finished");
  for (const player of players) choose(player, "defect", 2);
  await closeWhenReady(host);
  const { match } = await finished;
  assert.equal(match.historyOffset, 1);
  assert.equal(match.completedRounds, 2);
  assert.equal(match.history.length, 1);
  assert.equal(match.history[0].round, 2);
  assert.deepEqual(match.history[0].points, Object.fromEntries(players.map((player) => [player.playerId, 2])));
  const reconstructed = [...firstReveal.history, ...match.history];
  assert.deepEqual(reconstructed.map((round) => round.round), [1, 2]);
  for (const player of match.players) assert.equal(player.score, reconstructed[1].totals[player.playerId]);
});

test("a disconnected player resumes the same deadline and editable choice with private redacted state", async (t) => {
  const { players } = await matchRoom(t, 3, 1, 30);
  const [host, guest, third] = players;
  const locked = event(guest.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(guest, "cooperate");
  const { match: original } = await locked;
  const offline = event(host.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  guest.socket.close();
  await offline;
  const restored = await connect(t);
  const resumed = event(restored.socket, "room:resumed");
  const recovered = event(restored.socket, "match:state", ({ match }) => match.phase === "choosing");
  restored.socket.emit("room:resume", { reconnectToken: guest.reconnectToken });
  const identity = await resumed;
  const { match } = await recovered;
  assert.equal(identity.playerId, guest.playerId);
  assert.deepEqual(match.players.filter(p => Object.hasOwn(p, "submitted")).map(p => p.playerId), [guest.playerId]);
  assert.notEqual(identity.reconnectToken, guest.reconnectToken);
  assert.equal(match.matchId, original.matchId);
  assert.deepEqual(match.settings, original.settings);
  assert.equal(match.round, 1);
  assert.equal(match.deadline, original.deadline);
  assert.equal(match.ownChoice, "cooperate");
  assert.equal(match.history.length, 0);
  assert.ok(match.players.every((player) => !Object.hasOwn(player, "choice")));
  await rejected(restored, "match:choose", { matchId: match.matchId, round: 1, choice: "defect" });
  const edit = event(restored.socket, "match:state", ({ match }) => match.ownChoiceVersion === 2);
  restored.socket.emit("match:choose", { matchId: match.matchId, round: 1, choice: "defect", choiceVersion: match.ownChoiceVersion });
  assert.equal((await edit).match.deadline, original.deadline);
  const stale = await connect(t);
  await rejected(stale, "room:resume", { reconnectToken: guest.reconnectToken });
  const finished = event(host.socket, "match:state", ({ match: state }) => state.phase === "finished");
  choose(host, "cooperate");
  choose(third, "defect");
  await closeWhenReady(host);
  const { match: result } = await finished;
  assert.equal(result.history[0].choices[guest.playerId], "defect");
});

test("explicit departure aborts the fixed-roster match and remaining players can reset safely", async (t) => {
  const { players } = await matchRoom(t, 3);
  const [host, guest] = players;
  const aborted = event(host.socket, "match:state", ({ match }) => match.phase === "aborted");
  const left = event(guest.socket, "room:left");
  guest.socket.emit("room:leave", {});
  await left;
  const { match } = await aborted;
  assert.equal(match.players.length, 3);
  assert.equal(match.history.length, 0);
  assert.equal(typeof match.reason, "string");
  const waiting = event(host.socket, "room:updated", ({ room }) => room.state === "waiting");
  host.socket.emit("match:return", { matchId: match.matchId });
  assert.equal((await waiting).room.players.length, 2);
});

test("a lost resume reply can retry its previous token until the replacement is confirmed", async (t) => {
  const { players } = await matchRoom(t, 3);
  const [host, guest] = players;
  const locked = event(guest.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(guest, "cooperate");
  const original = (await locked).match;
  let offline = event(host.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  guest.socket.close();
  await offline;
  const interrupted = await connect(t);
  const firstReply = event(interrupted.socket, "room:resumed");
  interrupted.socket.emit("room:resume", { reconnectToken: guest.reconnectToken });
  await firstReply;
  const retried = await connect(t);
  const overlap = await rejected(retried, "room:resume", { reconnectToken: guest.reconnectToken });
  assert.equal(overlap.code, "PLAYER_STILL_CONNECTED");
  // Simulate a client which never saved or confirmed the rotated credential.
  offline = event(host.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  interrupted.socket.close();
  await offline;
  const identity = event(retried.socket, "room:resumed");
  const recovered = event(retried.socket, "match:state", ({ match }) => match.phase === "choosing");
  retried.socket.emit("room:resume", { reconnectToken: guest.reconnectToken });
  const replacement = await identity;
  const { match } = await recovered;
  assert.equal(replacement.playerId, guest.playerId);
  assert.equal(match.matchId, original.matchId);
  assert.deepEqual(match.settings, original.settings);
  assert.equal(match.ownChoice, "cooperate");
  retried.socket.emit("room:resume:confirm", { reconnectToken: replacement.reconnectToken });
  const barrier = event(retried.socket, "connection:acknowledged");
  retried.socket.emit("connection:ack", { socketId: retried.socket.id });
  await barrier;
  offline = event(host.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  retried.socket.close();
  await offline;
  const stale = await connect(t);
  const error = await rejected(stale, "room:resume", { reconnectToken: guest.reconnectToken });
  assert.equal(error.code, "INVALID_RECONNECT_TOKEN");
});

test("partial recovery permits play and a missing participant's real 30-second expiry aborts everyone", async (t) => {
  const { players } = await matchRoom(t, 3);
  const [host, guest, third] = players;
  let offline = event(host.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  guest.socket.close();
  await offline;
  offline = event(host.socket, "room:updated", ({ room }) => room.players.filter((player) => !player.connected).length === 2);
  third.socket.close();
  await offline;
  const restored = await connect(t);
  const resumed = event(restored.socket, "room:resumed");
  const active = event(restored.socket, "match:state", ({ match }) => match.phase === "choosing");
  restored.socket.emit("room:resume", { reconnectToken: guest.reconnectToken });
  assert.equal((await resumed).playerId, guest.playerId);
  assert.equal((await active).match.players.length, 3);
  const saved = event(host.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(host, "cooperate");
  await saved;
  const aborted = event(host.socket, "match:state", ({ match }) => match.phase === "aborted", 35_000);
  const { match } = await aborted;
  assert.equal(match.players.length, 3);
  assert.equal(match.history.length, 0);
  assert.equal(typeof match.reason, "string");
  const late = await connect(t);
  await rejected(late, "room:resume", { reconnectToken: third.reconnectToken });
});

test("unlimited match ends only through the host after a completed shared reveal", async (t) => {
  const { players } = await matchRoom(t, 3, null);
  const [host, guest] = players;
  assert.equal((await rejected(host, "match:end", { matchId: host.latest.matchId, round: 1 })).code, "INVALID_MATCH_PHASE");
  const revealed = event(host.socket, "match:state", ({ match }) => match.phase === "reveal");
  for (const player of players) choose(player, "cooperate");
  await closeWhenReady(host);
  const { match } = await revealed;
  const end = { matchId: match.matchId, round: 1 };
  assert.equal((await rejected(guest, "match:end", end)).code, "FORBIDDEN");
  await rejected(host, "match:end", { matchId: match.matchId });
  assert.equal((await rejected(host, "match:end", { ...end, round: 2 })).code, "STALE_ROUND");
  const finished = event(host.socket, "match:state", ({ match: state }) => state.phase === "finished");
  host.socket.emit("match:end", end);
  const result = (await finished).match;
  assert.equal(result.historyOffset, 1);
  assert.equal(result.completedRounds, 1);
  assert.deepEqual(result.history, []);
  assert.equal(match.history.length, 1);
  assert.deepEqual(match.history[0].points, Object.fromEntries(players.map((player) => [player.playerId, 6])));
  assert.ok(result.players.every((player) => player.score === 6 && player.rank === 1));
});

test("the real server deadline records abstentions once and publishes identical results", async (t) => {
  const { players } = await matchRoom(t, 3, 1, 30);
  const [host, guest, third] = players;
  const final = players.map((player) => event(player.socket, "match:state", ({ match }) => match.phase === "finished", 35_000));
  const locked = event(host.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(host, "cooperate");
  const { match: choosing } = await locked;
  assert.equal(choosing.phase, "choosing");
  assert.equal(choosing.history.length, 0);
  assert.equal(typeof choosing.deadline, "number");
  const snapshots = (await Promise.all(final)).map(({ match }) => match);
  for (const match of snapshots) {
    assert.equal(match.history.length, 1);
    assert.deepEqual(new Set(match.history[0].timedOutPlayerIds), new Set([guest.playerId, third.playerId]));
    assert.deepEqual(match.history[0].choices, { [host.playerId]: "cooperate" });
    assert.deepEqual(match.history[0].votes, { cooperate: 1, defect: 0, abstain: 2 });
    assert.equal(match.history[0].outcome, "cooperate");
    assert.deepEqual(match.history[0].points, { [host.playerId]: null, [guest.playerId]: null, [third.playerId]: null });
    assert.ok(match.players.every(p => p.score === 0 && p.defectionRate === 0));
    assert.deepEqual(match.history, snapshots[0].history);
  }
  await rejected(guest, "match:choose", { matchId: snapshots[0].matchId, round: 1, choice: "cooperate" });
  for (const player of players) assert.equal(player.snapshots.filter((match) => match.phase === "finished").length, 1);
});

test("a host disconnect does not suspend the round or grant guests closure", async (t) => {
  const { players: [host, guest] } = await matchRoom(t, 2, 1, 30);
  const { matchId, round, deadline } = host.latest;
  const saved = event(host.socket, "match:state", ({ match }) => match.ownChoice === "defect");
  choose(host, "defect");
  await saved;
  await new Promise(resolve => setTimeout(resolve, 2000)); // Keep grace expiry after the turn deadline.
  const offline = event(guest.socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
  host.socket.close();
  await offline;
  const ready = event(guest.socket, "match:state", ({ match }) => match.ownChoice === "cooperate");
  choose(guest, "cooperate");
  assert.equal((await ready).match.deadline, deadline);
  assert.equal((await rejected(guest, "match:close", { matchId, round })).code, "FORBIDDEN");
  const final = await event(guest.socket, "match:state", ({ match }) => match.phase === "finished", 35000);
  const restored = await connect(t);
  const snapshot = event(restored.socket, "match:state");
  restored.socket.emit("room:resume", { reconnectToken: host.reconnectToken });
  assert.deepEqual((await snapshot).match.history, final.match.history);
});

for (const [mode, expected] of [["collective", [5, 5, 0]], ["hybrid", [4, 7.5, 1.5]]]) {
  test(mode + " awards agree across clients and recovered history", async t => {
    const { players } = await matchRoom(t, 3, 1, null, mode);
    const results = players.map(p => event(p.socket, "match:state", ({ match }) => match.phase === "finished"));
    players.forEach((p, i) => choose(p, i === 1 ? "defect" : "cooperate"));
    await closeWhenReady(players[0]);
    const views = await Promise.all(results);
    for (const { match } of views) {
      assert.deepEqual(match.players.map(p => p.score), expected);
      assert.deepEqual(match.history, views[0].match.history);
      assert.deepEqual(match.history[0].teamResults.map(r => r.payoff), [5, 0]);
    }
    const disconnected = event(players[0].socket, "room:updated", ({ room }) => room.players.some(p => !p.connected));
    players[2].socket.close();
    await disconnected;
    const fresh = await connect(t);
    const restored = event(fresh.socket, "match:state");
    fresh.socket.emit("room:resume", { reconnectToken: players[2].reconnectToken });
    const { match } = await restored;
    assert.deepEqual(match.settings, views[0].match.settings);
    assert.deepEqual(match.history, views[0].match.history);
  });
}
