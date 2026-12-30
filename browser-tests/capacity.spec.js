import { test, expect } from "@playwright/test";
import {
  acknowledgeRound, closeRound, createMatch, serializeMatch, submitChoice,
} from "../server/gameEngine.js";

// Exercise a real browser with an engine-generated recovery snapshot, without
// changing the running server's room limit or claiming 60 separate devices.
test("mobile standings and history render a recovered 60-player 1000-round match", async ({ page }) => {
  const players = Array.from({ length: 60 }, (_, index) => ({
    playerId: "p" + index, displayName: "Player " + (index + 1),
  }));
  const match = createMatch({
    matchId: "capacity", players, settings: { rounds: 1000, turnTimerSeconds: null },
  });
  for (let round = 1; round <= 1000; round++) {
    for (const { playerId } of players) {
      const choice = round === 1 && playerId === "p0" ? "defect" : "cooperate";
      submitChoice(match, playerId, { round, choice });
    }
    closeRound(match, { round });
    if (round < 1000) {
      for (const { playerId } of players) acknowledgeRound(match, playerId, { round });
    }
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/js/main.js", route => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/lobby.html");
  const snapshot = serializeMatch(match, "p0");
  const renderMs = await page.evaluate(async state => {
    const { bindGame } = await import("/js/game.js");
    const listeners = new Map();
    const updateRoom = bindGame({ connected: true, on: (event, cb) => listeners.set(event, cb) });
    updateRoom({ room: { state: "in_match", hostPlayerId: "p0" }, playerId: "p0" });
    const start = performance.now();
    listeners.get("match:state")({ match: state });
    document.querySelector("#game-panel").getBoundingClientRect();
    return performance.now() - start;
  }, snapshot);
  console.log("Recovery JSON bytes", Buffer.byteLength(JSON.stringify(snapshot)), "render + layout ms", renderMs);
  await expect(page.locator("#game-standings tbody tr")).toHaveCount(60);
  await expect(page.locator("#game-history-round option")).toHaveCount(1000);
  await expect(page.locator("#game-history-round")).toHaveValue("1000");
  await expect(page.locator("#game-history tbody tr")).toHaveCount(60);
  await expect(page.locator("#game-pairs tr")).toHaveCount(59);
  const first = page.locator("#game-history tbody tr").first().locator("td");
  await expect(first.nth(3)).toHaveText(String(295 + 999 * 177));
  await page.locator("#game-history-round").selectOption("1");
  await expect(first.nth(1)).toHaveText("Defect");
  await expect(first.nth(2)).toHaveText("295");
  await expect(page.locator("#game-standings tbody tr").first().locator("td").nth(3)).toHaveText("+177");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
