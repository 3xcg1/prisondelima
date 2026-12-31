import assert from "node:assert/strict";
import test from "node:test";
import {
  abortMatch, acknowledgeRound, closeRound, createMatch, createPublishSerializer, endMatch, expireTurn,
  serializeMatch, submitChoice, tallyVotes,
} from "../server/gameEngine.js";

function matchWith(count = 3, settings = {}) {
  return createMatch({
    matchId: "match-1",
    players: Array.from({ length: count }, (_, index) => ({ playerId: `p${index}`, displayName: `Player ${index}` })),
    settings: { rounds: 5, turnTimerSeconds: null, ...settings },
    now: 1000,
  });
}

function chooseAll(match, choices, now = 1001) {
  for (const [index, choice] of choices.entries()) {
    submitChoice(match, `p${index}`, { round: match.round, choice }, now);
  }
  if (choices.length === match.players.length) closeRound(match, { round: match.round }, now);
}

function acknowledgeAll(match, now = 1002) {
  const round = match.round;
  for (const player of match.players) acknowledgeRound(match, player.playerId, { round }, now);
}

test("vote counts and individual awards agree with an independent pair matrix through 60 players", () => {
  const matrix = { cooperate: { cooperate: 3, defect: 0 }, defect: { cooperate: 5, defect: 1 } };
  for (const count of [...Array.from({ length: 19 }, (_, i) => i + 2), 32, 40, 60]) {
    for (let submitted = 0; submitted <= count; submitted += 1) {
      for (let cooperators = 0; cooperators <= submitted; cooperators += 1) {
        const match = matchWith(count, { rounds: 1, turnTimerSeconds: 30 });
        const moves = Array.from({ length: submitted }, (_, i) => i < cooperators ? "cooperate" : "defect");
        chooseAll(match, moves);
        expireTurn(match, 31000);
        const [entry] = match.history;
        const balance = moves.reduce((sum, move) => sum + (move === "cooperate" ? 1 : -1), 0);
        assert.equal(entry.outcome, !submitted ? "no_decision" : balance > 0 ? "cooperate" : "defect");
        assert.deepEqual(entry.votes, { cooperate: cooperators, defect: submitted - cooperators, abstain: count - submitted });
        for (const [i, player] of match.players.entries()) {
          const opponents = moves.filter((_, j) => i !== j);
          let award = null;
          if (!submitted) award = 0;
          else if (moves[i] && opponents.length) {
            award = opponents.reduce((sum, other) => sum + matrix[moves[i]][other], 0);
          }
          assert.equal(entry.points[player.playerId], award);
          assert.equal(player.score, award ?? 0);
        }
      }
    }
  }
});

test("two players resolve a single pair", () => {
  const match = matchWith(2);
  chooseAll(match, ["cooperate", "defect"]);
  assert.deepEqual(match.history[0].points, { p0: 0, p1: 5 });
});

test("pairwise history preserves an earned zero and adds each round once by player ID", () => {
  const match = matchWith(3, { rounds: 2 });
  chooseAll(match, ["cooperate", "cooperate", "defect"]);
  acknowledgeAll(match);
  chooseAll(match, ["cooperate", "defect", "defect"], 1003);

  assert.equal(match.phase, "finished");
  assert.deepEqual(match.history.map(({ points, totals }) => ({ points, totals })), [
    { points: { p0: 3, p1: 3, p2: 10 }, totals: { p0: 3, p1: 3, p2: 10 } },
    { points: { p0: 0, p1: 6, p2: 6 }, totals: { p0: 3, p1: 9, p2: 16 } },
  ]);
  for (const player of match.players) {
    assert.equal(player.score, match.history[1].totals[player.playerId]);
  }
});

