import { connectToGameServer } from "./network.js";
import { showConnectionStatus } from "./ui.js";

const socket = connectToGameServer();

socket.on("connection:ready", ({ socketId }) => {
  showConnectionStatus(`Connected to the game server (client ${socketId}).`, "connected");
});

socket.on("connect_error", () => {
  showConnectionStatus("Unable to connect to the game server. Please try again.", "error");
});
