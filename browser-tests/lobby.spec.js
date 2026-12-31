import { test, expect } from "@playwright/test";

const tokenKey = "prisoners-dilemma.room-reconnect-token";
const browserErrors = new WeakMap();

async function openPlayer(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  browserErrors.set(page, errors);
  await page.goto("/lobby.html");
  await expect(page.locator("#connection-status")).toContainText("Connected to");
  return { context, page };
}

async function create(page, name = "Host") {
  await page.locator('a[href="#create-room"]').click();
  await page.locator("#create-display-name").fill(name);
  await page.locator("#create-room-form button").click();
  await expect(page.locator("#waiting-room-code")).toHaveText(/^[A-HJ-NP-Z2-9]{6}$/);
  return page.locator("#waiting-room-code").innerText();
}

async function join(page, code, name) {
  await page.locator('a[href="#join-room"]').click();
  await page.locator("#join-display-name").fill(name);
  await page.locator("#join-room-code").fill(code);
  await page.locator("#join-room-form button").click();
  await expect(page.locator("#waiting-room-code")).toHaveText(code);
}

async function roomWithPlayers(browser, count) {
  const players = [];
  const host = await openPlayer(browser);
  players.push(host);
  const code = await create(host.page);
  for (let i = 1; i < count; i++) {
    const player = await openPlayer(browser);
    players.push(player);
    await join(player.page, code, `Player ${i}`);
  }
  for (const { page } of players) await expect(page.locator("#room-roster li")).toHaveCount(count);
  return { players, code, host: host.page };
}

async function cleanup(players) {
  for (const { page, context } of players) {
    expect(browserErrors.get(page)).toEqual([]);
    await context.close();
  }
}

// Route real Engine.IO traffic without replacing the application's socket or invoking
// room:resume ourselves. Faults exercise the production automatic reconnect handlers.
async function wireFaults(page) {
  let armed = null;
  let upgraded = false;
  let interrupted = false;
  await page.routeWebSocket(/socket\.io/, (client) => {
    const server = client.connectToServer();
    const closeTransport = async () => {
      interrupted = true;
      armed = null;
      await Promise.all([client.close(), server.close()]);
    };
    client.onMessage((message) => {
      if (message === "5") upgraded = true;
      if (armed && String(message).startsWith(`42["${armed.event}"`)) {
        if (armed.deliver) {
          armed.sent = true;
          server.send(message);
        } else {
          void closeTransport();
        }
      } else server.send(message);
    });
    server.onMessage((message) => {
      if (armed?.sent && String(message).startsWith("42[")) {
        void closeTransport();
        return;
      }
      client.send(message);
    });
  });
  return {
    async arm(event, deliver) {
      await expect.poll(() => upgraded).toBe(true);
      armed = { event, deliver, sent: false };
    },
    async interrupted() { await expect.poll(() => interrupted).toBe(true); },
  };
}

test("create → leave → create, and join → leave → join work without reload", async ({ browser }) => {
  const { players, code, host } = await roomWithPlayers(browser, 2);
  const guest = players[1].page;
  await guest.locator("#room-leave").click();
  await expect(guest.locator("#waiting-room")).toBeHidden();
  await expect(guest.locator("#create-display-name")).toBeEnabled();
  await expect(host.locator("#room-roster li")).toHaveCount(1);
  await join(guest, code, "Returning guest");
  await expect(host.locator("#room-roster li")).toHaveCount(2);
  await guest.locator("#room-leave").click();
  await expect(guest.locator("#waiting-room")).toBeHidden();
  await create(guest, "New host");
  await guest.locator("#room-leave").click();
  await expect(guest.locator("#waiting-room")).toBeHidden();
  await create(guest, "Host again");
  await cleanup(players);
});

