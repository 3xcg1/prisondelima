export function showConnectionStatus(message, state = "") {
  const statusElement = document.querySelector("#connection-status");
  if (!statusElement) return;
  statusElement.textContent = message;
  statusElement.className = `status${state ? ` status--${state}` : ""}`;
}

export function showReconnectingStatus(attempt) {
  const suffix = attempt ? ` (attempt ${attempt})` : "";
  showConnectionStatus(`Connection lost. Reconnecting to the game server…${suffix}`, "reconnecting");
}
