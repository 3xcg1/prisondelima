import assert from "node:assert/strict";
import test from "node:test";
import { bindLobbyForms } from "../public/js/lobby.js";
import { bindWaitingRoom } from "../public/js/waiting-room.js";

class Element {
  hidden = false;
  disabled = false;
  value = "";
  textContent = "";
  handlers = new Map();
  addEventListener(event, fn) {
    const callbacks = this.handlers.get(event) || [];
    callbacks.push(fn);
    this.handlers.set(event, callbacks);
  }
  dispatch(event) { for (const fn of this.handlers.get(event) || []) fn({ preventDefault() {} }); }
  setAttribute(name, value) { this[name] = value; }
  removeAttribute(name) { delete this[name]; }
  focus() {}
  append() {}
  replaceChildren() {}
}

function fixture({ savedToken = null } = {}) {
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const form = new Element();
  const input = new Element();
  input.value = "Host";
  form.dataset = { roomForm: "create" };
  form.elements = { namedItem: () => input };
  form.querySelectorAll = () => [input];
  form.querySelector = () => el("feedback");
  const waiting = el("#waiting-room");
  waiting.hidden = true;
  waiting.querySelector = el;
  const callbacks = new Map();
  const emitted = [];
  const socket = {
    connected: true, id: "socket1",
    on(event, fn) {
      callbacks.set(event, [...(callbacks.get(event) || []), fn]);
    },
    emit(event, payload) { emitted.push({ event, payload }); },
  };
  const trigger = (event, payload) => { for (const fn of callbacks.get(event) || []) fn(payload); };
  let token = savedToken;
  globalThis.sessionStorage = {
    getItem: () => token,
    setItem: (key, value) => { token = value; },
    removeItem: () => { token = null; },
  };
  globalThis.document = {
    querySelectorAll: () => [form], querySelector: () => waiting,
    createElement: () => new Element(),
  };
  const setRoomActive = bindLobbyForms(socket);
  bindWaitingRoom(socket, { onMembershipChange: setRoomActive });
  const room = {
    code: "ABC234", state: "waiting", hostPlayerId: "host",
    settings: { rounds: 5, turnTimerSeconds: null, visibility: "private" },
    players: ["host", "guest", "third"].map((id) => ({
      playerId: id, displayName: id, isHost: id === "host", connected: true, ready: true,
    })),
  };
  const identity = (event = "room:created", snapshot = room) => trigger(event, {
    room: structuredClone(snapshot), playerId: "host", reconnectToken: "private-token",
  });
  const disconnect = () => { socket.connected = false; trigger("disconnect", "transport close"); };
  const resume = () => { socket.connected = true; socket.id = "socket2"; identity("room:resumed"); };
  return { el, form, input, emitted, trigger, identity, disconnect, resume, room, token: () => token };
}

test("create/join membership resets on leave and permits another request without reload", () => {
  const f = fixture();
  f.form.dispatch("submit");
  f.identity();
  assert.equal(f.input.disabled, true);
  f.trigger("room:left", {});
  assert.equal(f.input.disabled, false);
  f.form.dispatch("submit");
  assert.equal(f.emitted.filter(({ event }) => event === "room:create").length, 2);
  f.identity("room:joined");
  f.trigger("room:left", {});
  assert.equal(f.input.disabled, false);
});

test("saved-token recovery blocks forms and failed recovery releases them", () => {
  const f = fixture({ savedToken: "saved-token" });
  assert.equal(f.input.disabled, true);
  f.resume();
  assert.equal(f.input.disabled, true);
  f.trigger("app:error", { error: { code: "INVALID_RECONNECT_TOKEN", message: "Expired" } });
  assert.equal(f.input.disabled, false);
  assert.equal(f.token(), null);
  assert.equal(f.el("#room-ready-toggle").disabled, true);
});

test("known server restart ends membership and keeps forms paused until a new connection", () => {
  const f = fixture();
  f.identity();
  f.trigger("server:restarting", { message: "Restarting" });
  assert.equal(f.token(), null);
  assert.match(f.el("#room-notice").textContent, /session has ended/);
  assert.equal(f.input.disabled, true);
  f.disconnect();
  assert.equal(f.input.disabled, true);
  assert.match(f.el("#room-notice").textContent, /session has ended/);
  f.trigger("connection:ready", { socketId: "replacement-socket" });
  assert.equal(f.input.disabled, false);
  assert.equal(f.emitted.some(({ event }) => event === "room:resume"), false);
});

for (const [name, selector, action] of [
  ["readiness", "#room-ready-toggle", "click"],
  ["settings", "#match-settings-form", "submit"],
  ["start", "#room-start", "click"],
]) {
  test(`interrupted ${name} clears pending state on recovery without replay`, () => {
    const f = fixture();
    f.identity();
    f.el(selector).dispatch(action);
    const sent = f.emitted.length;
    f.disconnect();
    assert.equal(f.el("#room-ready-toggle").disabled, true);
    f.resume();
    assert.equal(f.el("#room-ready-toggle").disabled, false);
    assert.equal(f.el("#save-match-settings").disabled, false);
    assert.equal(f.el("#room-start").disabled, false);
    assert.equal(f.emitted.filter(({ event }) => event !== "room:resume:confirm").length, sent);
    assert.deepEqual(f.emitted.at(-1), { event: "room:resume:confirm", payload: { reconnectToken: "private-token" } });
  });
}

