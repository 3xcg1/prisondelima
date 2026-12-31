# Pre-M4 architecture review

This review records the gap between the [M3 contract](m3-gameplay-contract.md) at `8efc9e8` and the approved [gameplay](gameplay-rules.md) and [screen](interface-navigation.md) targets. [M3 verification](milestone-3-verification.md) remains the evidence for that implementation. The [roadmap](../TODO.md) preserves outstanding online acceptance separately from future work.

## Historical M3 baseline

| Area | M3 evidence and behaviour | Technical implementation dependency |
| --- | --- | --- |
| Start and settings | `server/room-service.js` gates start on host, waiting state and two connected ready members. `server/config.js` limits configured capacity to 3–32. | Preserve start permissions, full roster and settings validation. Capacity requires separate testing. |
| Choices and closure | `server/gameEngine.js` rejects repeat choices, resolves on the last submission and fills missing moves with Defect at timeout. `public/js/game.js` locks the controls. | Distinguish revisions from retries. Check authorization, round identity and deadline on closure. Prevent duplicate resolution. |
| Disclosure | Personalized projections hide other moves but expose submission flags. `public/js/scoreboard.js` shows locked status. | Review public indicators under D07. Never expose running vote totals. |
| Scoring and history | Pairwise scoring, timeout IDs and binary choice metrics assume every player has a move. Highest equal scores count as ties. | Represent abstention and No Decision explicitly. Zero points alone cannot distinguish No Decision from a scored tie. |
| Recovery | `server/match-service.js` coordinates timers and snapshots. The engine freezes time and reconstructs the deadline. Grace expiry or departure aborts play. | Retain identity and credential rotation. Reconcile original deadlines with disconnected membership and host loss. |
| Progression and screens | All players acknowledge a reveal. The last finite round finishes directly. `public/lobby.html` contains waiting, game and summary panels. | Preserve the final round's points during transition and support recovery to the correct screen. |

The original M3 tests covered locks, timeout defaults, acknowledgement and paused recovery. The [current gameplay contract](m3-gameplay-contract.md) records the M3.5 changes.

## Decision register

**D01–D15 are APPROVED** as confirmed by the user on 30 December 2026. The table records the requirements supported by the discussion. Approval applies to the design. The [M3.5 roadmap](../TODO.md) tracks implementation separately.

