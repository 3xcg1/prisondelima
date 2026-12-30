# Gameplay rules for M3.5

**M3.5-03 and M3.5-04 implement editing, closure, abstentions and room-wide vote outcomes.** M3.5-05 preserves deadlines. The leaderboard shows the most recent completed round’s points and cumulative totals. The existing acknowledgement step still controls advancement. The [project specification](../PROJECT_SPEC.md) governs these requirements. The [M3 contract](m3-gameplay-contract.md) describes what runs today. Decision IDs refer to the [decision register](pre-m4-architecture-review.md#decision-register).

## Participation and setup

The host chooses the number of rounds and scoring mode. One shared roster participates in every round. Keep host-only start from waiting, the countdown and the minimum of two connected, ready players. In larger rooms additional members also participate. A missing submission does not remove someone from the roster.

Design for social groups of 2–8 and team-building groups of 20–40. Intermediate sizes remain in scope. Team-building describes a use case and does not define team assignment. Configurable capacity up to 60 is a performance target subject to testing. M3 defaults to 20 and accepts a configured maximum of 3–32. Two participants can play even at the lowest configured maximum.

## Open round and closure

1. Each player can submit Cooperate or Defect and revise it while the round is open. The server retains the latest accepted choice per player for that round. A retry must not overwrite a newer choice.
2. A player may see their own choice. Keep other choices and vote totals hidden from everyone, including the host, until closure. D07 governs individual submission indicators and participation counts.
3. When the server has an accepted submission from every participant, the host sees “All players have voted”. This confirms full participation without showing how anyone voted. The host may close early or let the timer continue to the original server deadline. Until closure, everyone may still revise their choice. See D08 for existing no-timer rooms.
4. The server closes exactly once, locks the latest accepted submissions together and reveals the same finalized decisions to all participants. Late or stale requests cannot change that result. Simultaneity means one authoritative result despite different network delivery times.
5. Show round points and cumulative scores on the [current-match leaderboard](interface-navigation.md). Count the completed round once. Continue through the configured total, then show Match Completion. D11–D12 govern timing and unlimited matches.

## Votes and abstentions

Let C and D count final Cooperate and Defect submissions in the vote being evaluated. Missing submissions are abstentions. The submitted total is C + D. An abstention is neither move and never adds a vote.

| Condition | Result |
| --- | --- |
| Nobody in the entire round submitted | No Decision |
| C + D > 0 and C > D | Collective Cooperate |
| C + D > 0 and D ≥ C | Collective Defect, including a tie |

For example, two Cooperate votes, one Defect and five abstentions yield Cooperate. Two votes each with four abstentions yield Defect. A collective tie does not change any individual's submitted move.

**No Decision** awards zero points to everyone, preserves scores and leaderboard positions, appears in history and reports, and consumes one configured round even if it is the last. Do not treat zero submissions as a tied vote. D13 governs statistical handling.

**Current pairwise treatment.** M3.5-04 scores each pair of actual submissions. With fewer than two submitted moves in a nonempty vote, no pair can be evaluated. An abstainer or lone submitter has no pairwise award (shown as —), leaving the running score unchanged. This implementation uses the submitted-pair subtotal while M3.5-02 remains incomplete. It does not establish any collective or hybrid fallback.

**One silent team while another submits** is distinct from whole-round No Decision (D06). A single submission also counts toward the submitted total (D04). Neither case establishes an individual payoff from the vote count alone.

## Scoring modes

The host must be able to select one of three modes. Only individual pairwise scoring exists in M3.

### Individual pairwise

Each unordered pair is evaluated once. The existing payoff to the row player is shown below.

| Row choice | Other cooperates | Other defects |
| --- | ---: | ---: |
| Cooperate | 3 | 0 |
| Defect | 5 | 1 |

For a fully submitted round the individual score is the sum against all other players. With C cooperators and D defectors, a cooperator earns 3 × (C − 1) and a defector earns 5 × C + (D − 1). Three cooperators and one defector earn 6, 6, 6 and 15. Larger rosters increase the possible raw score. The current pairwise engine counts only actual opponents. With at least two submissions, the same formulas use submitted C and D counts. Abstainers and lone submitters have no pairwise component. With zero submissions the explicit No Decision rule takes priority.

### Collective group

Use the submitted-vote rule above to determine a collective decision. A vote determines a move, not a numerical reward. Apply D01–D02 and D06 for grouping, opponents, payoffs and distribution. A collective Defect does not by itself establish a score.

### Hybrid

Combine individual and collective performance. At 20 players the maximum fully submitted individual payoff is 95, compared with 5 for a single pair. Use D05 for scaling, weighting and rounding. Do not infer equal weights or a collective score range.

## M3.5-02 scoring contract

This contract describes the values to verify after closure. The [current runtime](m3-gameplay-contract.md) records abstentions at expiry. Use the [decision register](pre-m4-architecture-review.md#decision-register) for decision scope. The notation below describes calculations, not new socket fields.

### Inputs and outputs

| Stage | Values and invariants |
| --- | --- |
| Inputs | Match and round identity, host-selected mode, fixed player IDs, applicable D01 voting groups and opponents, each player's latest accepted choice at closure or absence, and each player's previous cumulative score. Earlier revisions contribute no votes. |
| Participation | For each evaluated group of size N, let C, D and A count Cooperate, Defect and abstention. Require C + D + A = N. Submitted votes S = C + D. Independently count submissions across the whole room before evaluating any silent group. |
| Round output | Record finalized choices and abstentions, applicable group decisions, component values or availability, and the round outcome. Distinguish an empty round from a nonempty tied vote. |
| Player output | Associate each award and cumulative total with the same player ID. For a numeric award P, new total = previous total + P, once per round. The leaderboard and round history must agree. Replaying the same result cannot award points twice. |

### Calculation order

1. **D13, empty room-wide vote.** If the entire roster abstains, return No Decision in every mode. Award exactly zero to each player. Preserve prior totals and ranks, record the round for history and reports and advance the completed count by one. This also applies on the final round.
2. **D03–D04, individual component I.** Apply the payoff matrix above to a fully submitted roster. For a player with a submitted move, the subtotal against other submitters is 3 × (C − 1) for C or 5 × C + D − 1 for D, using counts across the pairwise roster. With abstentions this is only a subtotal. It does not define eligibility, an abstainer's award or a lone submitter's score.
3. **D01–D02 and D06, collective component G.** For each applicable nonempty vote use Cooperate if C > D and Defect otherwise. Determine the collective payoff from the applicable group decisions and opponents, then distribute it under D02. G is the player's allocated amount. A silent group has no submitted majority. If another group submits, use D06 separately. Do not infer a tied vote from 0–0.
4. **D05, hybrid.** Denote the approved combination by H(I, G). The inputs must belong to the same player and round. Use I for individual mode, G for collective mode and H for hybrid mode. Only the selected mode's award enters the cumulative total. H is symbolic and specifies no weights, rounding or fallback.

### Component availability

These distinctions keep acceptance fixtures from silently assigning a payout.

| Case | Expected interpretation |
| --- | --- |
| Computed value of 0 | A real score, for example the cooperator against one defector. Include it as an available value. |
| Component outside the selected mode | No contribution is needed from that component. Individual mode can score a fully submitted round independently of G. |
| Required component unavailable | Record which input is absent in the fixture. A lone voter has no submitted pair and a silent group has no vote result. Neither absence by itself specifies a numerical payout. |
| Hybrid with only I, only G, or neither available | Exercise all three cases separately. The register does not give the payout for these combinations. Substituting zero, discarding a component or changing its weight would each introduce a scoring rule. |
| No Decision | The explicit whole-round zero award applies even when neither component can be computed. |

### Expected outcomes

Vectors follow roster order. C and D denote submitted moves and A denotes abstention. Unless groups are shown explicitly, the vote column evaluates the listed submissions together. Individual values are compared separately from collective votes.

| Final inputs | C / D / A | Vote or outcome | Check |
| --- | --- | --- | --- |
| C, C | 2 / 0 / 0 | Cooperate | I = [3, 3] |
| C, D | 1 / 1 / 0 | Defect | I = [0, 5]. With prior [7, 2], individual totals become [7, 7]. |
| D, C | 1 / 1 / 0 | Defect | I = [5, 0] |
| D, D | 0 / 2 / 0 | Defect | I = [1, 1] |
| C, C, D | 2 / 1 / 0 | Cooperate | I = [3, 3, 10]. Hybrid inputs are (3, G₁), (3, G₂), (10, G₃). |
| C, D, D after C, C, D | 1 / 2 / 0 | Defect | I = [0, 6, 6]. Individual totals become [3, 9, 16]. |
| C, C, D, A | 2 / 1 / 1 | Cooperate | Three votes. Submitted-pair subtotals [3, 3, 10] exclude the absent move. |
| C, D, A | 1 / 1 / 1 | Defect | Two votes. Abstention does not add a second Defect. |
| C, A or D, A | 1 / 0 / 1 or 0 / 1 / 1 | Cooperate or Defect respectively | One vote, no submitted pair. Neither round is No Decision. |
| [A, A] and [C, D] | 1 / 1 / 2 room-wide | First group silent, second group Defect | Two submissions in the room. Check D06 independently of whole-round No Decision. |
| A, A, A | 0 / 0 / 3 | No Decision | All modes award [0, 0, 0]. Prior [3, 9, 16] and ranks [3, 2, 1] remain unchanged. |

The engine tests the D06 example using two explicit roster subsets against the same accepted submissions. A silent subset has no move. Only resolution of the complete roster converts an absent move into No Decision. This fixture does not assign teams in live rooms.

**Numerical coverage limit.** The recorded requirements establish the votes, fully submitted pairwise scores and No Decision totals above. They do not give a numerical group payoff and allocation, partial participation awards, hybrid calculation or silent-group fallback. An unspecified expected amount in this document is distinct from an unavailable component during play. Do not use M3 timeout defaults as target examples.

## Recovery

Restore the same participant to the authoritative current round. Before closure show the latest accepted choice and allow revisions. After closure restore the locked result in the appropriate round, including completed history if play advanced. A connection interruption must never erase an accepted submission. Reconnection must never restart, extend or reset the original server deadline.

M3.5-05 removes the M3 pause and deadline reconstruction. D09–D10 cover grace, expiry, permanent departure and host loss. Recovery after server process replacement is outside the existing in-memory guarantee.
