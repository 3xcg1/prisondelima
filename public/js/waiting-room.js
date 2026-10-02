/** Render server-owned room snapshots in the lobby without mutating room state. */
export function bindWaitingRoom(socket) {
  const waitingRoom = document.querySelector("#waiting-room");
  if (!waitingRoom) return;

  const codeElement = waitingRoom.querySelector("#waiting-room-code");
  const noticeElement = waitingRoom.querySelector("#room-notice");
  const rosterElement = waitingRoom.querySelector("#room-roster");
  const readyButton = waitingRoom.querySelector("#room-ready-toggle");
  let currentRoom = null;
  let currentPlayerId = null;
  let pendingReady = null;

  const updateReadyButton = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    readyButton.disabled = !ownPlayer || currentRoom.state !== "waiting" || pendingReady !== null;
    readyButton.setAttribute("aria-pressed", String(Boolean(ownPlayer?.ready)));
    readyButton.textContent = pendingReady !== null
      ? "Updating readiness…"
      : ownPlayer?.ready ? "Mark not ready" : "Mark ready";
  };

  const renderRoom = (room, notice) => {
    const shouldFocus = waitingRoom.hidden;
    currentRoom = room;
    codeElement.textContent = room.code;
    noticeElement.textContent = notice;
    waitingRoom.hidden = false;
    if (shouldFocus) waitingRoom.focus();
    rosterElement.replaceChildren();
    updateReadyButton();

    for (const player of room.players) {
      const row = document.createElement("li");
      row.className = "room-roster__player";

      const identity = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = player.displayName;
      const role = document.createElement("span");
      role.className = "room-roster__role";
      role.textContent = player.isHost ? "Host" : "Player";
      identity.append(name, role);

      const state = document.createElement("p");
      state.className = "room-roster__state";
      const connectionState = player.connected ? "Connected" : "Disconnected";
      const readyState = player.ready ? "Ready" : "Not ready";
      state.textContent = `${connectionState} · ${readyState}`;

      row.append(identity, state);
      rosterElement.append(row);
    }
  };

  readyButton.addEventListener("click", () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    if (!ownPlayer || readyButton.disabled) return;

    pendingReady = !ownPlayer.ready;
    updateReadyButton();
    noticeElement.textContent = "Updating readiness…";
    socket.emit("room:ready:update", { ready: pendingReady });
  });

  socket.on("room:created", ({ room, playerId }) => {
    currentPlayerId = playerId;
    renderRoom(room, `Room ${room.code} created. Share the code to invite another player.`);
  });

  socket.on("room:joined", ({ room, playerId }) => {
    currentPlayerId = playerId;
    renderRoom(room, `You joined room ${room.code}.`);
  });

  socket.on("room:updated", ({ room }) => {
    if (!currentRoom || currentRoom.code !== room.code) {
      renderRoom(room, `Room ${room.code} is ready.`);
      return;
    }

    const previousIds = new Set(currentRoom.players.map((player) => player.playerId));
    const nextIds = new Set(room.players.map((player) => player.playerId));
    const addedPlayer = room.players.find((player) => !previousIds.has(player.playerId));
    const removedPlayer = currentRoom.players.find((player) => !nextIds.has(player.playerId));

    const changedReadyPlayer = room.players.find((player) =>
      currentRoom.players.some((previous) => previous.playerId === player.playerId && previous.ready !== player.ready));
    if (pendingReady !== null) {
      const ownPlayer = room.players.find((player) => player.playerId === currentPlayerId);
      if (ownPlayer?.ready === pendingReady) pendingReady = null;
    }

    let notice = "Room roster updated.";
    if (addedPlayer) notice = `${addedPlayer.displayName} joined the room.`;
    else if (removedPlayer) notice = `${removedPlayer.displayName} left the room.`;
    else if (changedReadyPlayer) {
      notice = `${changedReadyPlayer.displayName} is ${changedReadyPlayer.ready ? "ready" : "not ready"}.`;
    }
    else if (currentRoom.hostPlayerId !== room.hostPlayerId) {
      const host = room.players.find((player) => player.isHost);
      notice = `${host?.displayName || "A player"} is now the host.`;
    }
    renderRoom(room, notice);
  });

  socket.on("app:error", ({ error }) => {
    if (pendingReady === null) return;
    pendingReady = null;
    updateReadyButton();
    noticeElement.textContent = error?.message || "Readiness could not be updated. Please try again.";
  });
}
