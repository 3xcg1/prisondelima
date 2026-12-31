import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";

async function openMatch(browser, rounds = "1", beforeNavigation = async () => {}, baseURL = null, names = ["Host", "Guest 1", "Guest 2"], hostOptions = {}, timerSeconds = null, scoringMode = "pairwise") {
  const players = [];
  for (let index = 0; index < names.length; index += 1) {
    const context = await browser.newContext(index === 0 ? hostOptions : {});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    players.push({ context, page, errors });
    await beforeNavigation(page, index);
    await page.goto(baseURL ? new URL("/lobby.html", baseURL).href : "/lobby.html");
    await expect(page.locator("#connection-status")).toContainText("Connected to");
  }
  const host = players[0].page;
  await host.locator('a[href="#create-room"]').click();
  await host.locator("#create-display-name").fill(names[0]);
  await host.locator("#create-room-form button").click();
  await expect(host.locator("#waiting-room-code")).toHaveText(/^[A-HJ-NP-Z2-9]{6}$/);
  const code = await host.locator("#waiting-room-code").innerText();
  for (let index = 1; index < players.length; index += 1) {
    const page = players[index].page;
    await page.locator('a[href="#join-room"]').click();
    await page.locator("#join-display-name").fill(names[index]);
    await page.locator("#join-room-code").fill(code);
    await page.locator("#join-room-form button").click();
    await expect(page.locator("#waiting-room-code")).toHaveText(code);
  }
  await host.locator("#rounds-choice").selectOption(rounds === null ? "unlimited" : "custom");
  if (rounds !== null) await host.locator("#custom-rounds").fill(rounds);
  if (timerSeconds) await host.locator("#turn-timer-choice").selectOption(String(timerSeconds));
  if (scoringMode !== "pairwise") {
    await host.locator("#scoring-choice").selectOption(scoringMode);
    await host.getByRole("checkbox", { name: "Host" }).check();
    await host.getByRole("checkbox", { name: "Guest 1" }).check();
  }
  await host.locator("#save-match-settings").click();
  await expect(host.locator("#room-rounds")).toHaveText(rounds ?? "Unlimited");
  for (const { page } of players) {
    await page.locator("#room-ready-toggle").click();
    await expect(page.locator("#room-ready-toggle")).toHaveText("Mark not ready");
  }
  await expect(host.locator("#room-start")).toBeEnabled();
  await host.locator("#room-start").click();
  for (const { page } of players) {
    await expect(page.locator("#game-panel")).toBeVisible();
    await expect(page.locator("#game-cooperate")).toBeEnabled();
  }
  return players;
}

async function closePlayers(players) {
  for (const { context, errors } of players) {
    expect(errors).toEqual([]);
    await context.close();
  }
}

