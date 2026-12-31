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

export function renderStandings(body, match, playerId, host = false) {
  body.replaceChildren();
  const latest = match.history.at(-1);
  for (const player of [...match.players].sort((left, right) => left.rank - right.rank)) {
    let status = null;
    if (host || player.playerId === playerId) status = player.submitted ? "Submitted" : "Choosing";
    if (match.phase === "reveal" || match.phase === "finished") {
      const move = latest.choices[player.playerId];
      status = move ? formatMove(move) : "Abstained";
      if (match.phase === "reveal" && player.acknowledged) status += " · Ready";
    } else if (match.phase === "aborted") {
      status = "Match ended";
    }
    const points = latest?.points[player.playerId];
    const delta = points == null ? "—" : points > 0 ? `+${points}` : "0";
    appendTableRow(body, [player.rank, `${player.displayName}${player.playerId === playerId ? " (you)" : ""}`,
      status, delta, player.score, player.roundsWon, player.roundsTied, player.roundsLost], player.playerId);
    if (player.playerId === playerId) body.lastElementChild.classList.add("own-score");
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

export function renderRoundHistory(body, pairBody, match, roundNumber, playerId, result) {
  body.replaceChildren();
  pairBody.replaceChildren();
  const round = match.history.find((entry) => entry.round === roundNumber);
  result.textContent = "";
  if (!round) return;
  const { cooperate, defect, abstain } = round.votes;
  const label = round.outcome === "no_decision" ? "No Decision" : formatMove(round.outcome);
  const tie = cooperate > 0 && cooperate === defect ? " (tied vote)" : "";
  result.textContent = `Vote: ${label}${tie} · Cooperate ${cooperate} · Defect ${defect} · Abstentions ${abstain}`;
  if (round.teamResults) {
    const results = round.teamResults.map(({ move, payoff }, i) =>
      `Team ${i + 1}: ${move ? formatMove(move) : "No votes"} (${payoff ?? "—"})`);
    result.textContent += " · " + match.settings.scoringMode + " · " + results.join(" · ");
  }
  for (const player of match.players) {
    const opponentChoice = round.choices[player.playerId];
    const move = opponentChoice ? formatMove(opponentChoice) : "Abstained";
    appendTableRow(body, [player.displayName, move,
      round.points[player.playerId], round.totals[player.playerId]], player.playerId);
    if (player.playerId === playerId) continue;
    // The authoritative round total above comes from the server. This breakdown
    // explains the fixed payoff matrix using choices already publicly revealed.
    const ownChoice = round.choices[playerId];
    if (!ownChoice || !opponentChoice) {
      appendTableRow(pairBody, [player.displayName, move, null, null], player.playerId);
      continue;
    }
    const ownPoints = ownChoice === "cooperate" ? (opponentChoice === "cooperate" ? 3 : 0)
      : (opponentChoice === "cooperate" ? 5 : 1);
    const opponentPoints = opponentChoice === "cooperate" ? (ownChoice === "cooperate" ? 3 : 0)
      : (ownChoice === "cooperate" ? 5 : 1);
    appendTableRow(pairBody, [player.displayName, formatMove(opponentChoice), ownPoints, opponentPoints], player.playerId);
  }
}