test("three mixed choices award 3,3,10 and twenty mixed choices award 54 to cooperators and 95 to defector", () => {
  const three = matchWith();
  chooseAll(three, ["cooperate", "cooperate", "defect"]);
  assert.deepEqual(three.history[0].points, { p0: 3, p1: 3, p2: 10 });
  const twenty = matchWith(20);
  chooseAll(twenty, [...Array(19).fill("cooperate"), "defect"]);
  assert.equal(twenty.history[0].points.p0, 54);
  assert.equal(twenty.history[0].points.p19, 95);
});

test("pairwise scoring supports the configured maximum and larger capacity probes", () => {
  for (const count of [32, 40, 60]) {
    const match = matchWith(count, { rounds: 1 });
    chooseAll(match, Array(count).fill("cooperate"));
    assert.equal(match.phase, "finished");
    assert.ok(match.players.every(player => player.score === 3 * (count - 1)));
  }
});

test("nineteen submissions do not reveal and snapshots expose only the recipient's choice", () => {
  const match = matchWith(20);
  for (let index = 0; index < 19; index += 1) {
    submitChoice(match, `p${index}`, { round: 1, choice: index % 2 ? "cooperate" : "defect" }, 1001);
  }
  const waiting = serializeMatch(match, "p19");
  assert.equal(match.phase, "choosing");
  assert.equal(waiting.history.length, 0);
  assert.equal(waiting.ownChoice, null);
  assert.deepEqual(waiting.players.filter(p => Object.hasOwn(p, "submitted")).map(p => p.playerId), ["p19"]);
  assert.equal(waiting.players[19].submitted, false);
  const host = serializeMatch(match, "p0", { hostPlayerId: "p0" });
  assert.equal(host.players.filter(p => p.submitted).length, 19);
  assert.equal(JSON.stringify(waiting).includes('"cooperate"'), false);
  assert.equal(JSON.stringify(waiting).includes('"defect"'), false);
  assert.equal(serializeMatch(match, "p0").ownChoice, "defect");
  assert.throws(() => serializeMatch(match, "outsider"), { code: "NOT_IN_MATCH" });
  submitChoice(match, "p19", { round: 1, choice: "cooperate" }, 1001);
  assert.equal(match.phase, "choosing");
  closeRound(match, { round: 1 }, 1002);
  assert.equal(match.phase, "reveal");
  assert.equal(serializeMatch(match, "p19").history[0].choices.p0, "defect");
});

test("invalid, duplicate, forged, stale and wrong-phase choices leave accepted state intact", () => {
  const match = matchWith();
  submitChoice(match, "p0", { round: 1, choice: "cooperate" }, 1001);
  const before = serializeMatch(match, "p0");
  assert.throws(() => submitChoice(match, "p0", { round: 1, choice: "defect" }, 1001), { code: "STALE_CHOICE" });
  assert.throws(() => submitChoice(match, "p1", { round: 1, choice: "bogus" }, 1001), { code: "INVALID_CHOICE" });
  assert.throws(() => submitChoice(match, "p1", { round: 2, choice: "defect" }, 1001), { code: "STALE_ROUND" });
  assert.throws(() => submitChoice(match, "outsider", { round: 1, choice: "defect" }, 1001), { code: "NOT_IN_MATCH" });
  assert.deepEqual(serializeMatch(match, "p0"), before);
  submitChoice(match, "p1", { round: 1, choice: "defect" }, 1001);
  submitChoice(match, "p2", { round: 1, choice: "defect" }, 1001);
  closeRound(match, { round: 1 }, 1002);
  assert.throws(() => submitChoice(match, "p2", { round: 1, choice: "defect" }, 1001), { code: "INVALID_MATCH_PHASE" });
  assert.equal(match.history.length, 1);
});