test("three browser players complete an all-pairs match and return together for another game", async ({ browser }) => {
  const players = await openMatch(browser, "1", async (page, index) => {
    if (index === 2) await page.setViewportSize({ width: 390, height: 844 });
  });
  try {
    const [host, second, third] = players.map(({ page }) => page);
    const decisions = await host.locator(".decision-panel").boundingBox();
    const standings = await host.locator(".live-scores").boundingBox();
    expect(standings.x).toBeGreaterThanOrEqual(decisions.x + decisions.width);
    const mobileChoices = await third.locator(".decision-panel").boundingBox();
    const mobileScores = await third.locator(".live-scores").boundingBox();
    expect(mobileScores.y).toBeGreaterThanOrEqual(mobileChoices.y + mobileChoices.height);
    await host.locator("#game-cooperate").focus();
    await host.locator("#game-cooperate").press("Enter");
    await expect(host.locator("#game-cooperate")).toBeDisabled();
    await expect(host.locator("#game-defect")).toBeEnabled();
    await expect(host.locator("#game-close")).toBeDisabled();
    await expect(second.locator("#game-close")).toBeHidden();
    await second.locator("#game-cooperate").click();
    await expect(second.locator("#game-cooperate")).toBeDisabled();
    await expect(third.locator("#game-cooperate")).toBeEnabled();
    await expect(third.locator("#game-summary")).toBeHidden();
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-summary")).toBeVisible();
      await expect(page.locator("#game-standings tbody tr")).toHaveCount(3);
      await expect(page.locator("#game-history tbody tr")).toHaveCount(3);
      await expect(page.locator("#game-history")).toContainText(/cooperate/i);
      await expect(page.locator("#game-history")).toContainText(/defect/i);
      await expect(page.locator("#game-standings tbody tr").filter({ hasText: "Guest 2" })).toContainText("10");
    }
    expect(await third.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(second.locator("#game-return")).toBeHidden();
    await host.locator("#game-return").click();
    for (const { page } of players) {
      await expect(page.locator("#game-panel")).toBeHidden();
      await expect(page.locator("#room-ready-toggle")).toHaveText("Mark ready");
      await expect(page.locator("#room-roster li")).toHaveCount(3);
    }
    // Keep the same three browser sessions to catch stale match state on rematch.
    await expect(host.locator("#room-start")).toBeDisabled();
    for (const { page } of players) await page.locator("#room-ready-toggle").click();
    await host.locator("#room-start").click();
    for (const { page } of players) {
      await expect(page.locator("#game-panel")).toBeVisible();
      await expect(page.locator("#game-summary")).toBeHidden();
      await expect(page.locator("#game-history-round option")).toHaveCount(0);
      const standings = page.locator("#game-standings tbody");
      await expect(standings.locator("td:nth-child(4)")).toHaveText(["—", "—", "—"]);
      await expect(standings.locator("td:nth-child(5)")).toHaveText(["0", "0", "0"]);
      await page.locator("#game-cooperate").click();
    }
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-summary")).toBeVisible();
      await expect(page.locator("#game-history-round option")).toHaveCount(1);
      await expect(page.locator("#game-standings tbody td:nth-child(5)")).toHaveText(["6", "6", "6"]);
    }
  } finally {
    await closePlayers(players);
  }
});

test("refresh restores an active player's saved move without resetting the round", async ({ browser }) => {
  const players = await openMatch(browser);
  try {
    const [host, guest, third] = players.map(({ page }) => page);
    await guest.locator("#game-cooperate").click();
    await expect(guest.locator("#game-cooperate")).toBeDisabled();
    const oldToken = await guest.evaluate(() => sessionStorage.getItem("prisoners-dilemma.room-reconnect-token"));
    await guest.reload();
    await expect(guest.locator("#game-panel")).toBeVisible();
    await expect.poll(() => guest.evaluate(() => sessionStorage.getItem("prisoners-dilemma.room-reconnect-token"))).not.toBe(oldToken);
    await expect(guest.locator("#game-cooperate")).toBeDisabled();
    await expect(guest.locator("#game-defect")).toBeEnabled();
    await expect(host.locator("#game-cooperate")).toBeEnabled();
    await host.locator("#game-cooperate").click();
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-summary")).toBeVisible();
      const recoveredHistory = page.locator("#game-history tbody tr").filter({ hasText: "Guest 1" });
      await expect(recoveredHistory).toContainText(/cooperate/i);
      await expect(recoveredHistory).toContainText("3");
    }
  } finally {
    await closePlayers(players);
  }
});

