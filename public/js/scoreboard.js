/** Render authoritative player results using text nodes, including untrusted names. */
export function appendTableRow(body, values, playerId) {
  const row = document.createElement("tr");
  if (playerId) row.dataset.playerId = playerId;
  for (const value of values) {
    const cell = document.createElement("td");
    cell.textContent = String(value ?? "—");
    row.append(cell);
  }
  body.append(row);
}

export function formatMove(choice) {
  if (choice === "cooperate") return "Cooperate";
  if (choice === "defect") return "Defect";
  return "Hidden";
}

export function renderStandings(body, match, playerId) {
  body.replaceChildren();
  for (const player of [...match.players].sort((left, right) => left.rank - right.rank)) {
    let status = player.submitted ? "Locked" : "Choosing";
    if (match.phase === "reveal") status = player.acknowledged ? "Ready for next round" : "Viewing reveal";
    if (["finished", "aborted"].includes(match.phase)) status = "Match ended";
    if (match.phase === "paused") status = player.submitted ? "Locked · Paused" : "Paused";
    appendTableRow(body, [player.rank, `${player.displayName}${player.playerId === playerId ? " (you)" : ""}`,
      status, player.score, player.roundsWon, player.roundsTied, player.roundsLost], player.playerId);
  }
}

export function renderSummary(body, match) {
  body.replaceChildren();
  for (const player of [...match.players].sort((left, right) => left.rank - right.rank)) {
    appendTableRow(body, [player.displayName, `${(Number(player.cooperationRate) * 100).toFixed(1)}%`,
      `${(Number(player.defectionRate) * 100).toFixed(1)}%`, Number(player.averageScore).toFixed(2),
      player.longestCooperationStreak, player.longestDefectionStreak], player.playerId);
  }
}

export function renderRoundHistory(body, pairBody, match, roundNumber, playerId) {
  body.replaceChildren();
  pairBody.replaceChildren();
  const round = match.history.find((entry) => entry.round === roundNumber);
  if (!round) return;
  for (const player of match.players) {
    const timedOut = round.timedOutPlayerIds.includes(player.playerId);
    appendTableRow(body, [player.displayName, `${formatMove(round.choices[player.playerId])}${timedOut ? " (timeout)" : ""}`,
      round.points[player.playerId], round.totals[player.playerId]], player.playerId);
    if (player.playerId === playerId) continue;
    // The authoritative round total above comes from the server. This breakdown
    // explains the fixed payoff matrix using choices already publicly revealed.
    const ownChoice = round.choices[playerId];
    const opponentChoice = round.choices[player.playerId];
    const ownPoints = ownChoice === "cooperate" ? (opponentChoice === "cooperate" ? 3 : 0)
      : (opponentChoice === "cooperate" ? 5 : 1);
    const opponentPoints = opponentChoice === "cooperate" ? (ownChoice === "cooperate" ? 3 : 0)
      : (ownChoice === "cooperate" ? 5 : 1);
    appendTableRow(pairBody, [player.displayName, formatMove(opponentChoice), ownPoints, opponentPoints], player.playerId);
  }
}