test("visibility and settings synchronize; unrelated roster events preserve the host draft", async ({ browser }, testInfo) => {
  const { players, host } = await roomWithPlayers(browser, 2);
  const guest = players[1].page;
  await expect(guest.locator("#match-settings-form")).toBeHidden();
  await host.locator("#rounds-choice").selectOption("custom");
  await host.locator("#custom-rounds").fill("37");
  await host.locator("#turn-timer-choice").selectOption("60");
  await host.locator("#visibility-choice").selectOption("public");
  await guest.locator("#room-ready-toggle").click();
  await expect(host.locator("#room-roster")).toContainText("Ready");
  await expect(host.locator("#rounds-choice")).toHaveValue("custom");
  await expect(host.locator("#custom-rounds")).toHaveValue("37");
  await expect(host.locator("#turn-timer-choice")).toHaveValue("60");
  await expect(host.locator("#visibility-choice")).toHaveValue("public");
  await expect(guest.locator("#room-visibility")).toHaveText("Private");
  await host.locator("#save-match-settings").click();
  for (const { page } of players) {
    await expect(page.locator("#room-rounds")).toHaveText("37");
    await expect(page.locator("#room-turn-timer")).toHaveText("60 seconds");
    await expect(page.locator("#room-visibility")).toHaveText("Public");
  }
  await host.locator("#visibility-choice").selectOption("private");
  await host.locator("#save-match-settings").click();
  await expect(guest.locator("#room-visibility")).toHaveText("Private");
  await host.screenshot({ path: testInfo.outputPath("host-lobby.png"), fullPage: true });
  await guest.screenshot({ path: testInfo.outputPath("guest-lobby.png"), fullPage: true });
  await cleanup(players);
});

for (const deliver of [false, true]) {
  for (const action of ["ready", "settings", "start", "leave"]) {
    test(`${action}: automatic reconnect after ${deliver ? "applied request / lost response" : "lost request"}`, async ({ browser }) => {
      // Install the real-WebSocket fault before navigation; no production test hooks.
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      browserErrors.set(page, errors);
      const fault = await wireFaults(page);
      await page.goto("/lobby.html");
      await expect(page.locator("#connection-status")).toContainText("Connected to");
      const code = await create(page);
      const players = [{ context, page }];
      if (action === "start") {
        for (let i = 1; i < 3; i++) {
          const player = await openPlayer(browser);
          players.push(player);
          await join(player.page, code, `Guest ${i}`);
          await player.page.locator("#room-ready-toggle").click();
          await expect(player.page.locator("#room-ready-toggle")).toHaveText("Mark not ready");
        }
        await page.locator("#room-ready-toggle").click();
        await expect(page.locator("#room-start")).toBeEnabled();
      }
      const oldToken = await page.evaluate((key) => sessionStorage.getItem(key), tokenKey);
      if (action === "settings") await page.locator("#rounds-choice").selectOption("20");
      await fault.arm({ ready: "room:ready:update", settings: "room:settings:update", start: "room:start", leave: "room:leave" }[action], deliver);
      await page.locator({ ready: "#room-ready-toggle", settings: "#save-match-settings", start: "#room-start", leave: "#room-leave" }[action]).click();
      await fault.interrupted();
      if (action === "leave") {
        await expect(page.locator("#waiting-room")).toBeHidden();
        await expect(page.locator("#create-display-name")).toBeEnabled();
        await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), tokenKey)).toBeNull();
        await expect(page.locator("#connection-status")).toContainText("Connected to");
        await create(page, "After interrupted leave");
      } else {
        await expect(page.locator("#room-notice")).toContainText("Connection restored");
        await expect(page.locator("#waiting-room-code")).toHaveText(code);
        await expect(page.locator("#room-ready-toggle")).toBeEnabled();
        await expect(page.locator("#room-leave")).toBeEnabled();
        await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), tokenKey)).not.toBe(oldToken);
        if (action === "ready") await expect(page.locator("#room-ready-toggle")).toHaveText(deliver ? "Mark not ready" : "Mark ready");
        if (action === "settings") {
          await expect(page.locator("#save-match-settings")).toBeEnabled();
          await expect(page.locator("#rounds-choice")).toHaveValue("20");
          await expect(page.locator("#room-rounds")).toHaveText(deliver ? "20" : "5");
        }
        if (action === "start") {
          await expect(players[1].page.locator("#room-start")).toBeEnabled();
          await expect(page.locator("#match-status")).not.toContainText("countdown");
          await expect(page.locator("#room-roster li")).toHaveCount(3);
        }
      }
      await cleanup(players);
    });
  }
}