test("a rejected choice unlocks the real controls and allows a valid submission", async ({ browser }) => {
  let upgraded = false;
  let rejectNextChoice = false;
  const players = await openMatch(browser, "1", async (page, index) => {
    if (index !== 0) return;
    await page.routeWebSocket(/socket\.io/, (client) => {
      const server = client.connectToServer();
      client.onMessage((message) => {
        const text = String(message);
        if (text === "5") upgraded = true;
        if (rejectNextChoice && text.startsWith('42["match:choose"')) {
          rejectNextChoice = false;
          server.send(text.replace('"choice":"cooperate"', '"choice":"invalid"'));
        } else server.send(message);
      });
      server.onMessage((message) => client.send(message));
    });
  });
  try {
    const [host, second, third] = players.map(({ page }) => page);
    await expect.poll(() => upgraded).toBe(true);
    rejectNextChoice = true;
    await host.locator("#game-cooperate").click();
    await expect(host.locator("#game-notice")).toContainText(/choice|cooperate|defect/i);
    await expect(host.locator("#game-cooperate")).toBeEnabled();
    await expect(host.locator("#game-defect")).toBeEnabled();
    await host.locator("#game-cooperate").click();
    await second.locator("#game-cooperate").click();
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) await expect(page.locator("#game-summary")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});

test("a real server restart ends the old browser match and permits a fresh room", async ({ browser }) => {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const address = `http://127.0.0.1:${port}`;
  const startServer = async () => {
    const child = spawn(process.execPath, ["server/server.js"], {
      cwd: new URL("../", import.meta.url),
      env: {
        ...process.env, NODE_ENV: "test", PORT: String(port), CLIENT_ORIGIN: "",
        MAX_ROOM_PLAYERS: "20", SOCKET_PING_INTERVAL_MS: "1000", SOCKET_PING_TIMEOUT_MS: "1000",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
      let output = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Restart test server timed out: ${output}`));
      }, 5_000);
      child.once("error", (error) => { clearTimeout(timer); reject(error); });
      child.stdout.on("data", (chunk) => {
        output += chunk;
        if (output.includes('"event":"server.listening"')) { clearTimeout(timer); resolve(); }
      });
      child.stderr.on("data", (chunk) => { output += chunk; });
      child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Restart test server exited ${code}: ${output}`)); });
    });
    return child;
  };
  const stopServer = async (child) => {
    if (!child || child.exitCode !== null) return;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  };
  let server = await startServer();
  let players = [];
  try {
    players = await openMatch(browser, "3", async () => {}, address);
    const host = players[0].page;
    await host.locator("#game-cooperate").click();
    await expect(host.locator("#game-notice")).toContainText("Current choice: Cooperate");
    await stopServer(server);
    server = await startServer();
    for (const { page } of players) {
      await expect.poll(async () => {
        const retry = page.locator("#connection-retry");
        if (await retry.isVisible()) await retry.click();
        return page.locator("#connection-status").innerText();
      }).toContain("Connected to");
      await expect(page.locator("#room-notice")).toContainText(/session (?:has )?ended|server restarted/i);
      await expect(page.locator("#game-panel")).toBeHidden();
      await expect(page.locator("#create-display-name")).toBeEnabled();
      await expect(page.locator("#join-display-name")).toBeEnabled();
      expect(await page.evaluate(() => sessionStorage.getItem("prisoners-dilemma.room-reconnect-token"))).toBeNull();
    }
    await host.locator('a[href="#create-room"]').click();
    await host.locator("#create-display-name").fill("After restart");
    await host.locator("#create-room-form button").click();
    await expect(host.locator("#waiting-room-code")).toHaveText(/^[A-HJ-NP-Z2-9]{6}$/);
    await expect(host.locator("#room-roster li")).toHaveCount(1);
    await expect(host.locator("#game-panel")).toBeHidden();
  } finally {
    try {
      await closePlayers(players);
    } finally {
      await stopServer(server);
    }
  }
});

