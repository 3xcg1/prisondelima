import { ValidationError } from "./errors.js";
import { validScoringRoster, DEFAULT_SCORING_MODE, ROOM_LIMITS } from "./room-model.js";

const CHOICES = new Set(["cooperate", "defect"]);
const TERMINAL_PHASES = new Set(["finished", "aborted"]);

function requireTime(now) {
  if (!Number.isFinite(now) || now < 0) {
    throw new ValidationError("Invalid server time.", "INVALID_MATCH_TIME");
  }
}

function requirePlayer(match, playerId) {
  const player = match.players.find((entry) => entry.playerId === playerId);
  if (!player) throw new ValidationError("You do not participate in this match.", "NOT_IN_MATCH");
  return player;
}

function requireRound(match, round) {
  if (!Number.isInteger(round) || round !== match.round) {
    throw new ValidationError("This request belongs to a different round.", "STALE_ROUND");
  }
}

function requirePhase(match, phase) {
  if (match.phase !== phase) {
    throw new ValidationError("This action is unavailable in the current match phase.", "INVALID_MATCH_PHASE");
  }
}

/** Create one shared, fixed-roster match. Time and orchestration belong to the server. */
export function createMatch({ matchId, players, settings, now = Date.now() }) {
  requireTime(now);
  if (typeof matchId !== "string" || !matchId || !Array.isArray(players) ||
      players.length < ROOM_LIMITS.MIN_PLAYERS_TO_START || players.length > ROOM_LIMITS.MAX_CONFIGURED_PLAYERS) {
    throw new ValidationError(`A match requires ${ROOM_LIMITS.MIN_PLAYERS_TO_START} through ${ROOM_LIMITS.MAX_CONFIGURED_PLAYERS} players and a match ID.`, "INVALID_MATCH");
  }
  const playerIds = new Set();
  for (const player of players) {
    if (!player || typeof player.playerId !== "string" || !player.playerId ||
        typeof player.displayName !== "string" || !player.displayName.trim() || playerIds.has(player.playerId)) {
      throw new ValidationError("The match roster is invalid.", "INVALID_MATCH");
    }
    playerIds.add(player.playerId);
  }
  const scoringMode = settings?.scoringMode === undefined ? DEFAULT_SCORING_MODE : settings.scoringMode;
  if (!settings || !validScoringRoster(players, scoringMode, settings.teams) || !(settings.rounds === null ||
      (Number.isInteger(settings.rounds) && settings.rounds >= 1 && settings.rounds <= 1000)) ||
      ![null, 30, 60, 90].includes(settings.turnTimerSeconds)) {
    throw new ValidationError("Invalid match settings.", "INVALID_MATCH_SETTING");
  }
  const match = {
    matchId,
    round: 1,
    phase: "choosing",
    revision: 1,
    settings: { scoringMode, rounds: settings.rounds, turnTimerSeconds: settings.turnTimerSeconds,
      ...(settings.teams ? { teams: settings.teams.map(team => [...team]) } : {}) },
    players: players.map(({ playerId, displayName }) => ({
      playerId, displayName, score: 0, roundsWon: 0, roundsTied: 0, roundsLost: 0,
      cooperateCount: 0, defectCount: 0, cooperationStreak: 0, defectionStreak: 0,
      longestCooperationStreak: 0, longestDefectionStreak: 0,
    })),
    choices: new Map(),
    choiceVersions: new Map(),
    acknowledged: new Set(),
    history: [],
    deadline: null,
    reason: null,
  };
  if (settings.turnTimerSeconds !== null) match.deadline = now + settings.turnTimerSeconds * 1000;
  return match;
}

/** Count only this roster's votes from the room's accepted choices.
 * A silent group has no move. Only the full room can declare No Decision.
 */
export function tallyVotes(players, choices) {
  let cooperate = 0;
  let defect = 0;
  for (const { playerId } of players) {
    const move = choices.get(playerId);
    if (move === "cooperate") cooperate += 1;
    if (move === "defect") defect += 1;
  }
  const submitted = cooperate + defect;
  return {
    votes: { cooperate, defect, abstain: players.length - submitted },
    move: submitted === 0 ? null : cooperate > defect ? "cooperate" : "defect",
  };
}

/** Sum the matrix by opponent count, excluding the player's own move. */
function pairwisePoints(players, choices, { cooperate, defect }) {
  const submitted = cooperate + defect;
  return Object.fromEntries(players.map(({ playerId }) => {
    if (submitted === 0) return [playerId, 0];
    const move = choices.get(playerId);
    if (!move || submitted === 1) return [playerId, null];
    const award = move === "cooperate" ? 3 * (cooperate - 1) : 5 * cooperate + defect - 1;
    return [playerId, award];
  }));
}

