import { io } from "/socket.io/socket.io.esm.min.js";

/** Create the Socket.IO connection used by future lobby and gameplay modules. */
export function connectToGameServer() {
  return io();
}
