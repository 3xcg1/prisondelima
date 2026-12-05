import { connectToGameServer } from "./network.js";
import { bindLobbyForms } from "./lobby.js";
import { bindWaitingRoom } from "./waiting-room.js";
import { showConnectionStatus, showReconnectingStatus } from "./ui.js";

const socket = connectToGameServer();
const setRoomActive = bindLobbyForms(socket);
bindWaitingRoom(socket, { onMembershipChange: setRoomActive });

socket.on("connection:ready", ({ socketId }) => {
  showConnectionStatus(`Connected to the game server (client ${socketId}).`, "connected");
});

socket.on("connect_error", () => {
  showConnectionStatus("Unable to connect to the game server. Please try again.", "error");
});

socket.on("disconnect", () => {
  if (socket.active) {
    showReconnectingStatus();
    return;
  }

  showConnectionStatus("Disconnected from the game server. Please refresh to reconnect.", "error");
});

socket.io.on("reconnect_attempt", (attempt) => {
  showReconnectingStatus(attempt);
});

socket.io.on("reconnect_error", () => {
  showConnectionStatus("Reconnect attempt failed. Retrying…", "reconnecting");
});

socket.io.on("reconnect_failed", () => {
  showConnectionStatus("Unable to reconnect to the game server. Please refresh and try again.", "error");
});