test("a lost resume response automatically retries without losing the saved move", async ({ browser }) => {
  let dropReply = false;
  let replyLost = false;
  const players = await openMatch(browser, "1", async (page, index) => {
    if (index !== 1) return;
    await page.route(/socket\.io\/.*transport=polling/, async (route) => {
      if (route.request().method() !== "GET") { await route.continue(); return; }
      const response = await route.fetch();
      const body = await response.text();
      if (dropReply && body.includes('42["room:resumed"')) {
        dropReply = false;
        replyLost = true;
        await route.abort("failed");
      } else await route.fulfill({ response, body });
    });
    await page.routeWebSocket(/socket\.io/, (client) => {
      const server = client.connectToServer();
      client.onMessage((message) => server.send(message));
      server.onMessage((message) => {
        if (dropReply && String(message).startsWith('42["room:resumed"')) {
          dropReply = false;
          replyLost = true;
          void Promise.all([client.close(), server.close()]);
        } else client.send(message);
      });
    });
  });
  try {
    const [host, guest, third] = players.map(({ page }) => page);
    const guestRow = guest.locator("#game-standings tbody tr").filter({ hasText: "Guest 1" });
    const playerId = await guestRow.getAttribute("data-player-id");
    await guest.locator("#game-cooperate").click();
    await expect(guest.locator("#game-notice")).toContainText("Current choice: Cooperate");
    const oldToken = await guest.evaluate(() => sessionStorage.getItem("prisoners-dilemma.room-reconnect-token"));
    dropReply = true;
    await guest.reload();
    await expect.poll(() => replyLost).toBe(true);
    await expect(guest.locator("#game-panel")).toBeVisible();
    await expect(guest.locator("#game-notice")).toContainText("Current choice: Cooperate");
    await expect(guest.locator("#game-cooperate")).toBeDisabled();
    expect(await guestRow.getAttribute("data-player-id")).toBe(playerId);
    await expect.poll(() => guest.evaluate(() => sessionStorage.getItem("prisoners-dilemma.room-reconnect-token"))).not.toBe(oldToken);
    await expect(host.locator("#game-cooperate")).toBeEnabled();
    await host.locator("#game-cooperate").click();
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) await expect(page.locator("#game-summary")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});

test("another player's snapshot does not unlock an in-flight choice revision", async ({ browser }) => {
  let upgraded = false;
  let holdChoice = false;
  let deliverChoice = null;
  const players = await openMatch(browser, "1", async (page, index) => {
    if (index !== 0) return;
    await page.routeWebSocket(/socket\.io/, (client) => {
      const server = client.connectToServer();
      client.onMessage((message) => {
        if (message === "5") upgraded = true;
        if (holdChoice && String(message).startsWith('42["match:choose"')) {
          holdChoice = false;
          deliverChoice = () => server.send(message);
        } else server.send(message);
      });
      server.onMessage((message) => client.send(message));
    });
  });
  try {
    const [host, second, third] = players.map(({ page }) => page);
    await expect.poll(() => upgraded).toBe(true);
    await host.locator("#game-defect").click();
    await expect(host.locator("#game-notice")).toContainText("Current choice: Defect");
    holdChoice = true;
    await host.locator("#game-cooperate").click();
    await expect.poll(() => deliverChoice !== null).toBe(true);
    await second.locator("#game-cooperate").click();
    await expect(host.locator("#game-standings tbody tr").filter({ hasText: "Guest 1" })).toContainText("Submitted");
    await expect(host.locator("#game-cooperate")).toBeDisabled();
    await expect(host.locator("#game-defect")).toBeDisabled();
    deliverChoice();
    await expect(host.locator("#game-notice")).toContainText("Current choice: Cooperate");
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) await expect(page.locator("#game-summary")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});

test("history retains both rounds when subsequent server updates contain only new history", async ({ browser }) => {
  const players = await openMatch(browser, "2");
  try {
    const [host, second, third] = players.map(({ page }) => page);
    await host.locator("#game-cooperate").click();
    await second.locator("#game-cooperate").click();
    await third.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-next")).toBeVisible();
      await page.locator("#game-next").click();
    }
    for (const { page } of players) {
      await expect(page.locator("#game-defect")).toBeEnabled();
      await page.locator("#game-defect").click();
    }
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-summary")).toBeVisible();
      await expect(page.locator("#game-history-round option")).toHaveCount(2);
      await expect(page.locator("#game-standings tbody tr").filter({ hasText: "Guest 2" })).toContainText("12");
      await page.locator("#game-history-round").selectOption("1");
      await expect(page.locator("#game-history tbody tr").filter({ hasText: "Guest 1" })).toContainText("Cooperate");
      await expect(page.locator("#game-history tbody tr").filter({ hasText: "Guest 2" })).toContainText("10");
      await page.locator("#game-history-round").selectOption("2");
      await expect(page.locator("#game-history tbody tr").filter({ hasText: "Guest 1" })).toContainText("Defect");
    }
  } finally {
    await closePlayers(players);
  }
});