test("deadline leaves missing moves as abstentions, rejects boundary submissions and resolves once", () => {
  for (const timer of [30, 60, 90]) {
    const match = matchWith(3, { turnTimerSeconds: timer });
    const deadline = 1000 + timer * 1000;
    submitChoice(match, "p0", { round: 1, choice: "cooperate" }, deadline - 1);
    expireTurn(match, deadline - 1);
    assert.equal(match.phase, "choosing");
    assert.throws(() => submitChoice(match, "p1", { round: 1, choice: "cooperate" }, deadline), { code: "TURN_EXPIRED" });
    expireTurn(match, deadline);
    const before = serializeMatch(match, "p0");
    expireTurn(match, deadline + 1);
    assert.deepEqual(serializeMatch(match, "p0"), before);
    assert.deepEqual(match.history[0].timedOutPlayerIds, ["p1", "p2"]);
    assert.deepEqual(match.history[0].points, { p0: null, p1: null, p2: null });
    assert.deepEqual(match.history[0].choices, { p0: "cooperate" });
    assert.deepEqual(match.history[0].votes, { cooperate: 1, defect: 0, abstain: 2 });
    assert.equal(match.history[0].outcome, "cooperate");
    assert.ok(match.players.every(p => !p.defectCount && !p.roundsTied && !p.roundsWon));
  }
});

test("full participation stays editable until the original deadline and stale retries cannot overwrite", () => {
  const match = matchWith(2, { turnTimerSeconds: 30 });
  const round = 1;
  const deadline = match.deadline;
  submitChoice(match, "p0", { round, choice: "cooperate" }, 1001);
  assert.throws(() => closeRound(match, { round }, 1002), { code: "VOTES_INCOMPLETE" });
  submitChoice(match, "p1", { round, choice: "cooperate" }, 1003);
  submitChoice(match, "p0", { round, choice: "defect", choiceVersion: 1 }, deadline - 1);
  assert.equal(match.deadline, deadline);
  assert.equal(match.phase, "choosing");
  assert.equal(match.history.length, 0);
  assert.equal(serializeMatch(match, "p0").ownChoiceVersion, 2);
  assert.equal(serializeMatch(match, "p1").ownChoiceVersion, 1);
  assert.throws(() => submitChoice(match, "p0", { round, choice: "cooperate", choiceVersion: 1 }, deadline - 1), { code: "STALE_CHOICE" });
  assert.throws(() => closeRound(match, { round }, deadline), { code: "TURN_EXPIRED" });
  expireTurn(match, deadline);
  assert.throws(() => closeRound(match, { round }, deadline + 1), { code: "INVALID_MATCH_PHASE" });
  assert.deepEqual(match.history[0].points, { p0: 5, p1: 0 });
  assert.deepEqual(match.history[0].timedOutPlayerIds, []);
  acknowledgeAll(match, deadline + 2);
  assert.equal(serializeMatch(match, "p0").ownChoiceVersion, 0);
  assert.throws(() => closeRound(match, { round }, deadline + 3), { code: "STALE_ROUND" });
});

test("early host closure before deadline makes an old timer callback harmless", () => {
  const match = matchWith(3, { turnTimerSeconds: 30 });
  chooseAll(match, ["cooperate", "cooperate", "cooperate"], 30_999);
  expireTurn(match, 31_000);
  assert.equal(match.history.length, 1);
  assert.deepEqual(match.history[0].timedOutPlayerIds, []);
});

test("a deadline with no submissions completes one final round for all twenty participants", () => {
  const match = matchWith(20, { rounds: 1, turnTimerSeconds: 30 });
  expireTurn(match, 31_000);
  assert.equal(match.phase, "finished");
  assert.equal(match.history.length, 1);
  assert.equal(match.history[0].timedOutPlayerIds.length, 20);
  assert.equal(match.history[0].outcome, "no_decision");
  assert.deepEqual(match.history[0].votes, { cooperate: 0, defect: 0, abstain: 20 });
  assert.deepEqual(match.history[0].choices, {});
  assert.deepEqual(Object.values(match.history[0].points), Array(20).fill(0));
  assert.ok(match.players.every(p => !p.roundsTied && !p.roundsWon && !p.roundsLost && !p.defectCount));
  assert.equal(serializeMatch(match, "p0").players.every((player) => player.rank === 1), true);
  const revision = match.revision;
  abortMatch(match, "Late cleanup");
  expireTurn(match, 40_000);
  assert.equal(match.phase, "finished");
  assert.equal(match.revision, revision);
});

