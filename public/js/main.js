import { bindNavigation } from "./navigation.js";
import { connectToGameServer } from "./network.js";
import { bindLobbyForms } from "./lobby.js";
import { bindGame } from "./game.js";
import { bindWaitingRoom } from "./waiting-room.js";
import { showConnectionStatus, showReconnectingStatus } from "./ui.js";

const socket = connectToGameServer();
const setRoomActive = bindLobbyForms(socket);
const navigation = bindNavigation();
const updateGameRoom = bindGame(socket, navigation.match);
bindWaitingRoom(socket, {
  onMembershipChange(active) {
    setRoomActive(active);
    navigation.membership(active);
  },
  onRoomChange(snapshot) {
    document.querySelector("#session-code").textContent = snapshot.room ? "Room " + snapshot.room.code : "";
    navigation.room(snapshot.room);
    updateGameRoom(snapshot);
  },
});
navigation.draw();
const retryButton = document.querySelector("#connection-retry");
retryButton?.addEventListener("click", () => {
  retryButton.hidden = true;
  showConnectionStatus("Connecting to the game server. A sleeping test server can take about a minute to start…", "reconnecting");
  socket.connect();
});

socket.on("connection:ready", () => {
  if (retryButton) retryButton.hidden = true;
  showConnectionStatus("Connected to server", "connected");
});

socket.on("connect_error", () => {
  showConnectionStatus("Unable to connect. A sleeping test server can take about a minute to start. Please retry.", "error");
  if (retryButton) retryButton.hidden = false;
});

socket.on("disconnect", () => {
  if (socket.active) {
    showReconnectingStatus();
    return;
  }

  showConnectionStatus("Disconnected from the game server. Retry the connection to continue.", "error");
  if (retryButton) retryButton.hidden = false;
});

socket.io.on("reconnect_attempt", (attempt) => {
  showReconnectingStatus(attempt);
});

socket.io.on("reconnect_error", () => {
  showConnectionStatus("Reconnect attempt failed. Retrying…", "reconnecting");
});

socket.io.on("reconnect_failed", () => {
  showConnectionStatus("Unable to reconnect. A sleeping test server may need about a minute. Please retry.", "error");
  if (retryButton) retryButton.hidden = false;
});
