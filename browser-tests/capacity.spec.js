import { test, expect } from "@playwright/test";
import {
  acknowledgeRound, closeRound, createMatch, serializeMatch, submitChoice,
} from "../server/gameEngine.js";

// Exercise a real browser with an engine-generated recovery snapshot, without
// changing the running server's room limit or claiming 60 separate devices.
for (const [mode, firstAward, laterAward] of [
  ["pairwise", 295, 177], ["collective", 5, 3], ["hybrid", 150, 90],
]) {
  test(mode + " mobile standings and history render a recovered 60-player 1000-round match", async ({ page }) => {
    await renderHistory(page, mode, firstAward, laterAward);
  });
}

async function renderHistory(page, mode, firstAward, laterAward) {
  const players = Array.from({ length: 60 }, (_, index) => ({
    playerId: String(index).padStart(36, "0"), displayName: "Player " + (index + 1),
  }));
  const ownId = players[0].playerId;
  const settings = { rounds: 1000, turnTimerSeconds: null, scoringMode: mode };
  if (mode !== "pairwise") settings.teams = [[ownId], players.slice(1).map(p => p.playerId)];
  const match = createMatch({
    matchId: "capacity", players, settings,
  });
  for (let round = 1; round <= 1000; round++) {
    for (const { playerId } of players) {
      const choice = round === 1 && playerId === ownId ? "defect" : "cooperate";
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
  const snapshot = serializeMatch(match, ownId);
  const renderMs = await page.evaluate(async state => {
    const { bindGame } = await import("/js/game.js");
    const listeners = new Map();
    const updateRoom = bindGame({ connected: true, on: (event, cb) => listeners.set(event, cb) });
    const playerId = state.players[0].playerId;
    updateRoom({ room: { state: "in_match", hostPlayerId: playerId }, playerId });
    const start = performance.now();
    listeners.get("match:state")({ match: state });
    document.querySelector("#game-panel").getBoundingClientRect();
    return performance.now() - start;
  }, snapshot);
  const snapshotBytes = Buffer.byteLength(JSON.stringify(snapshot));
  console.log(mode, "Recovery JSON bytes", snapshotBytes, "render + layout ms", renderMs);
  expect(snapshotBytes).toBeLessThanOrEqual(14 * 1024 ** 2);
  // Compare timings only in the isolated local acceptance run, never under parallel CI load.
  if (process.env.CHECK_LOCAL_CAPACITY === "1") expect(renderMs).toBeLessThanOrEqual(100);
  await expect(page.locator("#game-standings tbody tr")).toHaveCount(60);
  await expect(page.locator("#game-history-round option")).toHaveCount(1000);
  await expect(page.locator("#game-history-round")).toHaveValue("1000");
  await expect(page.locator("#game-history tbody tr")).toHaveCount(60);
  await expect(page.locator("#game-pairs tr")).toHaveCount(59);
  const first = page.locator("#game-history tbody tr").first().locator("td");
  await expect(first.nth(3)).toHaveText(String(firstAward + 999 * laterAward));
  await page.locator("#game-history-round").selectOption("1");
  await expect(first.nth(1)).toHaveText("Defect");
  await expect(first.nth(2)).toHaveText(String(firstAward));
  await expect(page.locator("#game-standings tbody tr").first().locator("td").nth(3)).toHaveText("+" + laterAward);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (mode !== "pairwise") await expect(page.locator("#game-vote-result")).toContainText("Team 1: Defect (5)");
}