test("only final votes count and only submitted pairs score, including an earned zero", () => {
  const match = matchWith(3, { turnTimerSeconds: 30 });
  submitChoice(match, "p0", { round: 1, choice: "cooperate" }, 1001);
  submitChoice(match, "p1", { round: 1, choice: "cooperate" }, 1002);
  submitChoice(match, "p1", { round: 1, choice: "defect", choiceVersion: 1 }, 1003);
  const hidden = serializeMatch(match, "p2");
  assert.equal(hidden.history.length, 0);
  assert.equal("votes" in hidden, false);
  expireTurn(match, match.deadline);
  const [round] = serializeMatch(match, "p2").history;
  assert.equal(round.outcome, "defect");
  assert.deepEqual(round.votes, { cooperate: 1, defect: 1, abstain: 1 });
  assert.deepEqual(round.choices, { p0: "cooperate", p1: "defect" });
  assert.deepEqual(round.points, { p0: 0, p1: 5, p2: null });
  assert.deepEqual(round.totals, { p0: 0, p1: 5, p2: 0 });
  assert.equal(match.players[2].roundsLost, 0);
  round.votes.defect = 100;
  assert.equal(match.history[0].votes.defect, 1);
});

test("No Decision preserves prior scores, ranks and round records through reveal and final expiry", () => {
  const match = matchWith(3, { rounds: 3, turnTimerSeconds: 30 });
  chooseAll(match, ["cooperate", "cooperate", "defect"]);
  const standings = () => serializeMatch(match, "p0").players.map(
    ({ score, rank, roundsWon, roundsTied, roundsLost }) => [score, rank, roundsWon, roundsTied, roundsLost]);
  const initial = standings();
  const records = structuredClone(match.players);
  for (const round of [2, 3]) {
    acknowledgeAll(match, round * 40_000);
    expireTurn(match, match.deadline);
    assert.equal(match.phase, round === 3 ? "finished" : "reveal");
    assert.deepEqual(standings(), initial);
    assert.deepEqual(match.players, records);
    const delta = serializeMatch(match, "p1", { historyOffset: round - 1 });
    assert.equal(delta.completedRounds, round);
    assert.equal(delta.history[0].outcome, "no_decision");
    assert.deepEqual(delta.history[0].points, { p0: 0, p1: 0, p2: 0 });
    assert.deepEqual(delta.history[0].totals, { p0: 3, p1: 3, p2: 10 });
    assert.deepEqual(delta.history, serializeMatch(match, "p2").history.slice(round - 1));
  }
});

test("no-timer mode waits for every required choice regardless of elapsed time", () => {
  const match = matchWith();
  submitChoice(match, "p0", { round: 1, choice: "cooperate" }, 1001);
  expireTurn(match, 1_000_000_000);
  assert.equal(match.phase, "choosing");
  assert.equal(match.history.length, 0);
});

test("all players acknowledge once before one shared round opens and stale acknowledgments fail", () => {
  const match = matchWith(3, { turnTimerSeconds: 30 });
  chooseAll(match, ["cooperate", "cooperate", "defect"]);
  acknowledgeRound(match, "p0", { round: 1 }, 2000);
  assert.throws(() => acknowledgeRound(match, "p0", { round: 1 }, 2000), { code: "ROUND_ACKNOWLEDGED" });
  acknowledgeRound(match, "p1", { round: 1 }, 2000);
  assert.equal(match.round, 1);
  acknowledgeRound(match, "p2", { round: 1 }, 2000);
  assert.equal(match.round, 2);
  assert.equal(match.phase, "choosing");
  assert.equal(match.deadline, 32_000);
  assert.equal(serializeMatch(match, "p0").ownChoice, null);
  assert.equal(match.acknowledged.size, 0);
  assert.throws(() => acknowledgeRound(match, "p0", { round: 1 }, 2001), { code: "STALE_ROUND" });
});

