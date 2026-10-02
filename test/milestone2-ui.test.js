import assert from "node:assert/strict";
import test from "node:test";

let statusElement = null;
globalThis.document = {
  querySelector(selector) {
    assert.equal(selector, "#connection-status");
    return statusElement;
  },
};

const { showConnectionStatus, showReconnectingStatus } = await import("../public/js/ui.js");

test("connection status rendering tolerates pages without a status element", () => {
  assert.doesNotThrow(() => showConnectionStatus("Connected", "connected"));
  assert.doesNotThrow(() => showReconnectingStatus(2));
});

test("connection status rendering updates the element when the page provides one", () => {
  statusElement = { textContent: "", className: "" };
  showConnectionStatus("Connected", "connected");
  assert.equal(statusElement.textContent, "Connected");
  assert.equal(statusElement.className, "status status--connected");

  showReconnectingStatus(2);
  assert.equal(statusElement.textContent, "Connection lost. Reconnecting to the game server… (attempt 2)");
  assert.equal(statusElement.className, "status status--reconnecting");
});