| ID | Status | Decision scope | Related requirement documented in the discussion |
| --- | --- | --- | --- |
| D01 | APPROVED | Grouping and opponents | Use one shared multiplayer room. Everyone participates in the same rounds. Company team-building alone does not imply competing teams. |
| D02 | APPROVED | Collective payoff and distribution | The host can select collective group scoring. Count only submitted votes. A nonempty tie means Defect. Apply the [collective matrix](gameplay-rules.md#collective-group) to the two team moves and pay every member the full team payoff. |
| D03 | APPROVED | Abstention scoring | Missing submissions are abstentions, neither Cooperate nor Defect. Exclude them from submitted vote totals and individual pairs. They remain eligible for the full team payoff. |
| D04 | APPROVED | Single-submission scoring | One submission counts as a submitted vote. The whole-round No Decision condition applies only when nobody submits. |
| D05 | APPROVED | Hybrid calculation | The host can select hybrid scoring alongside individual pairwise and collective group scoring. Weight individual and collective scores 50/50. Use the sole available component in full. Neither available leaves the award unavailable, subject to D13. |
| D06 | APPROVED | One silent team | Distinguish one silent team while another submits from a round in which nobody submits. One silent team leaves the collective component unavailable. Only room-wide silence is No Decision. |
| D07 | APPROVED | Submission visibility | Keep choices and vote totals hidden until closure. When every participant has submitted, show the host “All players have voted”. The indication does not lock choices. |
| D08 | APPROVED | No-timer progression | Allow revisions until closure and retain the latest accepted submission. Full participation allows the host to close early. In timed rounds the host may instead let the timer continue. |
| D09 | APPROVED | Disconnection and expiry | Return a reconnecting player to the current round. Restore the latest choice and permit edits while open. After closure restore the locked result. Preserve the original server deadline and never erase a submission on reconnect. |
| D10 | APPROVED | Host loss and succession | Early closure is a host control available once everyone submits. A connection interruption must not reset the deadline. |
| D11 | APPROVED | Reveal timing and advancement | Use the current-match leaderboard as the brief round-results display. Show round points and updated cumulative scores without a separate round-results screen. Present final results at Match Completion. |
| D12 | APPROVED | Unlimited-match termination | The host chooses the number of rounds. In a configured finite match every round counts, including No Decision. |
| D13 | APPROVED | Behavioural statistics | When nobody submits, record No Decision in history and reports, award zero to everyone, leave the leaderboard unchanged and count the round toward completion. |
| D14 | APPROVED | Facilitator access and retention | Keep the facilitator/group report separate from individual analysis. Include No Decision rounds in reports. |
| D15 | APPROVED | Private identity and authorization | Personal Analysis contains the player's private statistics and match history. Keep the live leaderboard focused on the current match. |

### Scope of this transcription

The requirements above cover only the terms directly traceable to the discussion. They do not specify the exact grouping selection, individual progress visibility, untimed closure, expiry or host succession, reveal timing, unlimited termination, statistical denominators, report permissions or authentication mechanism. Earlier examples and M3 defaults are not substitutes for these terms.

## D01 grouping options

Company team-building describes why people play. It does not establish how they compete. All three options keep everyone in one room on the same round schedule. The following alternatives are retained as historical context.

| Option | What it would mean | Original considerations |
| --- | --- | --- |
| One collective group | The room forms one voting group with no internal team split. | What, if anything, provides an opposing decision? |
| Multiple competing teams | Distinct teams in the room make separate collective decisions. | How many teams participate, how are players assigned and which teams face each other? |
| Optional team allocation | A shared room could support both grouped and ungrouped sessions. Allocation alone need not imply competition. | Who selects the arrangement, when is it chosen and does grouping affect voting or only reporting? |

D02 covers collective payoffs and D06 covers one silent team. Neither follows from the grouping options alone.

## Future acceptance plan

### M3.5-01 acceptance map

This original acceptance map links each decision to a scenario and a player control or M4 destination. See the [local acceptance record](#m35-12-local-acceptance) for executed checks.

Use independent host and guest sessions. Capture each recipient's `match:state` from `server/match-service.js` and compare the projections from `server/gameEngine.js` with the rendered controls in `public/lobby.html`. Compare private fields per recipient, including after recovery. Check common results by match and round. Compare incremental history with the corresponding suffix of a recovered full history.

The original map below describes M3. As of M3.5-03 the host close request is `match:close`, with `#game-close` and `#game-voted` in the browser. Check `ownChoiceVersion` to distinguish a new edit from an unrelated snapshot. Scoring selection, early close, grouping, reporting and personal analysis are target capabilities. Do not assume new event names or payloads. In particular, `match:end` ends an unlimited match and cannot stand in for closing a round.

| Decision and coverage | Scenario and acceptance criterion | Server event and recipient checks | Client controls or view |
| --- | --- | --- | --- |
| D01 · 06, 09, 11 | Deny one ready player and a non-host start. Start with two, three and twenty players. With two ready, include the entire roster in the same rounds regardless of grouping. | `room:start`, `room:started`, `match:state`. Compare matchId, round and player IDs across clients. | `#room-start`, `#game-standings` |
| D02 · 02, 06 | Host selects collective scoring. Reject guest changes. Exercise a 2–2 vote and a 2–1 vote. Expect Defect then Cooperate. Check awards independently against D02. | `room:settings:update`, `room:updated`, `match:choose`. Compare settings and revealed history points and totals. | `#scoring-choice`, `#save-match-settings`, `#game-history` |
| D03 · 02, 04 | Submit C, D and one missing move. Expect two votes, a tied vote yielding Defect and one abstention. Check individual awards separately. | `match:choose`, server expiry, `match:state`. Inspect finalized choices and points for a fabricated timeout move. | `#game-timer`, `#game-history`, `#game-pairs` |
| D04 · 02, 04 | Close with a single C, then repeat with a single D. Count one vote in each case. Neither is No Decision. Verify points using D04. | One `match:choose` followed by expiry. Check completedRounds increments once and all recipients agree on totals. | `#game-cooperate`, `#game-defect`, `#game-history` |
| D05 · 02, 06 | Select hybrid mode. Compare exact per-player awards and cumulative totals across differently sized rosters using the approved calculation. | `room:settings:update`, `match:state`. Check settings, round points and totals across recipients and after resume. | `#scoring-choice`, `#game-standings` |
| D06 · 02, 04 | Where teams apply, compare one silent team with an entirely silent round. Verify D06 separately from whole-round No Decision. | `match:choose` from one side only, then expiry. Compare revealed history and per-player awards with the empty-round control. | Applicable group view and `#game-history` |
| D07 · 03, 10 | Revise C to D and replay the older request. Only the latest accepted choice counts. Show “All players have voted” to the host after the last submission. Allow revision before close. | `match:choose`, `match:state`. Verify each ownChoice, apply D07 to submitted flags and check no opponent move or vote split leaks, even to the host. | Choice buttons, `#game-notice`, future host close control |
| D08 · 03 | Select no timer. Exercise incomplete and full participation under D08. Reject premature and guest closure. In timed play compare waiting with host closure racing expiry. | `room:settings:update`, `match:choose`, future close request. Check deadline, phase and exactly one history entry on closure. | `#turn-timer-choice`, host close control, `#game-timer` |
| D09 · 05, 08 | Disconnect after a revision. Resume before close, after close and during a later round. Exercise grace expiry separately. | `room:resume`, `room:resume:confirm`, `match:state`. Check identity, unchanged same-round deadline, editable ownChoice while open and locked history afterward. | Recovery notice, timer, choice buttons and history selector |
| D10 · 05, 09 | Disconnect the host before and after full participation. Verify D10 authority on loss and return. Reject stale or unauthorized close requests. | Disconnect, `room:updated`, `room:resume`. Compare host identity with server permissions and ensure the deadline never extends. | Lobby host marker and host close control |
| D11 · 07, 10 | Complete two finite rounds. Verify brief leaderboard results, advancement under D11 and final points at completion without a separate round-results screen. | `match:state`. Compare phase, round, points, totals and ranks. Check the existing `match:next` path cannot double-advance. | `#game-standings`, `#game-next`, `#game-summary` |
| D12 · 07, 10 | Exercise allowed and disallowed unlimited endings under D12. Repeat the end action and return to waiting. Compare with finite completion. | `match:end`, `match:return`, `room:updated`. Verify a single terminal result, retained history before reset and cleared readiness afterward. | `#rounds-choice`, `#game-end`, `#game-return` |
| D13 · 04, 07, M4-13 | After a scored round let everyone abstain on the final round. Expect zero points each, unchanged standings, one recorded No Decision and completion. Check metrics against D13. | Expiry and `match:state`. Compare scores, ranks, completedRounds, history and derived statistics before and after. | `#game-progress`, `#game-statistics`, history and later reports |
| D14 · M4-13, M4-15 | Compare authorized and unauthorized group report access, including a No Decision round. Check retention and field visibility under D14. | Future report request and role-filtered response. Inspect payloads for unauthorized personal history, including direct requests outside the UI. | Separate facilitator report |
| D15 · M4-03, M4-14 | Open personal history in two identities. Attempt cross-player access and repeat after session restoration. Keep lifetime data off live standings. | Future identity and history requests. Verify server-side ownership checks and isolation from public room snapshots and other players' `match:state`. | Home → Personal Analysis and live leaderboard |

For M3.5-08 through 10 repeat navigation with keyboard and mobile controls, refresh, browser back, explicit leave and rematch. Verify no navigation action silently leaves, resubmits or resets a timer. The D14–D15 cases belong to M4.

## Capacity and later milestones

For n players, fully submitted pairwise scoring evaluates n(n − 1)/2 pairs. At 20 players this is 190 pairs, at 40 it is 780 and at 60 it is 1,770. Pair counts alone cannot establish service capacity.

Plan staged tests at 2, 8, 20, 32, 40 and 60 participants. Operational sizes above 32 require separate authorization. Measure round resolution latency, message volume, memory, history recovery and browser responsiveness during bursts of edits, simultaneous deadlines, reconnects and long matches. Separate automated connections from independent human devices. Agree acceptance thresholds and review evidence before claiming support or increasing operational limits.

Before M4 persistence design, apply D13–D15 to reporting access and document which rules version, settings, roster, final choices, abstentions, outcomes, score components, totals and completion status must be reproducible. Review durable storage, migration, backup and restoration separately. Current process-local recovery cannot survive replacement of the server. See the [staging constraints](render-staging.md).

M5 strategies need the finalized submission, scoring and disclosure contract. M6 retains production capacity, accessibility, security and release verification. This review authorizes no implementation, infrastructure change or deployment.

### Preliminary local capacity measurements

Run `node scripts/measure-room.js 20` from the project root with one of the sizes below. The probe starts the real room and match handlers on loopback in a fresh process with simulated Socket.IO clients. It checks a burst of submissions and one revision per player, private pre-close history, consistent final points, and full history after one player reconnects. The probe can set the internal room ceiling to 60. Normal startup still enforces a configured maximum of 3–32 and defaults to 20.

Measurements below are single local runs with no external traffic. Submit and edit measures both bursts through receipt of private acknowledgements. Close measures the host request through the last client result. Recovery includes a new socket connection and history receipt. Traffic is JSON payload size for match state across all recipients, excluding framing and room events. Peak RSS includes both server and clients.

| Clients | Submit and edit (ms) | Close (ms) | Recover (ms) | State payload (bytes) | Peak RSS (KiB) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2 | 1 | 6 | 9,771 | 79,512 |
| 8 | 9 | 2 | 8 | 114,386 | 81,964 |
| 20 | 10 | 6 | 10 | 666,466 | 89,156 |
| 32 | 17 | 7 | 12 | 1,674,712 | 91,876 |
| 40 | 16 | 9 | 16 | 2,605,236 | 95,116 |
| 60 | 35 | 21 | 29 | 5,812,928 | 121,292 |

At 60 clients the earlier broadcast on every choice sent 130,613,746 bytes in the same scenario. The server now coalesces first submissions within an event-loop turn, publishes full participation immediately and acknowledges edits privately. Scattered arrivals can still generate more traffic than this burst. The later cross-mode trials and final local checks extend this initial result. These local numbers do not establish hosted capacity.

#### Repeated matches and recovery

Run `node scripts/measure-room.js 60 20` for a 20-round match. The optional second argument accepts 1–25 rounds per burst. Each row takes the maximum of each metric across three fresh processes. Timing columns for edits, closure and advancement use each run's nearest-rank p95 over 20 rounds or 19 transitions. Recovery is measured once per run after completion. Each client checks the history increment and running scores.

| Clients | Submit and edit (ms) | Close (ms) | Advance (ms) | Recover (ms) | State payload (bytes) | Peak RSS (KiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2 | 1 | 1 | 6 | 164,060 | 80,512 |
| 8 | 5 | 1 | 3 | 7 | 1,912,049 | 90,564 |
| 20 | 9 | 4 | 6 | 11 | 11,147,220 | 92,164 |
| 32 | 17 | 8 | 9 | 17 | 28,019,197 | 115,944 |
| 40 | 24 | 13 | 11 | 18 | 43,606,609 | 116,120 |
| 60 | 35 | 21 | 21 | 28 | 97,360,118 | 159,500 |

The local Chromium capacity test injects a serialized 60-player, 1,000-round engine snapshot into the existing game renderer at 360 × 800. One run measured 2,550,023 JSON bytes and 28 ms for rendering and layout, excluding transport and parsing. It checks all standings, selectable history, 59 opponents and last-round points after selecting the first round. Network transfer on slower connections remains a risk.

For a simultaneous recovery trial, pass the number of reconnecting guests as a third argument, e.g. `node scripts/measure-room.js 60 20 59`. The host remains connected. After 20 rounds all guests disconnect and reconnect concurrently. Every client must recover the original match ID and exact history. In one local trial per size, restoring all guests took 5, 29, 94, 162, 263 and 622 ms in rooms of 2, 8, 20, 32, 40 and 60 respectively. The largest run used 138,867,412 bytes of match state over the full trial and peaked at 186,348 KiB combined RSS.

### M3.5-11 capacity decision

**Keep the default at 20. Do not expand the configured ceiling of 32.** Local correctness and recovery checks passed for the current interface. The 40- and 60-player rows use the synthetic registry override only. No hosted or independent-device claim follows from this evidence.

The local checks require exact choices after revision, scores and cumulative totals on every recipient, consistent history, and complete restoration for every returning guest. Ordinary event waits time out after 15 seconds. The probe also checks that the recovery burst finishes within the server's 30-second reconnect window. Timed results must arrive at or after the authoritative deadline and within the probe's 15-second allowance. These are functional checks. The [final local checks](#final-local-capacity-checks) add repeatable regression limits for the M3.5-10 screens and the current server. Hosted performance targets remain separate from local acceptance.

#### Cross-mode results

Node 24.16.0, loopback WebSockets, one fresh process per row. Run from the project root.

```sh
for n in 2 8 20 32 40 60; do
  for mode in pairwise collective hybrid; do
    node scripts/measure-room.js "$n" 20 "$((n-1))" "$mode" || exit 1
  done
done
node scripts/measure-room.js 60 1 59 hybrid deadlines
npm run test:browser -- browser-tests/capacity.spec.js
```

Each trial uses 20 rounds with one revision per player, 19 shared advances, then simultaneous recovery of every guest. In team modes, alternating seats form opposing teams so the revised choices produce team payouts of 5 and 0. Edit, close and advance are nearest-rank p95 milliseconds through the last recipient. Recovery is a single elapsed time in milliseconds including comparison of recovered history. Messages and bytes cover all delivered `match:state` JSON payloads in the run, including recovery. They exclude transport framing and lobby traffic. Peak RSS includes server and clients together.

| Players | Mode | Edit | Close | Advance | Recover | Messages | Bytes | Peak KiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | pairwise | 2 | 2 | 1 | 7 | 162 | 168,110 | 80,508 |
| 2 | collective | 2 | 1 | 1 | 8 | 162 | 199,418 | 80,476 |
| 2 | hybrid | 3 | 1 | 1 | 5 | 162 | 198,770 | 80,112 |
| 8 | pairwise | 4 | 2 | 2 | 21 | 675 | 2,144,426 | 90,332 |
| 8 | collective | 4 | 2 | 3 | 28 | 675 | 2,509,062 | 89,400 |
| 8 | hybrid | 5 | 2 | 2 | 25 | 675 | 2,527,406 | 89,852 |
| 20 | pairwise | 9 | 4 | 6 | 78 | 1,809 | 13,378,239 | 93,772 |
| 20 | collective | 10 | 4 | 4 | 85 | 1,809 | 15,493,593 | 95,424 |
| 20 | hybrid | 9 | 4 | 5 | 119 | 1,809 | 15,673,797 | 95,164 |
| 32 | pairwise | 16 | 9 | 8 | 158 | 3,087 | 35,575,732 | 118,280 |
| 32 | collective | 15 | 7 | 10 | 145 | 3,087 | 41,046,548 | 118,732 |
| 32 | hybrid | 15 | 9 | 8 | 202 | 3,087 | 41,559,208 | 124,800 |
| 40 | pairwise | 20 | 12 | 13 | 274 | 4,019 | 57,367,248 | 150,964 |
| 40 | collective | 21 | 12 | 12 | 327 | 4,019 | 65,945,852 | 129,656 |
| 40 | hybrid | 23 | 11 | 12 | 318 | 4,019 | 66,792,436 | 165,136 |
| 60 | pairwise | 31 | 19 | 20 | 588 | 6,629 | 139,033,137 | 176,376 |
| 60 | collective | 35 | 20 | 19 | 675 | 6,629 | 159,281,101 | 185,208 |
| 60 | hybrid | 39 | 23 | 24 | 714 | 6,629 | 161,399,465 | 185,412 |

#### Concurrent deadlines and long history

Two 60-player hybrid rooms shared one server and started countdowns together. Their 30-second deadlines fell 33 ms apart. Both closed without host intervention. Last recipients received results 26 and 99 ms after deadline. The two groups of 59 guests recovered in 660 and 1,041 ms. Together the rooms delivered 4,138 state messages (86,364,820 bytes) and peaked at 200,056 KiB combined RSS.

The 360 × 800 Chromium fixture uses 36-character IDs matching the length of live UUIDs. Earlier results used short synthetic IDs. One recovered snapshot contains all 1,000 rounds for 60 players. Render and layout timing starts after transfer to the browser, excluding network and JSON parsing. Each case checked 60 standings, history navigation, 59 opponents, first and last awards, cumulative points and horizontal fit.

| Mode | Snapshot bytes | Render and layout (ms) |
| --- | ---: | ---: |
| Pairwise | 8,522,038 | 31.6 |
| Collective | 11,069,335 | 22.1 |
| Hybrid | 11,204,388 | 25.7 |

The 60-player hybrid run delivered over ten times the state bytes of the 20-player hybrid run. A full 1,000-round hybrid recovery for 59 guests would require roughly 661 MB of uncompressed JSON at the measured snapshot size. That extrapolation was not a network test. Slow links, simultaneous large histories and hosting memory limits remain material risks.

#### Final local capacity checks

**M3.5-11 passed for the existing local configuration.** The decision remains 20 by default, a maximum configurable value of 32 and no increase based on synthetic evidence. These are engineering regression checks chosen before the final run from the earlier cross-mode measurements. They are not hosted performance guarantees. The larger trials test headroom and correctness without changing startup validation.

Run `node scripts/check-capacity.js` on an idle development machine. It starts a fresh loopback server per trial, prints measurements as JSON and exits unsuccessfully if any limit or functional assertion fails. Run `CHECK_LOCAL_CAPACITY=1 npm run test:browser -- browser-tests/capacity.spec.js` separately to check browser timing. The ordinary browser suite checks payload size and correctness without imposing a wall-clock budget under parallel load.

The limits allow roughly twice the previous worst action and recovery times with floors of 25 ms and 250 ms for small rooms. State bytes allow about 25% headroom and combined peak RSS about 50%, rounded up. These limits are specific to the workload above. For each size, the table takes the maximum per metric across all three modes on Node 24.16.0. Each mode ran 20 rounds followed by concurrent guest recovery. All 360 rounds passed the per-client choice, point, total and history checks.

| Players | Edit / close / advance p95 (ms) | Limit each (ms) | Recovery / limit (ms) | State / limit (MiB) | Peak RSS / limit (MiB) |
| ---: | --- | ---: | ---: | ---: | ---: |
| 2 | 2 / 1 / 3 | 25 | 7 / 250 | 0.21 / 0.25 | 79.1 / 128 |
| 8 | 8 / 3 / 4 | 25 | 28 / 250 | 2.40 / 3.5 | 87.9 / 144 |
| 20 | 11 / 5 / 6 | 25 | 109 / 250 | 14.55 / 20 | 92.6 / 144 |
| 32 | 18 / 11 / 10 | 40 | 197 / 500 | 38.33 / 52 | 116.3 / 192 |
| 40 | 27 / 12 / 12 | 50 | 339 / 750 | 61.46 / 82 | 161.4 / 256 |
| 60 | 46 / 26 / 21 | 80 | 792 / 1500 | 148.03 / 200 | 241.9 / 288 |

For two concurrent 60-player hybrid rooms, deadlines were 29 ms apart (limit 500). Both submission bursts finished within 85 ms (limit 350). Last recipients received results 23 and 63 ms after deadline (allowed 0–500). Recovery took 766 and 1,264 ms (limit 2,500 each). The combined trial delivered 4,140 state messages, 78.55 MiB (limit 110), with 202.1 MiB peak RSS (limit 320).

The final mobile completion screen at 360 × 800 restored 1,000 rounds and 60 standings in each mode. Pairwise, collective and hybrid snapshots were 8,521,034, 11,068,331 and 11,203,384 bytes respectively (limit 14 MiB). Rendering and layout took 26.7, 25.3 and 23.5 ms (limit 100). These measurements exclude transfer and parsing. A large reconnect burst over a slow link, independent devices, sleeping servers and process restarts remain outside this local performance result.

## M3.5-12 local acceptance

**Passed on 31 December 2026.** M3.5 closes with the existing operational limits. The M3 online acceptance tasks remain open. M4 requires separate approval.

| Check | Verified result |
| --- | --- |
| `npm test` | 122 passed, none skipped. Covers scoring, room permissions, stale actions, timing, recovery, rate limits and error handling. |
| `npm run test:browser -- --workers=3 --fully-parallel` | 34 Chromium cases passed against a local server started by `npm start`. Includes mobile and desktop screen transitions, both player roles, 20 WebSocket clients, recovery, interrupted results and rematch. |
| Submission disclosure | Only the host sees other participation flags. Guest views exclude peer flags even on refresh and in expanded standings. All clients receive the same closed history. Private version checks prevent a delayed confirmation from rolling back a newer choice. |
| Error and log review | Rejected gameplay events return stable error codes without stacks. Transition logs use match metadata. Integration checks inspect both output streams for reconnect-token fields, submitted choices and vote data. |
| Performance | [All local capacity checks](#final-local-capacity-checks) passed for the current screens and submission protocol. |
| Dependencies and build | `npm audit --audit-level=high` reported zero vulnerabilities. The project has no build script. Express serves the static client directly. |

The evidence covers simulated clients and Chromium on this machine. Independent-device tests over real networks, including large simultaneous history transfers, remain outside the local result. Runtime state is in memory and cannot survive process replacement. Historical measurements above remain tied to their original workloads and versions.
