import { ConfigurationError } from "./errors.js";

const VALID_ENVIRONMENTS = new Set(["development", "test", "production"]);
const DEFAULT_PORT = 3000;
const DEFAULT_SOCKET_PING_INTERVAL_MS = 25_000;
const DEFAULT_SOCKET_PING_TIMEOUT_MS = 20_000;
const MIN_SOCKET_DURATION_MS = 1_000;
const MAX_SOCKET_DURATION_MS = 120_000;
const DEFAULT_MAX_ROOM_PLAYERS = 20;
const MAX_ROOM_PLAYERS = 32;

function parseMaxRoomPlayers(value) {
  if (value === undefined || value === "") return DEFAULT_MAX_ROOM_PLAYERS;
  if (!/^\d+$/.test(value) || Number(value) < 3 || Number(value) > MAX_ROOM_PLAYERS) {
    throw new ConfigurationError(`MAX_ROOM_PLAYERS must be an integer between 3 and ${MAX_ROOM_PLAYERS}.`);
  }
  return Number(value);
}

function parsePort(value) {
  if (value === undefined || value === "") {
    return DEFAULT_PORT;
  }

  if (!/^\d+$/.test(value)) {
    throw new ConfigurationError("PORT must be an integer between 0 and 65535.");
  }

  const port = Number(value);
  if (port < 0 || port > 65535) {
    throw new ConfigurationError("PORT must be an integer between 0 and 65535.");
  }

  return port;
}

function parseClientOrigin(value) {
  if (value === undefined || value === "") {
    return null;
  }

  let origin;
  try {
    origin = new URL(value);
  } catch {
    throw new ConfigurationError("CLIENT_ORIGIN must be a valid http or https origin.");
  }

  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  ) {
    throw new ConfigurationError("CLIENT_ORIGIN must be a valid http or https origin.");
  }

  return origin.origin;
}

function parseSocketDuration(value, settingName, defaultValue) {
  if (value === undefined || value === "") {
    return defaultValue;
  }

  if (!/^\d+$/.test(value)) {
    throw new ConfigurationError(
      `${settingName} must be an integer between ${MIN_SOCKET_DURATION_MS} and ${MAX_SOCKET_DURATION_MS} milliseconds.`,
    );
  }

  const duration = Number(value);
  if (duration < MIN_SOCKET_DURATION_MS || duration > MAX_SOCKET_DURATION_MS) {
    throw new ConfigurationError(
      `${settingName} must be an integer between ${MIN_SOCKET_DURATION_MS} and ${MAX_SOCKET_DURATION_MS} milliseconds.`,
    );
  }

  return duration;
}

/**
 * Read and validate runtime settings in one place. New environment settings
 * should be added here instead of being read directly in feature modules.
 */
export function createConfig(environment = process.env) {
  const nodeEnv = environment.NODE_ENV || "development";
  if (!VALID_ENVIRONMENTS.has(nodeEnv)) {
    throw new ConfigurationError(
      `NODE_ENV must be one of: ${[...VALID_ENVIRONMENTS].join(", ")}.`,
    );
  }

  // The final Render hostname is assigned during service creation.
  let origin = environment.CLIENT_ORIGIN;
  if (!origin && nodeEnv === "production" && environment.RENDER === "true") {
    origin = environment.RENDER_EXTERNAL_URL;
    if (!/^https:\/\/[a-z0-9-]+\.onrender\.com\/?$/i.test(origin ?? "")) {
      throw new ConfigurationError("Set CLIENT_ORIGIN or provide a valid Render HTTPS origin in RENDER_EXTERNAL_URL.");
    }
  }
  const clientOrigin = parseClientOrigin(origin);
  if (nodeEnv === "production" && (!clientOrigin || !clientOrigin.startsWith("https://"))) {
    throw new ConfigurationError("CLIENT_ORIGIN must be an explicit HTTPS origin in production.");
  }

  return Object.freeze({
    nodeEnv,
    port: parsePort(environment.PORT),
    maxRoomPlayers: parseMaxRoomPlayers(environment.MAX_ROOM_PLAYERS),
    clientOrigin,
    socket: Object.freeze({
      pingIntervalMs: parseSocketDuration(
        environment.SOCKET_PING_INTERVAL_MS,
        "SOCKET_PING_INTERVAL_MS",
        DEFAULT_SOCKET_PING_INTERVAL_MS,
      ),
      pingTimeoutMs: parseSocketDuration(
        environment.SOCKET_PING_TIMEOUT_MS,
        "SOCKET_PING_TIMEOUT_MS",
        DEFAULT_SOCKET_PING_TIMEOUT_MS,
      ),
    }),
  });
}
