/** Render server-owned room snapshots in the lobby without mutating room state. */
export function bindWaitingRoom(socket) {
  const waitingRoom = document.querySelector("#waiting-room");
  if (!waitingRoom) return;

  const codeElement = waitingRoom.querySelector("#waiting-room-code");
  const noticeElement = waitingRoom.querySelector("#room-notice");
  const rosterElement = waitingRoom.querySelector("#room-roster");
  const readyButton = waitingRoom.querySelector("#room-ready-toggle");
  const leaveButton = waitingRoom.querySelector("#room-leave");
  const startButton = waitingRoom.querySelector("#room-start");
  const matchStatus = waitingRoom.querySelector("#match-status");
  const roundsSummary = waitingRoom.querySelector("#room-rounds");
  const timerSummary = waitingRoom.querySelector("#room-turn-timer");
  const settingsForm = waitingRoom.querySelector("#match-settings-form");
  const roundsChoice = waitingRoom.querySelector("#rounds-choice");
  const customRoundsLabel = waitingRoom.querySelector("#custom-rounds-label");
  const customRounds = waitingRoom.querySelector("#custom-rounds");
  const timerChoice = waitingRoom.querySelector("#turn-timer-choice");
  const settingsButton = waitingRoom.querySelector("#save-match-settings");
  let currentRoom = null;
  let currentPlayerId = null;
  let pendingReady = null;
  let pendingSettings = false;
  let pendingStart = false;
  let pendingLeave = false;
  const reconnectStorageKey = "prisoners-dilemma.room-reconnect-token";
  let reconnectToken = null;
  let resumeRequestedSocketId = null;
  let resumeRetryCount = 0;

  try {
    reconnectToken = sessionStorage.getItem(reconnectStorageKey);
  } catch {
    // Room rendering remains available when browser storage is disabled.
  }

  const saveReconnectToken = (token) => {
    reconnectToken = token;
    try {
      if (token) sessionStorage.setItem(reconnectStorageKey, token);
      else sessionStorage.removeItem(reconnectStorageKey);
    } catch {
      // Recovery is best-effort when browser storage is disabled.
    }
  };

  const requestRoomResume = () => {
    if (!reconnectToken || !socket.connected || !socket.id || resumeRequestedSocketId === socket.id) return;
    resumeRequestedSocketId = socket.id;
    socket.emit("room:resume", { reconnectToken });
  };

  socket.on("connection:ready", requestRoomResume);
  if (socket.connected) requestRoomResume();

  const updateSettingsControlVisibility = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    settingsForm.hidden = !ownPlayer?.isHost;
  };

  const syncSettingsControls = (settings) => {
    const rounds = settings.rounds;
    roundsChoice.value = rounds === null ? "unlimited" : [5, 10, 20, 50].includes(rounds) ? String(rounds) : "custom";
    customRounds.value = rounds !== null && ![5, 10, 20, 50].includes(rounds) ? String(rounds) : "10";
    const showCustom = roundsChoice.value === "custom";
    customRounds.hidden = !showCustom;
    customRoundsLabel.hidden = !showCustom;
    timerChoice.value = settings.turnTimerSeconds === null ? "" : String(settings.turnTimerSeconds);
  };

  const updateReadyButton = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    readyButton.disabled = !ownPlayer || currentRoom.state !== "waiting" || pendingReady !== null;
    readyButton.setAttribute("aria-pressed", String(Boolean(ownPlayer?.ready)));
    readyButton.textContent = pendingReady !== null
      ? "Updating readiness…"
      : ownPlayer?.ready ? "Mark not ready" : "Mark ready";
  };

  const updateStartButton = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    const canStart = currentRoom?.state === "waiting" && currentRoom.players.filter((player) => player.connected && player.ready).length >= 3;
    startButton.hidden = !ownPlayer?.isHost;
    startButton.disabled = !canStart || pendingStart;
    startButton.textContent = pendingStart ? "Starting…" : "Start match";
  };

  const updateMatchStatus = (room) => {
    if (room.state === "countdown") matchStatus.textContent = "Match countdown in progress…";
    else if (room.state === "in_match") matchStatus.textContent = "Match started. Gameplay is not available yet.";
    else if (room.players.length < 3) matchStatus.textContent = `Waiting for at least 3 players (${room.players.length} joined).`;
    else if (room.players.filter((player) => player.ready && player.connected).length < 3) matchStatus.textContent = "At least 3 connected players must be ready to start.";
    else matchStatus.textContent = "At least 3 players are ready. The host can start the match.";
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
    updateStartButton();
    updateMatchStatus(room);
    roundsSummary.textContent = room.settings.rounds === null ? "Unlimited" : String(room.settings.rounds);
    timerSummary.textContent = room.settings.turnTimerSeconds === null ? "No timer" : `${room.settings.turnTimerSeconds} seconds`;
    updateSettingsControlVisibility();
    syncSettingsControls(room.settings);
    settingsButton.disabled = pendingSettings || room.state !== "waiting";
    settingsButton.textContent = pendingSettings ? "Saving settings…" : "Save settings";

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

  startButton.addEventListener("click", () => {
    if (startButton.disabled || startButton.hidden) return;
    pendingStart = true;
    updateStartButton();
    noticeElement.textContent = "Starting the match countdown…";
    socket.emit("room:start", {});
  });

  leaveButton.addEventListener("click", () => {
    if (pendingLeave || !currentRoom || !socket.connected) return;
    pendingLeave = true;
    leaveButton.disabled = true;
    noticeElement.textContent = "Leaving room…";
    socket.emit("room:leave", {});
  });

  roundsChoice.addEventListener("change", () => {
    const showCustom = roundsChoice.value === "custom";
    customRounds.hidden = !showCustom;
    customRoundsLabel.hidden = !showCustom;
  });

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (settingsForm.hidden || pendingSettings || !currentRoom) return;
    let rounds = roundsChoice.value === "unlimited" ? null :
      roundsChoice.value === "custom" ? Number(customRounds.value) : Number(roundsChoice.value);
    if (!(rounds === null || (Number.isInteger(rounds) && rounds >= 1 && rounds <= 1000))) {
      noticeElement.textContent = "Custom rounds must be a whole number from 1 to 1000.";
      return;
    }
    const turnTimerSeconds = timerChoice.value === "" ? null : Number(timerChoice.value);
    pendingSettings = true;
    settingsButton.disabled = true;
    settingsButton.textContent = "Saving settings…";
    noticeElement.textContent = "Saving match settings…";
    socket.emit("room:settings:update", { rounds, turnTimerSeconds });
  });

  socket.on("room:created", ({ room, playerId, reconnectToken: token }) => {
    saveReconnectToken(token);
    currentPlayerId = playerId;
    renderRoom(room, `Room ${room.code} created. Share the code to invite another player.`);
  });

  socket.on("room:joined", ({ room, playerId, reconnectToken: token }) => {
    saveReconnectToken(token);
    currentPlayerId = playerId;
    renderRoom(room, `You joined room ${room.code}.`);
  });

  socket.on("room:resumed", ({ room, playerId, reconnectToken: token }) => {
    saveReconnectToken(token);
    resumeRetryCount = 0;
    currentPlayerId = playerId;
    renderRoom(room, `Connection restored to room ${room.code}.`);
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
    const settingsChanged = currentRoom.settings.rounds !== room.settings.rounds ||
      currentRoom.settings.turnTimerSeconds !== room.settings.turnTimerSeconds;
    if (pendingReady !== null) {
      const ownPlayer = room.players.find((player) => player.playerId === currentPlayerId);
      if (ownPlayer?.ready === pendingReady) pendingReady = null;
    }
    if (pendingSettings && settingsChanged) pendingSettings = false;
    if (pendingStart && room.state !== "waiting") pendingStart = false;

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
    else if (settingsChanged) notice = "The host updated match settings.";
    renderRoom(room, notice);
  });

  socket.on("room:settings:updated", ({ room }) => {
    if (!pendingSettings || !currentRoom || currentRoom.code !== room.code) return;
    pendingSettings = false;
    renderRoom(room, "Match settings updated.");
  });

  socket.on("room:countdown", ({ secondsRemaining }) => {
    matchStatus.textContent = `Match starting in ${secondsRemaining}…`;
  });

  socket.on("room:countdown:cancelled", ({ room }) => {
    if (currentRoom?.code !== room.code) return;
    pendingStart = false;
    renderRoom(room, "The countdown was cancelled because a player left.");
  });

  socket.on("room:started", ({ room }) => {
    if (currentRoom?.code !== room.code) return;
    pendingStart = false;
    renderRoom(room, "The match has started.");
  });

  socket.on("room:left", () => {
    pendingLeave = false;
    saveReconnectToken(null);
    currentPlayerId = null;
    currentRoom = null;
    waitingRoom.hidden = true;
    leaveButton.disabled = false;
  });

  socket.on("room:closed", ({ roomCode }) => {
    if (currentRoom?.code !== roomCode) return;
    saveReconnectToken(null);
    currentPlayerId = null;
    currentRoom = null;
    waitingRoom.hidden = true;
  });

  socket.on("app:error", ({ error }) => {
    if (pendingLeave) {
      pendingLeave = false;
      leaveButton.disabled = false;
      noticeElement.textContent = error?.message || "The room could not be left. Please try again.";
      return;
    }
    if (error?.code === "PLAYER_STILL_CONNECTED") {
      if (resumeRetryCount < 12 && reconnectToken) {
        resumeRetryCount += 1;
        resumeRequestedSocketId = null;
        setTimeout(requestRoomResume, 250);
      }
      return;
    }
    if (["INVALID_RECONNECT_TOKEN", "ROOM_NOT_RESUMABLE", "RECONNECT_WINDOW_EXPIRED"].includes(error?.code)) {
      saveReconnectToken(null);
      currentPlayerId = null;
      currentRoom = null;
      codeElement.textContent = "";
      rosterElement.replaceChildren();
      waitingRoom.hidden = false;
      readyButton.disabled = true;
      startButton.hidden = true;
      settingsForm.hidden = true;
      matchStatus.textContent = error.message || "This room can no longer be restored.";
      noticeElement.textContent = "Room recovery is no longer available.";
      return;
    }
    if (pendingReady !== null) {
      pendingReady = null;
      updateReadyButton();
      noticeElement.textContent = error?.message || "Readiness could not be updated. Please try again.";
      return;
    }
    if (pendingSettings) {
      pendingSettings = false;
      settingsButton.disabled = currentRoom?.state !== "waiting";
      settingsButton.textContent = "Save settings";
      noticeElement.textContent = error?.message || "Match settings could not be updated. Please try again.";
      return;
    }
    if (pendingStart) {
      pendingStart = false;
      updateStartButton();
      noticeElement.textContent = error?.message || "The match could not be started.";
    }
  });
}