test("mobile Chromium keeps long winner names, controls and round history usable", async ({ browser }) => {
  const names = ["W", "M", "X"].map((letter) => letter.repeat(24));
  const players = await openMatch(browser, "2", undefined, null, names, {
    viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true,
  });
  try {
    const host = players[0].page;
    const history = host.locator("#game-history-round");
    const checkWidth = async () => {
      expect(await host.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    };
    await checkWidth();
    for (const { page } of players) await page.locator("#game-cooperate").click();
    await host.locator("#game-close").click();
    await expect(history).toHaveValue("1");
    const firstOption = await history.locator("option").elementHandle();
    for (const { page } of players) await page.locator("#game-next").click();
    for (const { page } of players) await page.locator("#game-defect").click();
    await host.locator("#game-close").click();
    await expect(host.locator("#game-result")).toContainText(names[0]);
    await expect(history).toHaveValue("2");
    expect(await firstOption.evaluate((option) => option.isConnected)).toBe(true);
    await checkWidth();
    const row = host.locator("#game-history tbody tr").filter({ hasText: names[0] });
    await expect(row).toContainText("Defect");
    await history.selectOption("1");
    await expect(row).toContainText("Cooperate");
    await checkWidth();
    await host.locator("#game-return").tap();
    await expect(host.locator("#game-panel")).toBeHidden();
  } finally {
    await closePlayers(players);
  }
});

test("two ready players start and score one pair", async ({ browser }) => {
  const players = await openMatch(browser, "1", undefined, null, ["Host", "Guest"]);
  try {
    await players[0].page.locator("#game-cooperate").click();
    const [host, guest] = players.map(({ page }) => page);
    await guest.locator("#game-cooperate").click();
    await expect(host.locator("#game-voted")).toHaveText("All players have voted");
    await expect(host.locator("#game-voted")).toBeVisible();
    await expect(host.locator("#game-vote-result")).toBeHidden();
    await expect(guest.locator("#game-voted")).toBeHidden();
    await expect(guest.locator("#game-close")).toBeHidden();
    await guest.locator("#game-defect").click();
    await expect(guest.locator("#game-notice")).toContainText("Current choice: Defect");
    await expect(host.locator("#game-history-section")).toBeHidden();
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-summary")).toBeVisible();
      const rows = page.locator("#game-standings tbody tr");
      await expect(rows).toHaveCount(2);
      await expect(page.locator("#game-vote-result")).toContainText("Defect (tied vote)");
      await expect(rows.filter({ hasText: "Guest" }).locator("td").nth(3)).toHaveText("+5");
      await expect(rows.filter({ hasText: "Host" }).locator("td").nth(3)).toHaveText("0");
      await expect(rows.filter({ hasText: "Host" })).toContainText("0");
    }
  } finally {
    await closePlayers(players);
  }
});

test("a silent final round preserves standings and earlier results on both clients", async ({ browser }) => {
  test.setTimeout(75_000);
  const players = await openMatch(browser, "2", undefined, null, ["Host", "Guest"], {}, 30);
  try {
    const [host, guest] = players.map(({ page }) => page);
    await host.locator("#game-cooperate").click();
    await guest.locator("#game-defect").click();
    await host.locator("#game-close").click();
    for (const { page } of players) await page.locator("#game-next").click();
    await expect(host.locator("#game-summary")).toBeVisible({ timeout: 40_000 });
    for (const { page } of players) {
      await expect(page.locator("#game-notice")).toContainText("No Decision");
      await expect(page.locator("#game-vote-result")).toContainText("No Decision · Cooperate 0 · Defect 0 · Abstentions 2");
      await expect(page.locator("#game-result")).toContainText("Winner — Guest");
      const leader = page.locator("#game-standings tbody tr").first().locator("td");
      await expect(leader.nth(3)).toHaveText("0");
      await expect(leader.nth(4)).toHaveText("5");
      await expect(page.locator("#game-history tbody tr").last().locator("td")).toHaveText(["Guest", "Abstained", "0", "5"]);
      await expect(page.locator("#game-pairs tr td").last()).toHaveText("—");
      await page.locator("#game-history-round").selectOption("1");
      await expect(page.locator("#game-vote-result")).toContainText("Defect (tied vote)");
    }
  } finally {
    await closePlayers(players);
  }
});

