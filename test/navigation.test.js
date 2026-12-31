import test from "node:test";
import assert from "node:assert/strict";
import { screenFor } from "../public/js/navigation.js";

test("only entry routes are selectable without a session", () => {
  for (const route of ["create-room", "join-room"]) assert.equal(screenFor("#" + route, false), route);
  for (const hash of ["", "#game", "#completion", "#lobby", "#unknown"]) assert.equal(screenFor(hash, false), "home");
});

test("recovery, room and match state override stale navigation", () => {
  for (const hash of ["", "#join-room", "#create-room", "#completion", "#game"]) {
    assert.equal(screenFor(hash, true), "recovering");
    for (const state of ["waiting", "countdown"]) assert.equal(screenFor(hash, true, state), "lobby");
    assert.equal(screenFor(hash, true, "in_match"), "recovering");
    for (const phase of ["choosing", "reveal"]) assert.equal(screenFor(hash, true, "in_match", phase), "game");
    for (const phase of ["finished", "aborted"]) assert.equal(screenFor(hash, true, "in_match", phase), "completion");
  }
});

test("a delayed choice confirmation cannot roll back a newer private version", async () => {
  const { isStaleSnapshot } = await import("../public/js/game.js");
  const current = { matchId: "one", round: 1, revision: 1, ownChoiceVersion: 2 };
  assert.equal(isStaleSnapshot(current, { ...current, ownChoiceVersion: 1 }), true);
  assert.equal(isStaleSnapshot(current, { ...current, ownChoiceVersion: 3 }), false);
  // Public changes such as the host's participation update can share both versions.
  assert.equal(isStaleSnapshot(current, { ...current }), false);
  const next = { ...current, round: 2, revision: 4, ownChoiceVersion: 0 };
  assert.equal(isStaleSnapshot(current, next), false);
  assert.equal(isStaleSnapshot(next, current), true);
  assert.equal(isStaleSnapshot(next, { ...current, matchId: "two", ownChoiceVersion: 0 }), false);
  assert.equal(isStaleSnapshot(null, current), false);
});