test("interrupted leave discards credentials and membership instead of reclaiming the player", () => {
  const f = fixture();
  f.identity();
  f.el("#room-leave").dispatch("click");
  assert.equal(f.token(), null);
  f.disconnect();
  assert.equal(f.input.disabled, false);
  assert.equal(f.el("#waiting-room").hidden, true);
  f.trigger("connection:ready", { socketId: "new-socket" });
  assert.equal(f.emitted.some(({ event }) => event === "room:resume"), false);
});

test("unrelated snapshots preserve all dirty host controls while previews remain authoritative", () => {
  const f = fixture();
  f.identity();
  for (const [id, value] of [["#rounds-choice", "custom"], ["#custom-rounds", "37"],
    ["#turn-timer-choice", "60"], ["#visibility-choice", "public"]]) {
    f.el(id).value = value;
    f.el(id).dispatch("change");
  }
  const snapshot = structuredClone(f.room);
  snapshot.players[1].ready = false;
  f.trigger("room:updated", { room: snapshot });
  assert.equal(f.el("#rounds-choice").value, "custom");
  assert.equal(f.el("#custom-rounds").value, "37");
  assert.equal(f.el("#turn-timer-choice").value, "60");
  assert.equal(f.el("#visibility-choice").value, "public");
  assert.equal(f.el("#room-visibility").textContent, "Private");
  f.el("#match-settings-form").dispatch("submit");
  assert.deepEqual(f.emitted.at(-1), { event: "room:settings:update",
    payload: { rounds: 37, turnTimerSeconds: 60, visibility: "public", scoringMode: "pairwise" } });
  snapshot.settings = { rounds: 37, turnTimerSeconds: 60, visibility: "public" };
  f.trigger("room:settings:updated", { room: snapshot });
  assert.equal(f.el("#room-visibility").textContent, "Public");
  assert.equal(f.el("#save-match-settings").disabled, false);
});

test("offline actions do not enter the Socket.IO send buffer", () => {
  const f = fixture();
  f.identity();
  f.disconnect();
  const sent = f.emitted.length;
  f.el("#room-ready-toggle").dispatch("click");
  f.el("#room-start").dispatch("click");
  f.el("#room-leave").dispatch("click");
  f.el("#match-settings-form").dispatch("submit");
  assert.equal(f.emitted.length, sent);
});

test("rejected settings keep the draft and re-enable all settings controls", () => {
  const f = fixture();
  f.identity();
  f.el("#visibility-choice").value = "public";
  f.el("#visibility-choice").dispatch("change");
  f.el("#match-settings-form").dispatch("submit");
  assert.equal(f.el("#visibility-choice").disabled, true);
  f.trigger("app:error", { error: { code: "INVALID_ROOM_SETTING", message: "Retry" } });
  assert.equal(f.el("#visibility-choice").disabled, false);
  assert.equal(f.el("#visibility-choice").value, "public");
});

test("duplicate snapshots preserve countdown cancellation feedback", () => {
  const f = fixture();
  f.identity();
  f.trigger("room:countdown:cancelled", { room: structuredClone(f.room) });
  f.trigger("room:updated", { room: structuredClone(f.room) });
  assert.match(f.el("#room-notice").textContent, /countdown was cancelled/);
});

test("only one room mutation is pending, and an error unlocks the controls", () => {
  const f = fixture();
  f.identity();
  f.el("#room-ready-toggle").dispatch("click");
  f.el("#room-start").dispatch("click");
  f.el("#room-leave").dispatch("click");
  f.el("#match-settings-form").dispatch("submit");
  assert.equal(f.emitted.length, 1);
  f.trigger("app:error", { error: { code: "ROOM_NOT_WAITING", message: "Retry" } });
  assert.equal(f.el("#room-ready-toggle").disabled, false);
  assert.equal(f.el("#room-start").disabled, false);
  assert.equal(f.el("#room-leave").disabled, false);
  assert.equal(f.el("#save-match-settings").disabled, false);
});

test("recovery keeps retrying beyond three seconds and stops on success", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const f = fixture({ savedToken: "original" });
  f.trigger("connection:ready", { resumeRetryWindowMs: 75_000 });
  for (let i = 0; i < 90; i++) {
    f.trigger("app:error", { error: { code: "PLAYER_STILL_CONNECTED" } });
    t.mock.timers.tick(500);
  }
  assert.equal(f.emitted.length, 91);
  assert.ok(f.emitted.every(({ event, payload }) => event === "room:resume" && payload.reconnectToken === "original"));
  f.identity("room:resumed");
  t.mock.timers.tick(80_000);
  assert.equal(f.emitted.length, 92);
  assert.equal(f.emitted.at(-1).event, "room:resume:confirm");
  assert.equal(f.token(), "private-token");
});

test("recovery respects the server retry window and releases the lobby", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const f = fixture({ savedToken: "original" });
  f.trigger("connection:ready", { resumeRetryWindowMs: 1000 });
  for (let i = 0; i < 3; i++) {
    f.trigger("app:error", { error: { code: "PLAYER_STILL_CONNECTED" } });
    t.mock.timers.tick(500);
  }
  assert.equal(f.emitted.length, 3);
  assert.equal(f.input.disabled, false);
  assert.equal(f.token(), null);
});
