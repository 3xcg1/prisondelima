import { defineConfig } from "@playwright/test";

const stagingUrl = process.env.STAGING_URL;
if (stagingUrl) {
  const url = new URL(stagingUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("STAGING_URL must be an HTTPS origin without credentials, path, query or fragment.");
  }
}

export default defineConfig({
  testDir: "./browser-tests",
  testMatch: stagingUrl ? ["gameplay.spec.js", "roster.spec.js"] : undefined,
  grepInvert: stagingUrl ? /a real server restart/ : undefined,
  timeout: stagingUrl ? 90_000 : 50_000,
  expect: { timeout: stagingUrl ? 15_000 : 8_000 },
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: stagingUrl || "http://127.0.0.1:3107",
    browserName: "chromium",
    trace: "retain-on-failure",
  },
  webServer: stagingUrl ? undefined : {
    command: "npm start",
    url: "http://127.0.0.1:3107",
    reuseExistingServer: false,
    env: {
      PORT: "3107",
      NODE_ENV: "test",
      CLIENT_ORIGIN: "http://127.0.0.1:3107",
      MAX_ROOM_PLAYERS: "20",
      SOCKET_PING_INTERVAL_MS: "1000",
      SOCKET_PING_TIMEOUT_MS: "1000",
    },
  },
});
