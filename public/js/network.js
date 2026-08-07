import { io } from "/socket.io/socket.io.esm.min.js";

const reconnectOptions = Object.freeze({
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 500,
  reconnectionDelayMax: 5_000,
  randomizationFactor: 0.5,
});

/** Create the Socket.IO connection used by future lobby and gameplay modules. */
export function connectToGameServer() {
  return io(reconnectOptions);
}