test("refresh restores the lobby, locks create/join, and retains readiness", async ({ browser }) => {
  const { players, code, host } = await roomWithPlayers(browser, 2);
  const guest = players[1].page;
  await guest.locator("#room-ready-toggle").click();
  await expect(guest.locator("#room-ready-toggle")).toHaveText("Mark not ready");
  await guest.reload();
  await expect(guest.locator("#room-notice")).toContainText("Connection restored");
  await expect(guest.locator("#waiting-room-code")).toHaveText(code);
  await expect(guest.locator("#create-display-name")).toBeDisabled();
  await expect(guest.locator("#join-display-name")).toBeDisabled();
  await expect(guest.locator("#room-ready-toggle")).toHaveText("Mark not ready");
  await expect(host.locator("#room-roster li")).toHaveCount(2);
  await cleanup(players);
});

test("real 30-second expiry removes a player; stale browser session can join again", async ({ browser }) => {
  const { players, code, host } = await roomWithPlayers(browser, 2);
  const guest = players[1].page;
  await guest.goto("about:blank");
  await expect(host.locator("#room-roster")).toContainText("Disconnected");
  await expect(host.locator("#room-roster li")).toHaveCount(1, { timeout: 35_000 });
  await guest.goto("/lobby.html");
  await expect(guest.locator("#room-notice")).toContainText("recovery is no longer available");
  await expect(guest.locator("#join-display-name")).toBeEnabled();
  await join(guest, code, "After expiry");
  await expect(host.locator("#room-roster li")).toHaveCount(2);
  await cleanup(players);
});

test("four-player lobby enforces two ready players, cancels on leave, then starts synchronously", async ({ browser }) => {
  const { players, code, host } = await roomWithPlayers(browser, 4);
  for (const { page } of players.slice(0, 1)) {
    await page.locator("#room-ready-toggle").click();
    await expect(page.locator("#room-ready-toggle")).toHaveText("Mark not ready");
  }
  await expect(host.locator("#room-start")).toBeDisabled();
  await players[1].page.locator("#room-ready-toggle").click();
  await expect(host.locator("#room-start")).toBeEnabled();
  await host.locator("#room-start").click();
  for (const { page } of players) await expect(page.locator("#match-status")).toContainText("Match starting in");
  await players[3].page.locator("#room-leave").click();
  await expect(host.locator("#room-notice")).toContainText("cancelled");
  await expect(host.locator("#room-start")).toBeEnabled();
  await join(players[3].page, code, "Returning fourth");
  await host.locator("#room-start").click();
  for (const { page } of players) {
    await expect(page.locator("#match-status")).toContainText("Match in progress");
    await expect(page.locator("#game-panel")).toBeVisible();
    await expect(page.locator("#game-standings tbody tr")).toHaveCount(4);
    await expect(page.locator("#room-ready-toggle")).toBeDisabled();
    await expect(page.locator("#room-roster li")).toHaveCount(4);
  }
  await cleanup(players);
});

test("home routes and initial host settings survive navigation and recovery", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await expect(page.locator("#create-room")).toBeHidden();
  await page.locator('a[href="#join-room"]').click();
  await expect(page.locator("#join-room")).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await page.locator('a[href="#create-room"]').click();
  await expect(page.locator("#join-room")).toBeHidden();
  await page.locator("#create-display-name").fill("Host");
  await page.locator("#initial-rounds").fill("7");
  await page.locator("#initial-timer").selectOption("60");
  await page.locator("#initial-visibility").selectOption("public");
  await page.locator("#initial-scoring").selectOption("hybrid");
  await page.locator("#create-room-form button").click();
  await expect(page.locator("#room-rounds")).toHaveText("7");
  const code = await page.locator("#waiting-room-code").innerText();
  await page.evaluate(() => { location.hash = "join-room"; });
  await expect(page).toHaveURL(/#lobby$/);
  await page.reload();
  await expect(page.locator("#waiting-room-code")).toHaveText(code);
  await expect(page.locator("#room-turn-timer")).toHaveText("60 seconds");
  await expect(page.locator("#room-visibility")).toHaveText("Public");
  await expect(page.locator("#scoring-choice")).toHaveValue("hybrid");
  await expect(page.locator("#scoring-teams")).toBeVisible();
  await page.locator("#room-leave").click();
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
});