test("a lone submission decides the vote without awarding a pair or announcing a winner", async ({ browser }) => {
  test.setTimeout(75_000);
  const players = await openMatch(browser, "1", undefined, null, ["Host", "Guest"], {}, 30);
  try {
    await players[0].page.locator("#game-cooperate").click();
    await expect(players[0].page.locator("#game-summary")).toBeVisible({ timeout: 40_000 });
    for (const { page } of players) {
      await expect(page.locator("#game-vote-result")).toHaveText("Vote: Cooperate · Cooperate 1 · Defect 0 · Abstentions 1");
      await expect(page.locator("#game-result")).toContainText("No pairwise scores");
      await expect(page.locator("#game-standings tbody tr").first().locator("td").nth(3)).toHaveText("—");
      await expect(page.locator("#game-history tbody tr").first().locator("td")).toHaveText(["Host", "Cooperate", "—", "0"]);
      await expect(page.locator("#game-history tbody tr").last().locator("td")).toHaveText(["Guest", "Abstained", "—", "0"]);
    }
  } finally {
    await closePlayers(players);
  }
});

test("unlimited reveal shows final moves and only the host can finish", async ({ browser }) => {
  const players = await openMatch(browser, null, undefined, null, ["Host", "Guest"]);
  const [host, guest] = players.map(({ page }) => page);
  try {
    await host.locator("#game-cooperate").click();
    await guest.locator("#game-defect").click();
    await expect(host.locator("#game-close")).toBeEnabled();
    await expect(host.locator("#game-standings")).not.toContainText("Defect");
    await host.locator("#game-close").click();
    await expect(guest.locator("#game-end")).toBeHidden();
    await guest.locator("#game-next").click();
    await expect(host.locator("#game-standings")).toContainText("Defect · Ready");
    await host.locator("#game-end").click();
    for (const { page } of players) {
      await expect(page.locator("#game-result")).toContainText("Winner — Guest");
      await expect(page.locator("#game-standings")).toContainText("Cooperate");
      await expect(page.locator("#game-next")).toBeHidden();
      await expect(page.locator("#game-history-round option")).toHaveCount(1);
    }
  } finally {
    await closePlayers(players);
  }
});

for (const [mode, totals] of [["collective", ["5", "5", "0"]], ["hybrid", ["7.5", "4", "1.5"]]]) {
  test(mode + " uses the saved teams and updates every leaderboard", async ({ browser }) => {
    const players = await openMatch(browser, "1", undefined, null, undefined, {}, null, mode);
    try {
      const [host, guest, other] = players.map(p => p.page);
      await expect(guest.locator("#scoring-choice")).toBeHidden();
      await host.locator("#game-cooperate").click();
      await guest.locator("#game-defect").click();
      await other.locator("#game-cooperate").click();
      await host.locator("#game-close").click();
      for (const { page } of players) {
        await expect(page.locator("#game-standings tbody td:nth-child(5)")).toHaveText(totals);
        await expect(page.locator("#game-vote-result")).toContainText("Team 1: Defect (5)");
        await expect(page.locator("#game-vote-result")).toContainText("Team 2: Cooperate (0)");
      }
    } finally {
      await closePlayers(players);
    }
  });
}

