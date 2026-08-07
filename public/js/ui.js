const statusElement = document.querySelector("#connection-status");

export function showConnectionStatus(message, state = "") {
  statusElement.textContent = message;
  statusElement.className = `status${state ? ` status--${state}` : ""}`;
}

export function showReconnectingStatus(attempt) {
  const suffix = attempt ? ` (attempt ${attempt})` : "";
  showConnectionStatus(`Connection lost. Reconnecting to the game server…${suffix}`, "reconnecting");
}
