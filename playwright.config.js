import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./browser-tests",
  timeout: 50_000,
  expect: { timeout: 8_000 },
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3107",
    browserName: "chromium",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm start",
    url: "http://127.0.0.1:3107",
    reuseExistingServer: false,
    env: {
      PORT: "3107",
      NODE_ENV: "test",
      MAX_ROOM_PLAYERS: "20",
      SOCKET_PING_INTERVAL_MS: "1000",
      SOCKET_PING_TIMEOUT_MS: "1000",
    },
  },
});
