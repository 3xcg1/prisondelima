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
