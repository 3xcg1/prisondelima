const statusElement = document.querySelector("#connection-status");

export function showConnectionStatus(message, state = "") {
  statusElement.textContent = message;
  statusElement.className = `status${state ? ` status--${state}` : ""}`;
}
