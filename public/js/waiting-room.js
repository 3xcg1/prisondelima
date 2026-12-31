const MIN_PLAYERS_TO_START = 2;

/** Render server-owned room snapshots in the lobby without mutating room state. */
export function bindWaitingRoom(socket, { onMembershipChange = () => {}, onRoomChange = () => {} } = {}) {
  const waitingRoom = document.querySelector("#waiting-room");
  if (!waitingRoom) return;

  const codeElement = waitingRoom.querySelector("#waiting-room-code");
  const noticeElement = waitingRoom.querySelector("#room-notice") ?? document.querySelector("#room-notice");
  const rosterElement = waitingRoom.querySelector("#room-roster");
  const readyButton = waitingRoom.querySelector("#room-ready-toggle");
  const leaveButton = waitingRoom.querySelector("#room-leave") ?? document.querySelector("#room-leave");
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
  const visibilitySummary = waitingRoom.querySelector("#room-visibility");
  const visibilityChoice = waitingRoom.querySelector("#visibility-choice");
  const scoringChoice = waitingRoom.querySelector("#scoring-choice");
  const scoringSummary = waitingRoom.querySelector("#room-scoring");
  const teamField = waitingRoom.querySelector("#scoring-teams");
  const teamMembers = waitingRoom.querySelector("#team-members");
  const firstTeam = new Set();

  const renderTeams = () => {
    teamField.hidden = scoringChoice.value === "pairwise";
    teamMembers.replaceChildren();
    if (teamField.hidden) return;
    for (const { playerId, displayName } of currentRoom.players) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = firstTeam.has(playerId);
      box.addEventListener("change", () => {
        settingsDirty = true;
        if (box.checked) firstTeam.add(playerId);
        else firstTeam.delete(playerId);
      });
      label.append(box, " " + displayName);
      teamMembers.append(label);
    }
  };
  let settingsDirty = false;
  let recovering = false;
  let resumeRetryTimer = null;
  let leaveReconnectToken = null;
  let currentRoom = null;
  let currentPlayerId = null;
  let pendingReady = null;
  let pendingSettings = false;
  let pendingStart = false;
  let pendingLeave = false;
  const reconnectStorageKey = "prisoners-dilemma.room-reconnect-token";
  let reconnectToken = null;
  let resumeRequestedSocketId = null;
  let resumeRetryDeadline = null;
  let resumeRetryWindowMs = 75_000; // Default heartbeat cycle plus room grace.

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

  recovering = Boolean(reconnectToken);
  if (recovering) onMembershipChange(true);

  const requestRoomResume = () => {
    if (!reconnectToken || !socket.connected || !socket.id || resumeRequestedSocketId === socket.id) return;
    recovering = true;
    resumeRequestedSocketId = socket.id;
    socket.emit("room:resume", { reconnectToken });
  };

  socket.on("connection:ready", ({ resumeRetryWindowMs: windowMs }) => {
    if (Number.isFinite(windowMs) && windowMs > 0) resumeRetryWindowMs = windowMs;
    requestRoomResume();
  });
  if (socket.connected) requestRoomResume();

  const updateSettingsControlVisibility = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    settingsForm.hidden = !ownPlayer?.isHost;
  };

  const syncSettingsControls = (settings) => {
    scoringChoice.value = settings.scoringMode ?? "pairwise";
    firstTeam.clear();
    for (const id of settings.teams?.[0] ?? []) firstTeam.add(id);
    visibilityChoice.value = settings.visibility;
    const rounds = settings.rounds;
    roundsChoice.value = rounds === null ? "unlimited" : [5, 10, 20, 50].includes(rounds) ? String(rounds) : "custom";
    customRounds.value = rounds !== null && ![5, 10, 20, 50].includes(rounds) ? String(rounds) : "10";
    const showCustom = roundsChoice.value === "custom";
    customRounds.hidden = !showCustom;
    customRoundsLabel.hidden = !showCustom;
    timerChoice.value = settings.turnTimerSeconds === null ? "" : String(settings.turnTimerSeconds);
  };

  // Current protocol uses shared app:error responses, so allow one mutation at a time.
  const hasPendingAction = () => pendingReady !== null || pendingSettings || pendingStart || pendingLeave;

  const updateReadyButton = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    readyButton.disabled = !socket.connected || recovering || !ownPlayer || currentRoom.state !== "waiting" || hasPendingAction();
    readyButton.setAttribute("aria-pressed", String(Boolean(ownPlayer?.ready)));
    readyButton.textContent = pendingReady !== null
      ? "Updating readiness…"
      : ownPlayer?.ready ? "Mark not ready" : "Mark ready";
  };

  const needsTeams = room => {
    if (!room.settings.scoringMode || room.settings.scoringMode === "pairwise") return false;
    const assigned = new Set(room.settings.teams?.flat());
    return assigned.size !== room.players.length || room.players.some(p => !assigned.has(p.playerId));
  };

  const updateStartButton = () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    const canStart = currentRoom?.state === "waiting" && !needsTeams(currentRoom) && currentRoom.players.filter((player) => player.connected && player.ready).length >= MIN_PLAYERS_TO_START;
    startButton.hidden = !ownPlayer?.isHost;
    startButton.disabled = !socket.connected || recovering || !canStart || hasPendingAction();
    startButton.textContent = pendingStart ? "Starting…" : "Start match";
  };

  const updateMatchStatus = (room) => {
    if (room.state === "countdown") matchStatus.textContent = "Match countdown in progress…";
    else if (room.state === "in_match") matchStatus.textContent = "Match in progress. All room members participate below.";
    else if (room.players.length < MIN_PLAYERS_TO_START) matchStatus.textContent = `Waiting for at least ${MIN_PLAYERS_TO_START} players (${room.players.length} joined).`;
    else if (needsTeams(room)) matchStatus.textContent = "The host must assign teams and save match settings before starting.";
    else if (room.players.filter((player) => player.ready && player.connected).length < MIN_PLAYERS_TO_START) matchStatus.textContent = `At least ${MIN_PLAYERS_TO_START} connected players must be ready to start.`;
    else matchStatus.textContent = `At least ${MIN_PLAYERS_TO_START} players are ready. The host can start the match.`;
  };

  const renderRoom = (room, notice) => {
    const shouldFocus = waitingRoom.hidden;
    const resetDraft = !currentRoom || currentRoom.code !== room.code ||
      currentRoom.hostPlayerId !== room.hostPlayerId;
    if (resetDraft) settingsDirty = false;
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
    visibilitySummary.textContent = room.settings.visibility === "public" ? "Public" : "Private";
    scoringSummary.textContent = ({ pairwise: "Pairwise", collective: "Collective", hybrid: "Hybrid" })[room.settings.scoringMode ?? "pairwise"];
    if (!settingsDirty) syncSettingsControls(room.settings);
    renderTeams();
    const settingsDisabled = !socket.connected || recovering || room.state !== "waiting" || hasPendingAction();
    for (const control of [roundsChoice, customRounds, timerChoice, visibilityChoice, scoringChoice, teamField, settingsButton]) {
      control.disabled = settingsDisabled;
    }
    leaveButton.disabled = !socket.connected || recovering || hasPendingAction();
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
      const team = room.settings.teams?.findIndex(ids => ids.includes(player.playerId));
      if (team !== undefined) role.textContent += team < 0 ? " · Unassigned" : " · Team " + (team + 1);
      identity.append(name, role);

      const state = document.createElement("p");
      state.className = "room-roster__state";
      const connectionState = player.connected ? "Connected" : "Disconnected";
      const readyState = player.ready ? "Ready" : "Not ready";
      state.textContent = `${connectionState} · ${readyState}`;

      row.append(identity, state);
      rosterElement.append(row);
    }
    onRoomChange({ room, playerId: currentPlayerId, recovering });
  };

  readyButton.addEventListener("click", () => {
    const ownPlayer = currentRoom?.players.find((player) => player.playerId === currentPlayerId);
    if (!socket.connected || recovering || !ownPlayer || readyButton.disabled) return;

    pendingReady = !ownPlayer.ready;
    renderRoom(currentRoom, "Updating readiness…");
    socket.emit("room:ready:update", { ready: pendingReady });
  });

  startButton.addEventListener("click", () => {
    if (!socket.connected || recovering || startButton.disabled || startButton.hidden) return;
    pendingStart = true;
    renderRoom(currentRoom, "Starting the match countdown…");
    socket.emit("room:start", {});
  });

  leaveButton.addEventListener("click", () => {
    if (hasPendingAction() || recovering || !currentRoom || !socket.connected) return;
    pendingLeave = true;
    leaveReconnectToken = reconnectToken;
    saveReconnectToken(null);
    renderRoom(currentRoom, "Leaving room…");
    socket.emit("room:leave", {});
  });

  for (const control of [roundsChoice, customRounds, timerChoice, visibilityChoice, scoringChoice]) {
    control.addEventListener("input", () => { settingsDirty = true; });
    control.addEventListener("change", () => { settingsDirty = true; });
  }

  scoringChoice.addEventListener("change", renderTeams);
  roundsChoice.addEventListener("change", () => {
    const showCustom = roundsChoice.value === "custom";
    customRounds.hidden = !showCustom;
    customRoundsLabel.hidden = !showCustom;
  });

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!socket.connected || recovering || settingsForm.hidden || settingsButton.disabled || pendingSettings || !currentRoom) return;
    let rounds = roundsChoice.value === "unlimited" ? null :
      roundsChoice.value === "custom" ? Number(customRounds.value) : Number(roundsChoice.value);
    if (!(rounds === null || (Number.isInteger(rounds) && rounds >= 1 && rounds <= 1000))) {
      noticeElement.textContent = "Custom rounds must be a whole number from 1 to 1000.";
      return;
    }
    const turnTimerSeconds = timerChoice.value === "" ? null : Number(timerChoice.value);
    const scoringMode = scoringChoice.value;
    const settings = { rounds, turnTimerSeconds, visibility: visibilityChoice.value, scoringMode };
    if (scoringMode !== "pairwise") {
      const teams = [[], []];
      for (const { playerId } of currentRoom.players) teams[firstTeam.has(playerId) ? 0 : 1].push(playerId);
      if (teams.some(team => !team.length)) {
        noticeElement.textContent = "Assign at least one player to each team.";
        return;
      }
      settings.teams = teams;
    }
    pendingSettings = true;
    renderRoom(currentRoom, "Saving match settings…");
    socket.emit("room:settings:update", settings);
  });

  socket.on("room:created", ({ room, playerId, reconnectToken: token }) => {
    recovering = false;
    onMembershipChange(true);
    saveReconnectToken(token);
    currentPlayerId = playerId;
    renderRoom(room, `Room ${room.code} created. Share the code to invite another player.`);
  });

  socket.on("room:joined", ({ room, playerId, reconnectToken: token }) => {
    recovering = false;
    onMembershipChange(true);
    saveReconnectToken(token);
    currentPlayerId = playerId;
    renderRoom(room, `You joined room ${room.code}.`);
  });

  socket.on("room:resumed", ({ room, playerId, reconnectToken: token }) => {
    recovering = false;
    onMembershipChange(true);
    saveReconnectToken(token);
    socket.emit("room:resume:confirm", { reconnectToken: token });
    resumeRetryDeadline = null;
    clearTimeout(resumeRetryTimer);
    pendingReady = null;
    pendingSettings = false;
    pendingStart = false;
    pendingLeave = false;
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
    const settingsChanged = currentRoom.settings.scoringMode !== room.settings.scoringMode ||
      JSON.stringify(currentRoom.settings.teams) !== JSON.stringify(room.settings.teams) ||
      currentRoom.settings.rounds !== room.settings.rounds ||
      currentRoom.settings.turnTimerSeconds !== room.settings.turnTimerSeconds ||
      currentRoom.settings.visibility !== room.settings.visibility;
    if (pendingReady !== null) {
      const ownPlayer = room.players.find((player) => player.playerId === currentPlayerId);
      if (ownPlayer?.ready === pendingReady) pendingReady = null;
    }

    if (pendingStart && room.state !== "waiting") pendingStart = false;

    // A follow-up identical snapshot must not erase a cancellation/recovery notice.
    let notice = noticeElement.textContent || "Room roster updated.";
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
    else {
      const connectionChanged = room.players.find((player) => currentRoom.players.some((previous) =>
        previous.playerId === player.playerId && previous.connected !== player.connected));
      if (connectionChanged) notice = `${connectionChanged.displayName} ${connectionChanged.connected ? "reconnected" : "disconnected"}.`;
    }
    renderRoom(room, notice);
  });

  socket.on("room:settings:updated", ({ room }) => {
    if (!pendingSettings || !currentRoom || currentRoom.code !== room.code) return;
    pendingSettings = false;
    settingsDirty = false;
    renderRoom(room, "Match settings updated.");
  });

  socket.on("room:countdown", ({ secondsRemaining }) => {
    matchStatus.textContent = `Match starting in ${secondsRemaining}…`;
  });

  socket.on("room:countdown:cancelled", ({ room }) => {
    if (currentRoom?.code !== room.code) return;
    pendingStart = false;
    renderRoom(room, "The countdown was cancelled because a player left or disconnected.");
  });

  socket.on("room:started", ({ room }) => {
    if (currentRoom?.code !== room.code) return;
    pendingStart = false;
    renderRoom(room, "The match has started.");
  });

  const clearMembership = () => {
    clearTimeout(resumeRetryTimer);
    resumeRequestedSocketId = null;
    resumeRetryDeadline = null;
    recovering = false;
    pendingReady = null;
    pendingSettings = false;
    pendingStart = false;
    pendingLeave = false;
    leaveReconnectToken = null;
    settingsDirty = false;
    saveReconnectToken(null);
    currentPlayerId = null;
    currentRoom = null;
    waitingRoom.hidden = true;
    noticeElement.textContent = "";
    codeElement.textContent = "";
    rosterElement.replaceChildren();
    readyButton.disabled = true;
    startButton.hidden = true;
    settingsForm.hidden = true;
    matchStatus.textContent = "";
    leaveButton.disabled = false;
    onMembershipChange(false);
    onRoomChange({ room: null, playerId: null, recovering: false });
  };

  socket.on("server:restarting", () => {
    clearMembership();
    waitingRoom.hidden = false;
    noticeElement.textContent = "The server is restarting. This session has ended. Reconnect to create or join a new room.";
  });

  socket.on("room:left", clearMembership);
  socket.on("room:closed", ({ roomCode }) => {
    if (currentRoom?.code === roomCode) clearMembership();
  });

  socket.on("disconnect", () => {
    clearTimeout(resumeRetryTimer);
    resumeRequestedSocketId = null;
    resumeRetryDeadline = null;
    if (pendingLeave) {
      clearMembership();
      return;
    }
    pendingReady = null;
    pendingSettings = false;
    pendingStart = false;
    recovering = Boolean(reconnectToken);
    if (currentRoom) renderRoom(currentRoom, "Connection lost. Room actions are paused until recovery.");
  });

  socket.on("app:error", ({ error }) => {
    if (pendingLeave) {
      pendingLeave = false;
      saveReconnectToken(leaveReconnectToken);
      leaveReconnectToken = null;
      if (currentRoom) renderRoom(currentRoom, error?.message || "The room could not be left. Please try again.");
      return;
    }
    if (error?.code === "PLAYER_STILL_CONNECTED") {
      if (!recovering || !reconnectToken) return;
      resumeRetryDeadline ??= Date.now() + resumeRetryWindowMs;
      if (Date.now() < resumeRetryDeadline) {
        resumeRequestedSocketId = null;
        resumeRetryTimer = setTimeout(requestRoomResume, 500);
      } else {
        clearMembership();
        waitingRoom.hidden = false;
        noticeElement.textContent = "Room recovery could not finish. You can create or join a room again.";
      }
      return;
    }
    if (["INVALID_RECONNECT_TOKEN", "ROOM_NOT_RESUMABLE", "RECONNECT_WINDOW_EXPIRED"].includes(error?.code)) {
      clearMembership();
      codeElement.textContent = "";
      rosterElement.replaceChildren();
      waitingRoom.hidden = false;
      readyButton.disabled = true;
      startButton.hidden = true;
      settingsForm.hidden = true;
      matchStatus.textContent = error.message || "This room can no longer be restored.";
      noticeElement.textContent = "Room recovery is no longer available. Your session ended or the server restarted. Create or join a new room.";
      return;
    }
    if (pendingReady !== null) {
      pendingReady = null;
      if (currentRoom) renderRoom(currentRoom, error?.message || "Readiness could not be updated. Please try again.");
      return;
    }
    if (pendingSettings) {
      pendingSettings = false;
      if (currentRoom) renderRoom(currentRoom, error?.message || "Match settings could not be updated. Please try again.");
      return;
    }
    if (pendingStart) {
      pendingStart = false;
      if (currentRoom) renderRoom(currentRoom, error?.message || "The match could not be started.");
    }
  });
}