test("recovery snapshots retain the deadline and private edit version, then the locked result", () => {
  const match = matchWith(2, { turnTimerSeconds: 30 });
  submitChoice(match, "p0", { round: 1, choice: "cooperate" }, 2000);
  const recovered = serializeMatch(match, "p0");
  assert.equal(recovered.deadline, 31000);
  submitChoice(match, "p0", { round: 1, choice: "defect", choiceVersion: recovered.ownChoiceVersion }, 30999);
  expireTurn(match, recovered.deadline);
  assert.equal(serializeMatch(match, "p0").history[0].choices.p0, "defect");
  acknowledgeAll(match, 32000);
  const later = serializeMatch(match, "p0");
  assert.equal(later.round, 2);
  assert.equal(later.ownChoice, null);
  assert.equal(later.deadline, 62000);
  assert.equal(later.history[0].choices.p0, "defect");
});

test("final standings include all participants, equal ranks, rates and streaks", () => {
  const match = matchWith(3, { rounds: 2 });
  chooseAll(match, ["cooperate", "cooperate", "defect"]);
  acknowledgeAll(match);
  chooseAll(match, ["defect", "defect", "cooperate"]);
  const snapshot = serializeMatch(match, "p0");
  assert.equal(snapshot.phase, "finished");
  assert.deepEqual(snapshot.players.map(({ score, rank }) => ({ score, rank })), [
    { score: 9, rank: 2 }, { score: 9, rank: 2 }, { score: 10, rank: 1 },
  ]);
  assert.equal(snapshot.players[0].cooperationRate, 0.5);
  assert.equal(snapshot.players[0].defectionRate, 0.5);
  assert.equal(snapshot.players[0].averageScore, 4.5);
  assert.equal(snapshot.players[0].roundsTied, 1);
  assert.equal(snapshot.players[0].roundsLost, 1);
  assert.equal(snapshot.players[2].roundsWon, 1);
  assert.equal(snapshot.players[2].longestDefectionStreak, 1);
  assert.throws(() => acknowledgeRound(match, "p0", { round: 2 }), { code: "INVALID_MATCH_PHASE" });
});

test("one-round and 1000-round matches finish at the exact configured boundary", () => {
  for (const rounds of [1, 1000]) {
    const match = matchWith(3, { rounds });
    for (let round = 1; round <= rounds; round += 1) {
      chooseAll(match, ["cooperate", "cooperate", "cooperate"]);
      if (round < rounds) acknowledgeAll(match);
    }
    assert.equal(match.phase, "finished");
    assert.equal(match.history.length, rounds);
    assert.equal(match.players[0].score, rounds * 6);
    assert.equal(match.players[0].longestCooperationStreak, rounds);
  }
});

test("unlimited matches terminate only after a completed reveal", () => {
  const match = matchWith(3, { rounds: null });
  assert.throws(() => endMatch(match), { code: "INVALID_MATCH_PHASE" });
  chooseAll(match, ["cooperate", "defect", "defect"]);
  endMatch(match, 1002);
  assert.equal(match.phase, "finished");
  assert.equal(match.history.length, 1);
  const finite = matchWith();
  chooseAll(finite, ["defect", "defect", "defect"]);
  assert.throws(() => endMatch(finite), { code: "MATCH_NOT_UNLIMITED" });
});

test("abort retains completed history and is idempotent without revealing an incomplete round", () => {
  const match = matchWith();
  chooseAll(match, ["defect", "defect", "defect"]);
  acknowledgeAll(match);
  submitChoice(match, "p0", { round: 2, choice: "cooperate" }, 1003);
  abortMatch(match, "A participant left.");
  const snapshot = serializeMatch(match, "p1");
  abortMatch(match, "Another reason.");
  assert.equal(snapshot.phase, "aborted");
  assert.equal(snapshot.reason, "A participant left.");
  assert.equal(snapshot.history.length, 1);
  assert.equal(snapshot.ownChoice, null);
  assert.deepEqual(serializeMatch(match, "p1"), snapshot);
  assert.deepEqual(snapshot.history[0].votes, { cooperate: 0, defect: 3, abstain: 0 });
  assert.equal(JSON.stringify(snapshot).includes(':"cooperate"'), false);
});

