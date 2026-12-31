import { formatMove, renderStandings, renderSummary, renderRoundHistory } from "./scoreboard.js";

// Private acknowledgements can share the same public revision. A new round
// resets the private counter, while a rematch resets both counters.
export function isStaleSnapshot(current, incoming) {
  if (!current || current.matchId !== incoming.matchId) return false;
  return incoming.revision < current.revision ||
    (incoming.round === current.round && incoming.ownChoiceVersion < current.ownChoiceVersion);
}

/** Bind one shared match to the existing room connection and private identity. */
export function bindGame(socket, showPhase = () => {}) {
  const panel = document.querySelector("#game-panel");
  if (!panel) return () => {};
  const find = (selector) => panel.querySelector(selector);
  const notice = find("#game-notice");
  const cooperate = find("#game-cooperate");
  const defect = find("#game-defect");
  const closeRound = find("#game-close");
  const voted = find("#game-voted");
  const next = find("#game-next");
  const end = find("#game-end");
  const back = find("#game-return");
  const historyChoice = find("#game-history-round");
  const progress = find("#game-progress");
  const timer = find("#game-timer");
  const expandScores = find("#score-details");
  const standings = find("#game-standings");
  const setExpanded = expanded => {
    standings.classList.toggle("expanded", expanded);
    expandScores.setAttribute("aria-expanded", String(expanded));
    expandScores.textContent = expanded ? "Fewer columns" : "More columns";
    standings.parentElement.scrollLeft = 0;
  };
  expandScores.addEventListener("click", () => setExpanded(!standings.classList.contains("expanded")));
  let match = null;
  let room = null;
  let playerId = null;
  let recovering = false;
  let pending = null;
  let pendingRound = null;
  let pendingPhase = null;
  let feedback = "";
  let selectedRound = null;
  let timerInterval = null;

  const terminal = () => match && ["finished", "aborted"].includes(match.phase);
  const ownPlayer = () => match?.players.find((player) => player.playerId === playerId);
  const isHost = () => room?.hostPlayerId === playerId;

  const updateTimer = () => {
    if (!match || panel.hidden) return;
    if (match.phase === "choosing" && match.deadline !== null) {
      const seconds = Math.max(0, Math.ceil((match.deadline - Date.now()) / 1000));
      timer.textContent = seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} left` : "Deadline reached. Waiting for the server…";
    } else timer.textContent = match.phase === "choosing" ? "No timer" : "";
  };

  const renderHistory = () => {
    renderRoundHistory(find("#game-history tbody"), find("#game-pairs"), match, selectedRound, playerId, find("#game-vote-result"));
  };

  const render = () => {
    if (!match || !room || room.state !== "in_match" || !ownPlayer()) {
      panel.hidden = true;
      clearInterval(timerInterval);
      timerInterval = null;
      return;
    }
    const opening = panel.hidden;
    showPhase(match.phase);
    panel.hidden = false;
    if (opening) panel.focus();
    const unavailable = !socket.connected || recovering || pending !== null;
    const choosing = match.phase === "choosing";
    const host = isHost();
    panel.classList.toggle("guest-view", !host);
    const allVoted = host && choosing && match.players.every((player) => player.submitted);
    panel.dataset.phase = match.phase;
    find("#decision-title").textContent = terminal() ? "Results" : choosing ? "Your choice" : "Round results";
    find(".game-actions").hidden = !choosing;
    cooperate.setAttribute("aria-pressed", String(match.ownChoice === "cooperate"));
    defect.setAttribute("aria-pressed", String(match.ownChoice === "defect"));
    find("#host-controls").hidden = !host || !choosing;
    find("#close-hint").textContent = !allVoted ? "Waiting for everyone to vote." :
      match.deadline === null ? "Close the round when ready." : "Close now or let the timer run.";
    find("#game-result").hidden = !terminal();
    voted.hidden = !host || !allVoted;
    closeRound.hidden = !host || !choosing;
    closeRound.disabled = closeRound.hidden || unavailable || !allVoted;
    cooperate.disabled = unavailable || !choosing || match.ownChoice === "cooperate";
    defect.disabled = unavailable || !choosing || match.ownChoice === "defect";
    next.hidden = match.phase !== "reveal";
    next.disabled = unavailable || ownPlayer().acknowledged;
    next.textContent = ownPlayer().acknowledged ? "Waiting for all players" : "Next round";
    end.hidden = !(host && match.settings.rounds === null && match.phase === "reveal");
    end.disabled = end.hidden || unavailable;
    back.hidden = !terminal() || !host;
    back.disabled = back.hidden || unavailable;
    const total = match.settings.rounds;
    const roundLabel = `Round ${match.round}${total === null ? " · Unlimited" : " of " + total}`;
    find("#game-round").textContent = terminal()
      ? (match.phase === "aborted" ? "Match interrupted" : "Match complete") : roundLabel;
    find("#game-count").textContent = `${match.players.length} players`;
    const through = match.history.length ? "Scores through round " + match.history.length : "No completed rounds";
    find("#score-caption").textContent = through + " · " + match.settings.scoringMode;
    progress.hidden = terminal() || total === null;
    progress.max = total || 1;
    progress.value = match.history.length;
    if (!socket.connected || recovering) notice.textContent = "Connection interrupted. Restoring your match and latest choice…";
    else if (feedback) notice.textContent = feedback;
    else if (match.phase === "choosing") notice.textContent = ownPlayer().submitted
      ? `Current choice: ${formatMove(match.ownChoice)}. You can change it until the round closes.`
      : "Choose Cooperate or Defect. Your choice stays hidden until this round is resolved.";
    else if (match.phase === "reveal") notice.textContent = "Review the leaderboard, then select Next round. The next round starts when everyone is ready.";
    else if (match.phase === "finished") notice.textContent = "Match finished. Final results are shown below.";
    else notice.textContent = `Match ended before completion. ${match.reason || "A player left or could not reconnect."}`;
    if (["reveal", "finished"].includes(match.phase) && match.history.at(-1)?.outcome === "no_decision") {
      notice.textContent = "No Decision. Scores unchanged. " + notice.textContent;
    }
    renderStandings(find("#game-standings tbody"), match, playerId, host);
    find("#game-summary").hidden = !terminal();
    if (terminal()) {
      renderSummary(find("#game-statistics"), match);
      const leaders = match.players.filter((player) => player.rank === 1).map((player) => player.displayName);
      const result = find("#game-result");
      if (match.phase === "aborted") {
        result.textContent = "These are standings from completed rounds of an interrupted match. The host can return everyone to the waiting room.";
      } else if (match.history.every(round => round.outcome === "no_decision")) {
        result.textContent = "No Decision. Nobody submitted a choice in this match.";
      } else if (match.settings.teams && !match.history.some(round =>
        round.outcome !== "no_decision" && Object.values(round.points).some(Number.isFinite))) {
        result.textContent = "No scores available for this match.";
      } else if (!match.history.some(round => round.votes.cooperate + round.votes.defect >= 2)) {
        result.textContent = "No pairwise scores. Fewer than two players submitted in each round.";
      } else {
        result.textContent = `${leaders.length === 1 ? "Winner" : "Tied winners"} — ${leaders.join(", ")}. ${host ? "Return everyone to the waiting room to play again." : "Waiting for the host to return everyone to the waiting room."}`;
      }
    }
    const historyPanel = find("#game-history-section");
    historyPanel.hidden = match.history.length === 0;
    if (historyPanel.hidden) historyPanel.open = false;
    if (terminal() && historyPanel.dataset.completed !== match.matchId) {
      historyPanel.open = true;
      historyPanel.dataset.completed = match.matchId;
    }
    // Completed rounds are sequential. A fresh page also fills the entire recovered history here.
    for (let index = historyChoice.length; index < match.history.length; index += 1) {
      const { round } = match.history[index];
      historyChoice.add(new Option(`Round ${round}`, String(round)));
    }
    const selectedIndex = selectedRound === null ? -1 : selectedRound - 1;
    if (historyChoice.selectedIndex !== selectedIndex) historyChoice.selectedIndex = selectedIndex;
    renderHistory();
    updateTimer();
    if (!choosing || match.deadline === null) {
      clearInterval(timerInterval);
      timerInterval = null;
    } else if (!timerInterval) timerInterval = setInterval(updateTimer, 500);
  };

  const request = (event, payload, message) => {
    if (!match || !socket.connected || recovering || pending) return;
    pending = event;
    pendingRound = match.round;
    pendingPhase = match.phase;
    feedback = message;
    render();
    socket.emit(event, { matchId: match.matchId, ...payload });
  };

  cooperate.addEventListener("click", () => {
    if (!cooperate.disabled) request("match:choose", { round: match.round, choiceVersion: match.ownChoiceVersion, choice: "cooperate" }, "Saving your choice…");
  });
  defect.addEventListener("click", () => {
    if (!defect.disabled) request("match:choose", { round: match.round, choiceVersion: match.ownChoiceVersion, choice: "defect" }, "Saving your choice…");
  });
  closeRound.addEventListener("click", () => {
    if (!closeRound.disabled && !closeRound.hidden) request("match:close", { round: match.round }, "Closing round…");
  });
  next.addEventListener("click", () => {
    if (!next.disabled) request("match:next", { round: match.round }, "Confirming that you are ready for the next round…");
  });
  end.addEventListener("click", () => {
    if (!end.disabled && !end.hidden) request("match:end", { round: match.round }, "Ending the match after this completed round…");
  });
  back.addEventListener("click", () => {
    if (!back.disabled && !back.hidden) request("match:return", {}, "Returning everyone to the waiting room…");
  });
  historyChoice.addEventListener("change", () => {
    selectedRound = Number(historyChoice.value);
    if (match) renderHistory();
  });

  socket.on("match:state", ({ match: incoming }) => {
    if (!room || room.state !== "in_match" || !incoming.players.some((player) => player.playerId === playerId)) return;
    if (isStaleSnapshot(match, incoming)) return;
    const previousHistory = match?.matchId === incoming.matchId ? match.history : [];
    const historyOffset = incoming.historyOffset ?? 0;
    if (historyOffset > previousHistory.length) {
      // A missing history segment requires a fresh authoritative recovery snapshot.
      recovering = true;
      pending = null;
      feedback = "Restoring the complete match history…";
      render();
      socket.disconnect();
      socket.connect();
      return;
    }
    const newMatch = match?.matchId !== incoming.matchId;
    const previousLength = previousHistory.length;
    const history = historyOffset === 0 ? incoming.history : previousHistory;
    if (historyOffset > 0) {
      history.length = historyOffset;
      for (const entry of incoming.history) history.push(entry);
    }
    const snapshot = { ...incoming, history };
    if (newMatch) {
      setExpanded(false);
      find("#play-help").open = false;
    }
    if (newMatch || history.length < previousLength) historyChoice.replaceChildren();
    if (newMatch || history.length !== previousLength) selectedRound = history.at(-1)?.round ?? null;
    const ownSnapshot = snapshot.players.find((player) => player.playerId === playerId);
    const phaseChanged = snapshot.round !== pendingRound || snapshot.phase !== pendingPhase;
    const acknowledged = (pending === "match:choose" && snapshot.ownChoiceVersion > match.ownChoiceVersion) ||
      (pending === "match:next" && ownSnapshot.acknowledged) ||
      (pending === "match:end" && ["finished", "aborted"].includes(snapshot.phase));
    if (!pending || phaseChanged || acknowledged) {
      pending = null;
      pendingRound = null;
      pendingPhase = null;
      feedback = "";
    }
    match = snapshot;
    render();
  });
  socket.on("disconnect", () => {
    pending = null;
    feedback = "";
    recovering = true;
    render();
  });
  socket.on("app:error", ({ event, error }) => {
    if (!pending || (event && event !== pending)) return;
    pending = null;
    feedback = error?.message || "The match action could not be completed. Please try again.";
    render();
  });
  socket.on("server:restarting", () => {
    recovering = true;
    pending = null;
    feedback = "The server is restarting. This match has ended. Reconnect to create or join a new room.";
    render();
    notice.textContent = feedback;
  });

  return ({ room: snapshot, playerId: identity, recovering: restoring = false }) => {
    room = snapshot;
    playerId = identity;
    recovering = restoring;
    if (!room || room.state !== "in_match") {
      match = null;
      pending = null;
      feedback = "";
      selectedRound = null;
    }
    render();
  };
}
