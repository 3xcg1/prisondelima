import { ConfigurationError } from "./errors.js";

const VALID_ENVIRONMENTS = new Set(["development", "test", "production"]);
const DEFAULT_PORT = 3000;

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

  return Object.freeze({
    nodeEnv,
    port: parsePort(environment.PORT),
  });
}