test("snapshots and caller-owned input cannot mutate authoritative state", () => {
  const players = [0, 1, 2].map((index) => ({ playerId: `p${index}`, displayName: `Name ${index}` }));
  const settings = { rounds: 1, turnTimerSeconds: null };
  const match = createMatch({ matchId: "match", players, settings, now: 1000 });
  players[0].displayName = "Changed";
  settings.rounds = 1000;
  chooseAll(match, ["cooperate", "cooperate", "defect"]);
  const snapshot = serializeMatch(match, "p0");
  snapshot.history[0].choices.p1 = "defect";
  snapshot.history[0].points.p2 = -1;
  snapshot.history[0].totals.p2 = -1;
  snapshot.history[0].timedOutPlayerIds.push("p0");
  snapshot.players[0].score = -1;
  snapshot.settings.rounds = 1000;
  const fresh = serializeMatch(match, "p0");
  assert.equal(fresh.players[0].displayName, "Name 0");
  assert.equal(fresh.history[0].choices.p1, "cooperate");
  assert.equal(fresh.history[0].points.p2, 10);
  assert.equal(fresh.history[0].totals.p2, 10);
  assert.deepEqual(fresh.history[0].timedOutPlayerIds, []);
  assert.equal(fresh.settings.rounds, 1);
});

test("incremental history preserves complete totals, metrics and private current choice", () => {
  const match = matchWith();
  for (const choices of [
    ["cooperate", "cooperate", "defect"],
    ["defect", "defect", "cooperate"],
    ["cooperate", "cooperate", "cooperate"],
  ]) {
    chooseAll(match, choices);
    acknowledgeAll(match);
  }
  submitChoice(match, "p0", { round: 4, choice: "cooperate" }, 1003);
  const full = serializeMatch(match, "p0");
  const delta = serializeMatch(match, "p0", { historyOffset: 2 });
  assert.equal(full.historyOffset, 0);
  assert.equal(full.history.length, 3);
  assert.equal(delta.historyOffset, 2);
  assert.equal(delta.completedRounds, 3);
  assert.deepEqual(delta.history, full.history.slice(2));
  assert.deepEqual(delta.players, full.players);
  assert.deepEqual(delta.players.map(({ score }) => score), [15, 15, 16]);
  assert.equal(delta.players[0].cooperationRate, 2 / 3);
  assert.equal(delta.players[0].averageScore, 5);
  assert.equal(delta.ownChoice, "cooperate");
  assert.equal(delta.round, 4);
  assert.equal(delta.phase, "choosing");
  const unchangedHistory = serializeMatch(match, "p0", { historyOffset: 3 });
  assert.deepEqual(unchangedHistory.history, []);
  assert.deepEqual(unchangedHistory.players, full.players);
  delta.history[0].points.p0 = -1;
  assert.equal(match.history[2].points.p0, 6);
  assert.equal(serializeMatch(match, "p1", { historyOffset: 3 }).ownChoice, null);
});

test("history offsets reject invalid ranges and skip copying previously delivered rounds", () => {
  const match = matchWith();
  for (let round = 1; round <= 3; round += 1) {
    chooseAll(match, ["cooperate", "defect", "defect"]);
    acknowledgeAll(match);
  }
  for (const historyOffset of [-1, 0.5, 4, NaN, "2"]) {
    assert.throws(() => serializeMatch(match, "p0", { historyOffset }), { code: "INVALID_HISTORY_OFFSET" });
  }
  Object.defineProperty(match.history, 0, {
    get() { throw new Error("Previously delivered history must not be copied again."); },
    configurable: true,
  });
  const delta = serializeMatch(match, "p0", { historyOffset: 2 });
  assert.equal(delta.history.length, 1);
  assert.equal(delta.history[0].round, 3);
  assert.equal(delta.players[0].averageScore, 0);
  assert.deepEqual(serializeMatch(match, "p0", { historyOffset: 3 }).history, []);
});