function teamPayoff(move, opponent) {
  if (!move || !opponent) return null;
  if (move === "cooperate") return opponent === "cooperate" ? 3 : 0;
  return opponent === "cooperate" ? 5 : 1;
}

function teamAwards(match, individual, empty) {
  const { teams, scoringMode } = match.settings;
  const results = teams.map(ids => tallyVotes(ids.map(playerId => ({ playerId })), match.choices));
  const points = new Map();
  for (const [index, ids] of teams.entries()) {
    const group = teamPayoff(results[index].move, results[1 - index].move);
    results[index].payoff = group;
    for (const id of ids) {
      const personal = individual[id];
      let award = group;
      if (scoringMode === "hybrid") {
        award = personal === null || group === null ? personal ?? group : (personal + group) / 2;
      }
      points.set(id, empty ? 0 : award);
    }
  }
  return { points: Object.fromEntries(points), teamResults: results, individual };
}

function resolveRound(match) {
  const { votes, move } = tallyVotes(match.players, match.choices);
  const outcome = move ?? "no_decision";
  const individual = pairwisePoints(match.players, match.choices, votes);
  const awards = match.settings.teams ? teamAwards(match, individual, !move) : { points: individual };
  const { points } = awards;
  const scores = Object.values(points).filter(Number.isFinite);
  const highestScore = Math.max(...scores);
  const leaderCount = scores.filter(score => score === highestScore).length;
  const timedOutPlayerIds = [];
  for (const player of match.players) {
    const choice = match.choices.get(player.playerId);
    if (!choice) timedOutPlayerIds.push(player.playerId);
    if (!move) continue;
    const award = points[player.playerId];
    if (award !== null) {
      player.score += award;
      if (award < highestScore) player.roundsLost += 1;
      else if (leaderCount === 1) player.roundsWon += 1;
      else player.roundsTied += 1;
    }
    if (!choice) continue;
    if (choice === "cooperate") {
      player.cooperateCount += 1;
      player.cooperationStreak += 1;
      player.defectionStreak = 0;
      player.longestCooperationStreak = Math.max(player.longestCooperationStreak, player.cooperationStreak);
    } else {
      player.defectCount += 1;
      player.defectionStreak += 1;
      player.cooperationStreak = 0;
      player.longestDefectionStreak = Math.max(player.longestDefectionStreak, player.defectionStreak);
    }
  }
  match.history.push({
    round: match.round,
    outcome,
    votes,
    choices: Object.fromEntries(match.choices),
    timedOutPlayerIds,
    ...awards,
    totals: Object.fromEntries(match.players.map(({ playerId, score }) => [playerId, score])),
  });
  match.deadline = null;
  match.phase = match.settings.rounds === match.round ? "finished" : "reveal";
  match.revision += 1;
}

/** Compare against the sender’s version so a delayed retry cannot replace a later edit. */
export function submitChoice(match, playerId, { round, choice, choiceVersion = 0 }, now = Date.now()) {
  requireTime(now);
  requirePlayer(match, playerId);
  requireRound(match, round);
  requirePhase(match, "choosing");
  if (!CHOICES.has(choice)) throw new ValidationError("Choose cooperate or defect.", "INVALID_CHOICE");
  if (match.deadline !== null && now >= match.deadline) {
    throw new ValidationError("The turn deadline has passed.", "TURN_EXPIRED");
  }
  if (choiceVersion !== (match.choiceVersions.get(playerId) ?? 0)) {
    throw new ValidationError("Your choice has changed. Check your current selection.", "STALE_CHOICE");
  }
  match.choices.set(playerId, choice);
  // Private edits advance only the sender's version. A shared counter would
  // disclose other submissions on the next acknowledgement or reconnect.
  match.choiceVersions.set(playerId, choiceVersion + 1);
  return match;
}

/** The room service authorizes the host before this transition. */
export function closeRound(match, { round }, now = Date.now()) {
  requireTime(now);
  requireRound(match, round);
  requirePhase(match, "choosing");
  if (match.deadline !== null && now >= match.deadline) {
    throw new ValidationError("The turn deadline has passed.", "TURN_EXPIRED");
  }
  if (match.choices.size !== match.players.length) {
    throw new ValidationError("Wait until all players have voted.", "VOTES_INCOMPLETE");
  }
  resolveRound(match);
  return match;
}

