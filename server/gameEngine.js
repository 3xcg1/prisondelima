import { ValidationError } from "./errors.js";
import { ROOM_LIMITS } from "./room-model.js";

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
  if (!settings || !(settings.rounds === null ||
      (Number.isInteger(settings.rounds) && settings.rounds >= 1 && settings.rounds <= 1000)) ||
      ![null, 30, 60, 90].includes(settings.turnTimerSeconds)) {
    throw new ValidationError("Invalid match settings.", "INVALID_MATCH_SETTING");
  }
  const match = {
    matchId,
    round: 1,
    phase: "choosing",
    revision: 1,
    settings: { rounds: settings.rounds, turnTimerSeconds: settings.turnTimerSeconds },
    players: players.map(({ playerId, displayName }) => ({
      playerId, displayName, score: 0, roundsWon: 0, roundsTied: 0, roundsLost: 0,
      cooperateCount: 0, defectCount: 0, cooperationStreak: 0, defectionStreak: 0,
      longestCooperationStreak: 0, longestDefectionStreak: 0,
    })),
    choices: new Map(),
    acknowledged: new Set(),
    history: [],
    deadline: null,
    pausedPhase: null,
    remainingTurnMs: null,
    reason: null,
  };
  if (settings.turnTimerSeconds !== null) match.deadline = now + settings.turnTimerSeconds * 1000;
  return match;
}

function roundPoints(match) {
  const points = Object.fromEntries(match.players.map(({ playerId }) => [playerId, 0]));
  for (let first = 0; first < match.players.length; first += 1) {
    const firstId = match.players[first].playerId;
    const firstChoice = match.choices.get(firstId);
    for (let second = first + 1; second < match.players.length; second += 1) {
      const secondId = match.players[second].playerId;
      const secondChoice = match.choices.get(secondId);
      if (firstChoice === secondChoice) {
        const payoff = firstChoice === "cooperate" ? 3 : 1;
        points[firstId] += payoff;
        points[secondId] += payoff;
      } else if (firstChoice === "defect") {
        points[firstId] += 5;
      } else {
        points[secondId] += 5;
      }
    }
  }
  return points;
}

function resolveRound(match, timedOutPlayerIds = []) {
  const points = roundPoints(match);
  const highestScore = Math.max(...Object.values(points));
  const leaderCount = Object.values(points).filter((score) => score === highestScore).length;
  for (const player of match.players) {
    const choice = match.choices.get(player.playerId);
    player.score += points[player.playerId];
    if (points[player.playerId] < highestScore) player.roundsLost += 1;
    else if (leaderCount === 1) player.roundsWon += 1;
    else player.roundsTied += 1;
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
    choices: Object.fromEntries(match.choices),
    timedOutPlayerIds: [...timedOutPlayerIds],
    points,
    totals: Object.fromEntries(match.players.map(({ playerId, score }) => [playerId, score])),
  });
  match.deadline = null;
  match.phase = match.settings.rounds === match.round ? "finished" : "reveal";
  match.revision += 1;
}

/** Lock one player's choice. Only the final required submission reveals the round. */
export function submitChoice(match, playerId, { round, choice }, now = Date.now()) {
  requireTime(now);
  requirePlayer(match, playerId);
  requireRound(match, round);
  requirePhase(match, "choosing");
  if (!CHOICES.has(choice)) throw new ValidationError("Choose cooperate or defect.", "INVALID_CHOICE");
  if (match.deadline !== null && now >= match.deadline) {
    throw new ValidationError("The turn deadline has passed.", "TURN_EXPIRED");
  }
  if (match.choices.has(playerId)) throw new ValidationError("Your choice is already locked.", "CHOICE_LOCKED");
  match.choices.set(playerId, choice);
  match.revision += 1;
  if (match.choices.size === match.players.length) resolveRound(match);
  return match;
}

/** Apply the disclosed timeout choice once. Early and stale callbacks cannot change state. */
export function expireTurn(match, now = Date.now()) {
  requireTime(now);
  if (match.phase !== "choosing" || match.deadline === null || now < match.deadline) return match;
  const timedOutPlayerIds = [];
  for (const { playerId } of match.players) {
    if (!match.choices.has(playerId)) {
      match.choices.set(playerId, "defect");
      timedOutPlayerIds.push(playerId);
    }
  }
  resolveRound(match, timedOutPlayerIds);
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
    match.acknowledged.clear();
    match.deadline = match.settings.turnTimerSeconds === null ? null : now + match.settings.turnTimerSeconds * 1000;
  }
  return match;
}

/** Preserve the whole match and remaining turn time during temporary network loss. */
export function pauseMatch(match, now = Date.now()) {
  requireTime(now);
  if (TERMINAL_PHASES.has(match.phase) || match.phase === "paused") return match;
  // A deadline reached before the disconnect still resolves under the existing timer policy.
  expireTurn(match, now);
  if (TERMINAL_PHASES.has(match.phase)) return match;
  match.pausedPhase = match.phase;
  match.remainingTurnMs = match.deadline === null ? null : Math.max(0, match.deadline - now);
  match.deadline = null;
  match.phase = "paused";
  match.revision += 1;
  return match;
}

export function resumeMatch(match, now = Date.now()) {
  requireTime(now);
  if (match.phase !== "paused") return match;
  match.phase = match.pausedPhase;
  match.deadline = match.remainingTurnMs === null ? null : now + match.remainingTurnMs;
  match.pausedPhase = null;
  match.remainingTurnMs = null;
  match.revision += 1;
  return match;
}

/** Departures/expiry abort the fixed-roster match while retaining completed rounds. */
export function abortMatch(match, reason = "A participant left the match.") {
  if (TERMINAL_PHASES.has(match.phase)) return match;
  match.phase = "aborted";
  match.reason = reason;
  match.deadline = null;
  match.pausedPhase = null;
  match.remainingTurnMs = null;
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

function projectMatch(match, playerId, { historyOffset = 0 } = {}, ranks) {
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
    settings: { ...match.settings },
    deadline: match.deadline,
    players: match.players.map((player, index) => ({
      playerId: player.playerId,
      displayName: player.displayName,
      submitted: match.choices.has(player.playerId),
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
    ownChoice: match.choices.get(playerId) ?? null,
    historyOffset,
    completedRounds,
    history: match.history.slice(historyOffset).map((entry) => ({
      round: entry.round,
      choices: { ...entry.choices },
      timedOutPlayerIds: [...entry.timedOutPlayerIds],
      points: { ...entry.points },
      totals: { ...entry.totals },
    })),
    reason: match.reason,
  };
}
