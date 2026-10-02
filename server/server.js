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
  });

  app.disable("x-powered-by");
  app.use(express.static(publicDirectory));
  app.use(createNotFoundHandler());
  app.use(createHttpErrorHandler(logger));

  const roomRegistry = new RoomRegistry({ maxPlayers: config.maxRoomPlayers });
  registerSocketHandlers(io, logger, { roomRegistry });

  return { app, server, io, config, logger, roomRegistry };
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
  server.listen(config.port, () => {
    logger.info("server.listening", {
      port: config.port,
      environment: config.nodeEnv,
      pingIntervalMs: config.socket.pingIntervalMs,
      pingTimeoutMs: config.socket.pingTimeoutMs,
      maxRoomPlayers: config.maxRoomPlayers,
    });
  });

  return application;
}

startServer();