test("active session wins over navigation, then interrupted completion restores and returns to lobby", async ({ browser }) => {
  const players = await openMatch(browser, "2");
  try {
    const [host, second, third] = players.map(p => p.page);
    await expect(host).toHaveURL(/#game$/);
    await expect(host.locator("#waiting-room")).toBeHidden();
    await host.locator("#game-cooperate").click();
    await host.evaluate(() => { location.hash = "join-room"; });
    await expect(host).toHaveURL(/#game$/);
    await expect(host.locator("#game-cooperate")).toHaveAttribute("aria-pressed", "true");
    await second.locator("#game-defect").click();
    await third.locator("#game-cooperate").click();
    await host.locator("#game-close").click();
    await expect(host.locator("#game-history-section")).not.toHaveAttribute("open");
    for (const { page } of players) await page.locator("#game-next").click();
    await expect(host.locator("#game-round")).toHaveText("Round 2 of 2");
    await third.locator("#room-leave").click();
    await expect(third.locator('[data-screen="home"]')).toBeVisible();
    await expect(host).toHaveURL(/#completion$/);
    await expect(second.locator("#game-round")).toHaveText("Match interrupted");
    await host.reload();
    await expect(host.locator("#game-result")).toContainText("interrupted match");
    await expect(host.locator("#game-history-round option")).toHaveCount(1);
    await expect(host.locator("#game-cooperate")).toBeHidden();
    await expect(host.locator("#game-standings .own-score")).toHaveCount(1);
    await host.locator("#score-details").click();
    await expect(host.locator("#game-standings th").last()).toBeVisible();
    await host.locator("#game-return").click();
    await expect(second).toHaveURL(/#lobby$/);
    await expect(host.locator("#room-roster li")).toHaveCount(2);
  } finally {
    await closePlayers(players);
  }
});

test("only the host sees submission progress, including expanded mobile standings and recovery", async ({ browser }, testInfo) => {
  const players = await openMatch(browser, "2", async (page, index) => {
    if (index === 1) await page.setViewportSize({ width: 390, height: 844 });
  });
  const [host, mobile, desktop] = players.map(p => p.page);
  const checkGuest = async page => {
    await expect(page.locator("#host-controls")).toBeHidden();
    await expect(page.locator("#game-voted")).toBeHidden();
    for (const id of ["game-close", "game-return", "game-end"]) {
      await expect(page.locator("#" + id)).toBeHidden();
      await expect(page.locator("#" + id)).toBeDisabled();
    }
    const board = page.locator("#game-standings");
    await expect(board.locator(".own-score")).toHaveCount(1);
    await expect(board.locator("th").nth(2)).toBeHidden();
    await expect(board.locator("tbody tr:not(.own-score) td:nth-child(3)")).toHaveText(["—", "—"]);
    await expect(page.locator("#game-count")).toHaveText("3 players");
    await expect(page.locator("#game-vote-result")).toBeHidden();
  };
  try {
    await host.locator("#game-defect").click();
    await expect(host.locator("#game-defect")).toHaveAttribute("aria-pressed", "true");
    await expect(host.locator("#game-close")).toBeDisabled();
    await host.locator("#score-details").click();
    for (const guest of [desktop, mobile]) {
      await checkGuest(guest);
      await guest.locator("#score-details").click();
      await checkGuest(guest);
    }
    await mobile.locator("#game-cooperate").click();
    await expect(host.locator("#game-standings .own-score")).toContainText("Submitted");
    await expect(host.locator("#game-standings tbody td:nth-child(3)")).toHaveText(["Submitted", "Submitted", "Choosing"]);
    await desktop.locator("#game-defect").click();
    await expect(host.locator("#game-voted")).toBeVisible();
    await expect(host.locator("#game-close")).toBeEnabled();
    await host.screenshot({ path: testInfo.outputPath("host-progress.png"), fullPage: true });
    await desktop.screenshot({ path: testInfo.outputPath("guest-expanded.png"), fullPage: true });
    await mobile.reload();
    await expect(mobile.locator("#game-cooperate")).toHaveAttribute("aria-pressed", "true");
    await mobile.screenshot({ path: testInfo.outputPath("guest-mobile.png"), fullPage: true });
    await mobile.locator("#score-details").click();
    await checkGuest(mobile);
    await checkGuest(desktop);
    await mobile.locator("#game-defect").click();
    await expect(mobile.locator("#game-defect")).toHaveAttribute("aria-pressed", "true");
    await host.locator("#game-close").click();
    for (const { page } of players) {
      await expect(page.locator("#game-standings th").nth(2)).toBeVisible();
      await expect(page.locator("#game-standings tbody td:nth-child(3)")).toHaveText(["Defect", "Defect", "Defect"]);
      await expect(page.locator("#score-caption")).toContainText("Scores through round 1");
      await expect(page.locator("#game-standings .own-score td").nth(3)).toHaveText("+2");
    }
  } finally {
    await closePlayers(players);
  }
});