test("invalid roster, settings and server clock are rejected", () => {
  assert.throws(() => matchWith(1), { code: "INVALID_MATCH" });
  assert.throws(() => matchWith(61), { code: "INVALID_MATCH" });
  assert.throws(() => matchWith(3, { rounds: 0 }), { code: "INVALID_MATCH_SETTING" });
  assert.throws(() => matchWith(3, { turnTimerSeconds: 1 }), { code: "INVALID_MATCH_SETTING" });
  assert.throws(() => expireTurn(matchWith(), NaN), { code: "INVALID_MATCH_TIME" });
});

test("publish shares competition ranks while keeping choices and history per recipient", () => {
  const match = matchWith(4);
  const ranks = (view) => view.players.map((player) => player.rank);
  assert.deepEqual(ranks(createPublishSerializer(match)("p0")), [1, 1, 1, 1]);
  chooseAll(match, ["cooperate", "defect", "defect", "cooperate"]);
  acknowledgeAll(match);
  chooseAll(match, ["defect", "cooperate"], 1003);

  const serializeFor = createPublishSerializer(match);
  const first = serializeFor("p0", { historyOffset: 1 });
  const second = serializeFor("p1");
  assert.deepEqual(ranks(first), [3, 1, 1, 3]);
  assert.deepEqual(first, serializeMatch(match, "p0", { historyOffset: 1 }));
  assert.deepEqual(second, serializeMatch(match, "p1"));
  assert.equal(first.ownChoice, "defect");
  assert.equal(second.ownChoice, "cooperate");
  assert.equal(serializeFor("p2").ownChoice, null);
  assert.equal(first.history.length, 0);
  assert.equal(second.history.length, 1);
  first.players[0].rank = 99;
  assert.equal(second.players[0].rank, 3);
  assert.throws(() => serializeFor("unknown"));
});

test("a silent group's missing move is distinct from a tied vote and a silent room", () => {
  const { players } = matchWith(4);
  const choices = new Map([["p2", "cooperate"], ["p3", "defect"]]);
  assert.deepEqual(tallyVotes(players.slice(0, 2), choices), {
    votes: { cooperate: 0, defect: 0, abstain: 2 }, move: null,
  });
  assert.deepEqual(tallyVotes(players.slice(2), choices), {
    votes: { cooperate: 1, defect: 1, abstain: 0 }, move: "defect",
  });
  assert.deepEqual(tallyVotes(players, choices), {
    votes: { cooperate: 1, defect: 1, abstain: 2 }, move: "defect",
  });
  choices.delete("p3");
  assert.equal(tallyVotes(players.slice(2), choices).move, "cooperate");
  assert.equal(tallyVotes(players, choices).move, "cooperate");
});

test("match creation never substitutes pairwise awards for another requested mode", () => {
  assert.equal(matchWith().settings.scoringMode, "pairwise");
  for (const scoringMode of ["collective", "hybrid", null, "unknown"]) {
    assert.throws(() => matchWith(3, { scoringMode }), { code: "INVALID_MATCH_SETTING" });
  }
});

function teamRound(scoringMode, moves) {
  const match = matchWith(4, { scoringMode, teams: [["p0", "p1"], ["p2", "p3"]], turnTimerSeconds: 30 });
  moves.forEach((choice, i) => {
    if (choice) submitChoice(match, "p" + i, { round: 1, choice }, 1001);
  });
  expireTurn(match, match.deadline);
  return match;
}