/** Resolve the accepted submissions without manufacturing votes on expiry. */
export function expireTurn(match, now = Date.now()) {
  requireTime(now);
  if (match.phase !== "choosing" || match.deadline === null || now < match.deadline) return match;
  resolveRound(match);
  return match;
}

/** All participants acknowledge the same reveal before a new shared round opens. */
export function acknowledgeRound(match, playerId, { round }, now = Date.now()) {
  requireTime(now);
  requirePlayer(match, playerId);
  requireRound(match, round);
  requirePhase(match, "reveal");
  if (match.acknowledged.has(playerId)) {
    throw new ValidationError("You already acknowledged this round.", "ROUND_ACKNOWLEDGED");
  }
  match.acknowledged.add(playerId);
  match.revision += 1;
  if (match.acknowledged.size === match.players.length) {
    match.round += 1;
    match.phase = "choosing";
    match.choices.clear();
    match.choiceVersions.clear();
    match.acknowledged.clear();
    match.deadline = match.settings.turnTimerSeconds === null ? null : now + match.settings.turnTimerSeconds * 1000;
  }
  return match;
}

/** Departures/expiry abort the fixed-roster match while retaining completed rounds. */
export function abortMatch(match, reason = "A participant left the match.") {
  if (TERMINAL_PHASES.has(match.phase)) return match;
  match.phase = "aborted";
  match.reason = reason;
  match.deadline = null;
  match.revision += 1;
  return match;
}

/** The server authorizes the host before ending an unlimited match at a reveal. */
export function endMatch(match, now = Date.now()) {
  requireTime(now);
  requirePhase(match, "reveal");
  if (match.settings.rounds !== null) {
    throw new ValidationError("Only unlimited matches can end between rounds.", "MATCH_NOT_UNLIMITED");
  }
  match.phase = "finished";
  match.reason = "The host ended the unlimited match after a completed round.";
  match.revision += 1;
  return match;
}

function competitionRanks(players) {
  return players.map((player) => {
    let rank = 1;
    for (const other of players) {
      if (other.score > player.score) rank += 1;
    }
    return rank;
  });
}

/** Use only during one synchronous publish, before the match changes. */
export function createPublishSerializer(match) {
  const ranks = competitionRanks(match.players);
  return (playerId, options) => projectMatch(match, playerId, options, ranks);
}

/** Project one player's view. Never serialize the private current-round choice map. */
export function serializeMatch(match, playerId, options = {}) {
  return projectMatch(match, playerId, options);
}

function projectMatch(match, playerId, { historyOffset = 0, hostPlayerId } = {}, ranks) {
  requirePlayer(match, playerId);
  const completedRounds = match.history.length;
  if (!Number.isInteger(historyOffset) || historyOffset < 0 || historyOffset > completedRounds) {
    throw new ValidationError("Invalid match history offset.", "INVALID_HISTORY_OFFSET");
  }
  ranks ??= competitionRanks(match.players);
  return {
    matchId: match.matchId,
    round: match.round,
    phase: match.phase,
    revision: match.revision,
    settings: structuredClone(match.settings),
    deadline: match.deadline,
    players: match.players.map((player, index) => ({
      playerId: player.playerId,
      displayName: player.displayName,
      ...(playerId === hostPlayerId || playerId === player.playerId
        ? { submitted: match.choices.has(player.playerId) } : {}),
      acknowledged: match.acknowledged.has(player.playerId),
      score: player.score,
      rank: ranks[index],
      roundsWon: player.roundsWon,
      roundsTied: player.roundsTied,
      roundsLost: player.roundsLost,
      cooperationRate: completedRounds === 0 ? 0 : player.cooperateCount / completedRounds,
      defectionRate: completedRounds === 0 ? 0 : player.defectCount / completedRounds,
      averageScore: completedRounds === 0 ? 0 : player.score / completedRounds,
      longestCooperationStreak: player.longestCooperationStreak,
      longestDefectionStreak: player.longestDefectionStreak,
    })),
    ownChoiceVersion: match.choiceVersions.get(playerId) ?? 0,
    ownChoice: match.choices.get(playerId) ?? null,
    historyOffset,
    completedRounds,
    history: match.history.slice(historyOffset).map((entry) => ({
      round: entry.round,
      outcome: entry.outcome,
      votes: { ...entry.votes },
      choices: { ...entry.choices },
      timedOutPlayerIds: [...entry.timedOutPlayerIds],
      ...(entry.teamResults ? {
        individual: { ...entry.individual },
        teamResults: structuredClone(entry.teamResults),
      } : {}),
      points: { ...entry.points },
      totals: { ...entry.totals },
    })),
    reason: match.reason,
  };
}
