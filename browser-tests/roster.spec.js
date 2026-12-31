import { test, expect } from "@playwright/test";

// One browser, twenty independent transports. This measures a full room, not twenty devices.
test("20 WebSocket players share two reveals, return to waiting and close the room", async ({ page }) => {
  await page.goto("/healthz");
  const result = await page.evaluate(async () => {
    const { io } = await import("/socket.io/socket.io.esm.min.js");
    const sockets = Array.from({ length: 20 }, () => io({
      autoConnect: false, forceNew: true, reconnection: false, transports: ["websocket"],
    }));
    const [host, ...guests] = sockets;
    function receive(socket, event, accept = () => true) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(null, "timeout"), 15_000);
        const failed = ({ error }) => finish(null, error.code);
        const disconnected = () => finish(null, "transport unavailable");
        const listener = (data) => { if (accept(data)) finish(data); };
        function finish(data, failure) {
          clearTimeout(timer);
          socket.off(event, listener);
          socket.off("app:error", failed);
          socket.off("disconnect", disconnected);
          socket.off("connect_error", disconnected);
          if (failure) reject(new Error(event + " failed: " + failure));
          else resolve(data);
        }
        socket.on(event, listener);
        socket.on("app:error", failed);
        socket.on("disconnect", disconnected);
        socket.on("connect_error", disconnected);
      });
    }
    const all = (event, accept) => Promise.all(sockets.map((socket) => receive(socket, event, accept)));
    const phase = (name, round) => all("match:state", ({ match }) => match.phase === name && match.round === round);
    try {
      const start = performance.now();
      const ready = all("connection:ready");
      sockets.forEach((socket) => socket.connect());
      await ready;
      const connectMs = Math.round(performance.now() - start);
      const created = receive(host, "room:created");
      host.emit("room:create", { displayName: "Host" });
      const { room, playerId } = await created;
      const ids = [playerId, ...await Promise.all(guests.map(async (socket, i) => {
        const joined = receive(socket, "room:joined");
        socket.emit("room:join", { roomCode: room.code, displayName: "Guest " + (i + 1) });
        return (await joined).playerId;
      }))];
      const settings = receive(host, "room:settings:updated");
      host.emit("room:settings:update", { rounds: 2, turnTimerSeconds: null });
      await settings;
      const roster = receive(host, "room:updated", ({ room }) => room.players.filter(p => p.ready).length === 3);
      sockets.slice(0, 3).forEach(socket => socket.emit("room:ready:update", { ready: true }));
      await roster;
      const started = phase("choosing", 1);
      host.emit("room:start", {});
      const [{ match: { matchId } }] = await started;
      const reveals = [];
      for (const round of [1, 2]) {
        const choices = ids.map((_, i) => (i + round) % 2 ? "cooperate" : "defect");
        const locked = Promise.all(sockets.slice(0, 19).map((socket, i) =>
          receive(socket, "match:state", ({ match }) => match.round === round &&
            (i === 0 ? match.players.filter(p => p.submitted).length === 19 : match.ownChoiceVersion === 1))));
        const choose = (i) => sockets[i].emit("match:choose", { matchId, round, choice: choices[i] });
        for (let i = 0; i < 19; i++) choose(i);
        const privateViews = (await locked).every(({ match }, i) =>
          match.phase === "choosing" && match.history.length === 0 && match.historyOffset === round - 1 &&
          match.ownChoice === choices[i] &&
          (i === 0 || match.players.every(p => ("submitted" in p) === (p.playerId === ids[i]))) && !("choices" in match) &&
          match.players.every(p => !("choice" in p) && !("ownChoice" in p)));
        const revealed = phase(round === 1 ? "reveal" : "finished", round);
        const full = receive(host, "match:state", ({ match }) => match.round === round &&
          match.phase === "choosing" && match.players.every(p => p.submitted));
        choose(19);
        await full;
        host.emit("match:close", { matchId, round });
        const views = await revealed;
        const first = views[0].match;
        const consistent = views.every(({ match }) => match.matchId === matchId &&
          match.revision === first.revision && match.history.length === 1 &&
          JSON.stringify(match.history) === JSON.stringify(first.history) &&
          match.players.length === 20 && ids.every((id, i) => {
            // Ten of each move. Cooperators gain 9*3, defectors 10*5 + 9*1.
            const points = choices[i] === "cooperate" ? 27 : 59;
            const entry = match.history[0];
            return entry.choices[id] === choices[i] && entry.points[id] === points &&
              match.players.find(p => p.playerId === id)?.score === (round === 1 ? points : 86);
          }));
        reveals.push({ privateViews, consistent });
        if (round === 1) {
          const next = phase("choosing", 2);
          sockets.forEach(socket => socket.emit("match:next", { matchId, round }));
          await next;
        }
      }
      const waiting = all("room:updated", ({ room }) => room.state === "waiting");
      host.emit("match:return", { matchId });
      const reset = (await waiting).every(({ room }) => room.players.length === 20 && room.players.every(p => !p.ready));
      const left = all("room:left");
      sockets.forEach(socket => socket.emit("room:leave", {}));
      const closures = (await left).filter(reply => reply.closed).length;
      return { connectMs, reveals, reset, closures };
    } finally {
      sockets.forEach(socket => socket.close());
    }
  });
  console.log("20 automated WebSocket connections ready in", result.connectMs, "ms");
  expect(result.reveals).toEqual(Array(2).fill({ privateViews: true, consistent: true }));
  expect(result.reset).toBe(true);
  expect(result.closures).toBe(1);
});