test("each member gets the entire matrix payout including abstainers and minority voters", () => {
  const C = "cooperate", D = "defect";
  for (const [moves, expected] of [
    [[C, C, C, C], [3, 3, 3, 3]],
    [[C, null, D, D], [0, 0, 5, 5]],
    [[D, C, C, null], [5, 5, 0, 0]],
    [[C, D, D, null], [1, 1, 1, 1]],
    [[C, D, null, null], [null, null, null, null]],
  ]) {
    const match = teamRound("collective", moves);
    assert.deepEqual(Object.values(match.history[0].points), expected);
    assert.deepEqual(match.players.map(p => p.score), expected.map(n => n ?? 0));
  }
});

test("hybrid preserves half points, real zeros, full available components and absent scores", () => {
  const C = "cooperate", D = "defect";
  for (const [moves, expected] of [
    [[D, C, C, C], [10, 5.5, 3, 3]],
    [[D, null, C, null], [5, 5, 0, 0]],
    [[C, D, null, null], [0, 5, null, null]],
    [[C, null, null, null], [null, null, null, null]],
  ]) {
    const match = teamRound("hybrid", moves);
    assert.deepEqual(Object.values(match.history[0].points), expected);
    assert.deepEqual(match.players.map(p => p.score), expected.map(n => n ?? 0));
  }
});

test("No Decision preserves prior team scores and ranks in both modes", () => {
  for (const mode of ["collective", "hybrid"]) {
    const match = teamRound(mode, ["defect", "cooperate", "cooperate", "cooperate"]);
    const before = structuredClone(match.players);
    for (const p of match.players) acknowledgeRound(match, p.playerId, { round: 1 }, 32000);
    expireTurn(match, match.deadline);
    assert.equal(match.history[1].outcome, "no_decision");
    assert.deepEqual(Object.values(match.history[1].points), [0, 0, 0, 0]);
    assert.deepEqual(match.players, before);
  }
});

test("team awards accumulate once across rounds at 2, 3 and 20 players and survive history recovery", () => {
  for (const count of [2, 3, 20]) {
    const ids = Array.from({ length: count }, (_, i) => "p" + i);
    for (const scoringMode of ["collective", "hybrid"]) {
      const match = matchWith(count, { scoringMode, rounds: 2, teams: [ids.slice(0, 1), ids.slice(1)] });
      for (const round of [1, 2]) {
        for (const id of ids) {
          submitChoice(match, id, { round, choice: id === "p0" ? "defect" : "cooperate" });
        }
        const open = serializeMatch(match, "p1");
        assert.equal(open.history.length, round - 1);
        assert.equal(open.teamResults, undefined);
        closeRound(match, { round });
        if (round === 1) for (const id of ids) acknowledgeRound(match, id, { round });
      }
      const final = serializeMatch(match, "p1");
      assert.equal(final.phase, "finished");
      const expected = scoringMode === "collective" ? [10, 0] : [5 * count, 3 * (count - 2)];
      for (const { playerId, score } of final.players) {
        assert.equal(score, expected[playerId === "p0" ? 0 : 1]);
        assert.equal(final.history[1].totals[playerId], score);
      }
      assert.deepEqual(final.history[1].teamResults.map(team => team.payoff), [5, 0]);
      assert.equal(final.history[1].individual.p0, 5 * (count - 1));
      final.history[1].teamResults[0].votes.defect = 0;
      assert.equal(match.history[1].teamResults[0].votes.defect, 1);
    }
  }
});

test("guest snapshots do not disclose a peer's first submission or revisions", () => {
  const match = matchWith(3);
  const guest = () => serializeMatch(match, "p1", { hostPlayerId: "p2" });
  const original = guest();
  submitChoice(match, "p0", { round: 1, choice: "cooperate" }, 1100);
  assert.deepEqual(guest(), original);
  submitChoice(match, "p0", { round: 1, choice: "defect", choiceVersion: 1 }, 1200);
  assert.deepEqual(guest(), original);
  const host = serializeMatch(match, "p2", { hostPlayerId: "p2" });
  assert.deepEqual(host.players.map(p => p.submitted), [true, false, false]);
  assert.equal(JSON.stringify(host).includes('"defect"'), false);
});
