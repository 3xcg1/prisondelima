import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "socket.io";
import { createConfig } from "./config.js";
import { createHttpErrorHandler, createNotFoundHandler } from "./errors.js";
import { createLogger } from "./logger.js";
import { RoomRegistry } from "./room-model.js";
import { registerSocketHandlers } from "./socket.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.join(__dirname, "..", "public");

export function createApplication({ config = createConfig(), logger = createLogger() } = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    pingInterval: config.socket.pingIntervalMs,
    pingTimeout: config.socket.pingTimeoutMs,
    maxHttpBufferSize: 16_384,
    cors: config.clientOrigin ? { origin: config.clientOrigin } : undefined,
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(null, !config.clientOrigin || !origin || origin === config.clientOrigin);
    },
  });

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "same-origin");
    if (config.nodeEnv === "production") {
      response.setHeader("X-Robots-Tag", "noindex, nofollow");
      const socketOrigin = config.clientOrigin.replace("https:", "wss:");
      response.setHeader("Content-Security-Policy", `default-src 'self'; connect-src 'self' ${socketOrigin}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`);
    }
    next();
  });
  app.get("/healthz", (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.json({ status: "ok" });
  });
  // Keep both existing entry URLs on the same session-aware application.
  app.get(["/", "/index.html"], (_request, response) => response.sendFile(path.join(publicDirectory, "lobby.html")));
  app.use(express.static(publicDirectory));
  app.use(createNotFoundHandler());
  app.use(createHttpErrorHandler(logger));

  const roomRegistry = new RoomRegistry({ maxPlayers: config.maxRoomPlayers });
  const stopSocketHandlers = registerSocketHandlers(io, logger, { roomRegistry });

  return { app, server, io, config, logger, roomRegistry, stopSocketHandlers };
}

export function startServer() {
  const logger = createLogger();
  let application;

  try {
    application = createApplication({ logger });
  } catch (error) {
    logger.fatal("server.configuration_failed", { code: error.code, message: error.message });
    process.exitCode = 1;
    return null;
  }

  const { config, server } = application;
  server.once("error", (error) => {
    logger.fatal("server.listen_failed", { code: error.code, message: error.message });
    process.exitCode = 1;
  });
  server.listen(config.port, "0.0.0.0", () => {
    logger.info("server.listening", {
      port: config.port,
      environment: config.nodeEnv,
      pingIntervalMs: config.socket.pingIntervalMs,
      pingTimeoutMs: config.socket.pingTimeoutMs,
      maxRoomPlayers: config.maxRoomPlayers,
    });
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    logger.info("server.stopping");
    application.stopSocketHandlers();
    application.io.emit("server:restarting", {
      message: "The server is restarting. Active rooms and matches will end. Reconnect to create or join a new room.",
    });
    application.io.close(() => logger.info("server.stopped"));
    const forceExit = setTimeout(() => process.exit(0), 5_000);
    forceExit.unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  return application;
}

startServer();
