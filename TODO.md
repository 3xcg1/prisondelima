# Prisoner's Dilemma Engineering Roadmap

This roadmap supersedes the former planning brief while preserving its requirements: work is milestone-by-milestone, existing working code is preserved, every task is independently verifiable, and no later milestone starts without approval. Task status reflects the latest recorded milestone reviews.

## Current status

- **Historical progress before M3.5 was added:** approximately 47% using equal milestone/task weights. M1/M2 form the protected baseline. M3 core implementation is locally verified with final online acceptance pending. M3.5 is locally complete. M4–M6 remain unstarted. For the expanded scope, report completed numbered tasks by phase. Exclude acceptance sublists and technical debt from task counts. The old percentage is not an estimate for the expanded scope.
- **M3 authorization:** The user approved M3 Option C implementation and early Render Free staging preparation. All room members actively participate in one shared all-pairs match. Service creation, deployment and charges require separate approval. Only the user performs GitHub pushes.
- **M3.5 progress.** The [specification](PROJECT_SPEC.md) adds M3.5 between M3 and M4. M3.5-03 proceeded independently of M3.5-02 on user authorization. Existing completed tasks describe the verified baseline. [D01–D15](docs/pre-m4-architecture-review.md#decision-register) are APPROVED.

| Phase | Numbered tasks completed | Acceptance status |
| --- | ---: | --- |
| M1 | 15/15 | Complete |
| M2 | 16/16 | Scoped acceptance verified, user sign-off pending |
| M3 | 11/13 | Core locally verified, online acceptance and final review pending |
| M3.5 | 12/12 | Local acceptance passed. M4 requires separate approval. |
| M4 | 0/15 | Unstarted |
| M5 | 0/13 | Unstarted |
| M6 | 0/13 | Unstarted |

## Milestone 1 — Application foundation (100% complete)

### Architecture, backend, and Socket.IO

- [x] **M1-01: Create the Express application entry point.** Priority: Critical. Risk Level: Low. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: None. Definition of Done: `npm start` creates the HTTP server and serves the application without code changes.
- [x] **M1-02: Initialise Socket.IO independently of game rules.** Priority: Critical. Risk Level: Low. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M1-01. Definition of Done: a Socket.IO client can connect and receive a server-generated ready event.
- [x] **M1-03: Serve the new frontend as static files.** Priority: Critical. Risk Level: Low. Difficulty: Easy. Estimated Time: 30 min. Dependencies: M1-01. Definition of Done: `GET /` and the browser Socket.IO client asset return HTTP 200.
- [x] **M1-04: Separate browser connection, UI, and bootstrap modules.** Priority: High. Risk Level: Low. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M1-02, M1-03. Definition of Done: the browser has distinct networking, UI-status, and entry modules with no duplicated connection setup.
- [x] **M1-05: Verify the basic multiplayer transport handshake manually.** Priority: High. Risk Level: Low. Difficulty: Easy. Estimated Time: 30 min. Dependencies: M1-02, M1-03. Definition of Done: two connection attempts can be observed, each receives `connection:ready`, and clean disconnects are logged.
- [x] **M1-06: Add validated configuration, structured error handling, and a Socket.IO event-validation foundation.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Full day. Dependencies: M1-01, M1-02. Definition of Done: configuration is centralised; bad environment values fail safely; server/HTTP/socket errors have safe responses and structured logs; every accepted socket payload passes a reusable validator.
- [x] **M1-07: Define environment variables and commit an `.env.example`.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M1-06. Definition of Done: port, runtime environment, allowed origin, and heartbeat settings are documented without committing secrets.
- [x] **M1-08a: Implement reconnect handling baseline.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M1-06. Definition of Done: client status reports connection loss, reconnect attempts, retry failures, reconnection failure, and a successful post-reconnect server handshake; no room state is restored.
- [x] **M1-08b: Configure heartbeat/liveness policy.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M1-07, M1-08a. Definition of Done: configured ping timeout identifies stale sessions; disconnect reasons are logged; the boundary for future room restoration is documented.

### Preservation, quality, and documentation

- [x] **M1-09: Classify and preserve the three legacy game prototypes.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M1-03. Definition of Done: each root-level prototype is documented as retained, migrated, or deprecated; no working behavior is silently lost; any server accessibility decision is explicit. Classification: `docs/legacy-prototypes.md`.
- [x] **M1-10: Complete the Milestone 1 project structure.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M1-06, M1-09. Definition of Done: module ownership and planned later-milestone boundaries are documented; no empty future modules are introduced merely to match the target tree. Architecture: `docs/milestone-1-architecture.md`.
- [x] **M1-11: Add automated test scripts for HTTP and Socket.IO baseline behavior.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M1-06. Definition of Done: `npm test` covers static delivery, successful handshake, invalid-event handling, and one failure path.
- [x] **M1-12: Execute manual, edge-case, and performance-baseline checks.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M1-08b, M1-11. Definition of Done: documented checks cover unavailable server, invalid configuration, malformed event, refresh/reconnect, disconnect, and a basic concurrent-client baseline. Verification record: `docs/milestone-1-verification.md`.
- [x] **M1-13: Document Git workflow and review quality gates.** Priority: Medium. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M1-11. Definition of Done: README or contributing guidance defines branch, commit, review, and required-test conventions; application files are tracked intentionally. Workflow: `docs/git-workflow.md`.
- [x] **M1-14: Update README, CHANGELOG, and completion records.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 2 hours. Dependencies: M1-09 through M1-13. Definition of Done: README covers setup/run/architecture/environment/verification; CHANGELOG records the release; TODO reflects actual status.

## Milestone 2 — Lobby and match setup (implementation and scoped acceptance verified; user sign-off pending)

### Rooms and permissions

- [x] **M2-01: Define room state, lifecycle, limits, and server ownership.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M1-06, M1-08b, M1-11. Definition of Done: an in-memory room model specifies states, capacity, ownership, cleanup, and serialisable public state. Implemented in `server/room-model.js`; documented in `docs/milestone-1-architecture.md`.
- [x] **M2-02: Add validated room-code generation and room creation.** Priority: Critical. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M2-01. Definition of Done: a client creates one room, receives a collision-resistant code, and becomes host only through server authority. Implemented by `room:create` in `server/socket.js` and `server/room-service.js`; contract documented in `docs/milestone-1-architecture.md`.
- [x] **M2-03: Add validated room lookup and joining.** Priority: Critical. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M2-01, M2-02. Definition of Done: valid joins succeed; nonexistent, full, malformed, and duplicate joins receive stable errors. Implemented by `room:join` in `server/socket.js`, validation in `server/validation.js`, and server-owned membership in `server/room-service.js` / `server/room-model.js`.
- [x] **M2-04: Enforce room permissions for host-only operations.** Priority: Critical. Risk Level: High. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-01 through M2-03. Definition of Done: server rejects non-host setting changes and start attempts; permission tests pass. Implemented by socket-derived host authorization in `server/room-service.js`; `room:settings:update` and `room:start` contracts are in `docs/milestone-1-architecture.md`. M2-12 now enforces the start gate and countdown.
- [x] **M2-05: Implement explicit leave-room and cleanup behavior.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-01, M2-03. Definition of Done: leaving updates all members, removes empty rooms, and prevents stale membership. Implemented as validated `room:leave`; departures broadcast `room:updated`, empty rooms are removed, and departed sockets can join/create again. Verified by model and two-client integration checks.
- [x] **M2-06: Implement host migration policy for explicit leave.** Priority: High. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-05, M1-08. Definition of Done: a deterministic successor is announced, or the room closes under documented rules. On explicit host leave, the remaining member with the lowest `joinOrder` becomes host; an empty room is removed. `room:updated` announces the new host via the public roster. Unexpected disconnect and reconnect behavior was added in M2-13.

### Lobby UI and setup

- [x] **M2-07: Create the lobby page and navigation entry points.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-02. Definition of Done: users can choose create room, join room, and return safely with accessible navigation. Added a static lobby page linked from home, accessible create/join section navigation, and a home return link; forms remain M2-08.
- [x] **M2-08: Build create/join forms with client-side feedback.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-02, M2-03, M2-07. Definition of Done: forms validate required fields, disable during requests, and show server errors without trusting client validation. The lobby forms use `room:create` / `room:join`, show pending, success, and server-error feedback, and validate names/codes before submission. M2-09 adds the synchronized roster after those flows.
- [x] **M2-09: Build a synchronised waiting-room roster and connection indicators.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M2-03, M2-07. Definition of Done: every member sees current players, host marker, ready state, and join/leave notifications. Joins now broadcast authoritative `room:updated` snapshots to room members; explicit leaves keep broadcasting the remaining roster. The waiting room shows name, host/player role, connected state, and current ready state and announces membership/host changes. Unexpected disconnect/reconnect recovery was added in M2-13.
- [x] **M2-10: Add ready/unready state transitions.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-01, M2-09. Definition of Done: server persists ready state per member and broadcasts authoritative room state. Any room member may submit a boolean state for their socket while the room is waiting; the server rejects malformed/nonmember/non-waiting requests and broadcasts the updated public room to all members.
- [x] **M2-11: Add host match-setting controls for rounds and turn timer.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M2-04, M2-09. Definition of Done: host can select 5/10/20/50/custom/unlimited rounds and 30/60/90/no timer; server validates ranges and syncs values. Custom rounds are bounded to whole numbers 1–1000; `null` represents unlimited rounds or no timer. The host-only update is validated server-side and the authoritative snapshot is broadcast to every member.
- [x] **M2-12: Gate match start and show a pre-match countdown.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-10, M2-11. Definition of Done: only the host can start with at least two connected, ready players; the server moves the room through countdown and broadcasts the same 3–2–1 ticks and match-start state to all members. An explicit leave cancels the active countdown and returns remaining members to waiting.

### Quality and documentation

- [x] **M2-13: Handle lobby reconnect, unexpected disconnect, and stale events.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Full day. Dependencies: M1-08, M2-01 through M2-12. Definition of Done: reconnect restores eligible lobby state; disconnect follows host-migration policy; stale events cannot mutate a departed room. A private, rotating reconnect token restores a waiting-room player for 30 seconds, preserving readiness and settings. Unexpected host disconnect migrates authority to the earliest-joined connected member; disconnect during countdown cancels countdown. After grace expiry, the disconnected member is removed and an empty room closes. In-match recovery remains M3-11.
- [x] **M2-14: Test room lifecycle, permission, and edge cases.** Priority: High. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-01 through M2-13. Definition of Done: integration checks cover 2–20 players, rejection of player 21, synchronized rosters/readiness, minimum-two start, leave vs unexpected disconnect, 3+ host migration, restoration identity/state/token rotation/expiry, stale credentials/sockets, countdown and in-match protections. Original corrective verification passed with 45 tests; the recorded M2 suite passed 59 Node tests and 13 Chromium acceptance tests. Original live 3-client and 21-client protocol evidence is retained in the verification record.
- [x] **M2-15: Refactor, review lobby performance, logging, and documentation.** Priority: Medium. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M2-14. Definition of Done: host succession works with 3+ players; capacity is configurable (default 20); visible explicit leave and per-player reconnect are documented and verified; README, TODO, architecture, verification record, and CHANGELOG match revised M2; tests, syntax, and diff checks pass. The 2026-11-08 follow-up verifies real Chromium UI interactions, automatic reconnection, interrupted actions, visibility, draft preservation, and real 30-second expiry. Earlier browser-unavailable claims are historical.

### Corrective M2 — revised multiplayer acceptance (not M3)

- [x] Replace the two-player room limit with configurable `MAX_ROOM_PLAYERS` (default 20; supported range 3–32).
- [x] Require at least two connected, ready players to begin the existing countdown; retain waiting rooms below that threshold.
- [x] Add a visible Leave Room control; intentional departure removes membership immediately and does not enter the reconnect grace period.
- [x] Automatically resume the same player with its rotating private reconnect token after transport reconnection; preserve player ID, room membership, and retained state without a new join.
- [x] Verify 3-, 20-, and 21-client cases, synchronized roster/readiness, host migration, explicit leave vs disconnect, restore/expiry/replay rejection, and countdown lifecycle. Evidence is in `docs/milestone-2-room-model-verification.md`.
- [x] Implement revised multiplayer acceptance and retain the original protocol evidence. The subsequent client-lifecycle audit supersedes the earlier unconditional completion claim; M2 corrections were subsequently protected by checkpoint `dda3669`, and the user explicitly authorized M3.

### M2 client-lifecycle corrections — 2026-11-08

- [x] **M2-16: Close the six final-audit blockers.** Create/join can repeat after leave; refresh/resume locks membership forms; interrupted ready/settings/start state is reconciled without replay; interrupted leave does not reclaim the departed identity; host visibility is configurable and previewed; dirty settings survive unrelated snapshots. Regression and browser tests verify these workflows.
- [x] Preserve `hidden` semantics despite author CSS and retain countdown-cancellation notices across duplicate snapshots; both were reproduced by browser acceptance.
- [x] Load optional `.env` during start/dev with exported-variable precedence, verified by startup tests; preserve the server’s unchanged 30-second recovery policy.
- [x] Verify all 59 Node tests and 13 real Chromium acceptance tests without skipping cases or weakening existing assertions. See `docs/milestone-2-room-model-verification.md` for scope, commands, environment and results.
- [x] M3 implementation explicitly authorized by the user after the reviewed M2 checkpoint `dda3669`. This authorization is recorded independently of prior test results.

## Milestone 3 — Authoritative gameplay (core implemented; final online acceptance pending)

### Game engine and synchronisation

- [x] **M3-01: Define authoritative game state and legal transitions.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-12, M2-14. Definition of Done: engine states and transition guards cover countdown, choosing, locked, reveal, next round, finished, and abort.
- [x] **M3-02: Implement pure Prisoner's Dilemma payoff calculation.** Priority: Critical. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M3-01. Definition of Done: all four choice pairs have tested scores and no browser determines results.
- [x] **M3-03: Submit and lock hidden choices server-side.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M3-01, M3-02, M1-06. Definition of Done: choices are private until all active participants submit or the server deadline resolves missing moves; duplicate/late/invalid submissions are rejected.
- [x] **M3-04: Reveal choices simultaneously and synchronise score updates.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M3-03. Definition of Done: all active participants receive one ordered reveal and identical authoritative totals from every pairwise interaction.
- [x] **M3-05: Advance rounds and persist in-memory match history.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M3-04. Definition of Done: round number, all player choices, pairwise payoff sums, and individual totals are retained through final round.
- [x] **M3-06: Implement round timers and timeout policy.** Priority: High. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-11, M3-01. Definition of Done: the server publishes an authoritative deadline; timeout applies documented behavior exactly once.

### Gameplay UI, integrity, and recovery

- [x] **M3-07: Build cooperate/defect controls and locked-choice UI.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M3-03. Definition of Done: choice controls disable after submission and never display the opponent's choice pre-reveal.
- [x] **M3-08: Build round reveal, scoreboard, and match-history UI.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M3-04, M3-05. Definition of Done: displayed round history and totals match server state after every reveal.
- [x] **M3-09: Build final match summary and return/play-again flow.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M3-05. Definition of Done: winner/tie, totals, history, and safe lobby return are shown after a final round.
- [x] **M3-10: Enforce anti-cheat and complete game-state validation.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M3-01 through M3-06. Definition of Done: client cannot choose for another player, alter scores, submit outside state, replay old events, or advance the game.
- [x] **M3-11: Handle in-match disconnect and reconnect recovery.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Full day. Dependencies: M1-08, M3-01 through M3-10. Definition of Done: documented shared pause/recovery/abort policy works; reconnect gets redacted current state without leaking a hidden choice.
- [ ] **M3-12: Test complete matches and adverse gameplay paths.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Full day. Dependencies: M3-01 through M3-11. Definition of Done: tests cover all payoff pairs, simultaneous reveal, timers, duplicates, disconnects, reconnects, final round, and malformed events.
- [ ] **M3-13: Review gameplay logs, performance, refactoring, and documentation.** Priority: Medium. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M3-12. Definition of Done: state transitions are traceable, no client-authoritative path remains, and project docs are updated.

### M3 acceptance and staging preparation

- [x] Verify that one ready player cannot start, two can complete a match, and three and twenty players retain the full roster with two ready members.
- [x] Implement deadline defaults, all-player round acknowledgement, terminal return, and explicit abort policy without dropping active participants into observer roles.
- [x] Preserve the same locked move through network recovery, including a lost credential-rotation response and receipt confirmation.
- [x] Add incremental history delivery and retain complete history on recovery without silent truncation.
- [x] Prepare production origin checks, resource bounds, safe health endpoint, graceful shutdown, startup retry feedback and beginner Render instructions.
- [x] Update compatible dependencies within existing ranges and record runtime versus development-only audit findings.
- [x] Prepare local and staging browser coverage for two rounds with 20 automated WebSocket clients, independent scores, hidden choices, room reset and cleanup.
- [x] Exercise 360px Chromium touch emulation with long names, round history selection and rematch controls. Reuse history options and compute competition ranks once per publish.
- [x] Validate the Render-assigned origin locally and add the project skill `$prepare-render-staging`. Online acceptance remains open.
- [ ] Create/deploy Render staging after separate user approval and user-performed GitHub publication.
- [ ] Complete online 2/3/20-player, independent-device/network, restart, cleanup and manual acceptance. Record exact human versus automated coverage.
- [ ] Close M3 only after final acceptance. M3-12 and M3-13 remain open for online evidence and the final completion review. Their automated/local review portions are recorded in `docs/milestone-3-verification.md`.

## Milestone 3.5 — Gameplay refinement and screen navigation (12/12 complete, 100%)

M3.5-01 proceeded on user instruction while M3 online acceptance remains pending. This does not close M3. Use the [gameplay rules](docs/gameplay-rules.md), [screen plan](docs/interface-navigation.md) and [acceptance plan](docs/pre-m4-architecture-review.md#future-acceptance-plan). Follow the proposed order below. Dependencies use the M3.5 task suffix. Each task includes its acceptance criteria.

- [x] **M3.5-01** [Mapped D01–D15](docs/pre-m4-architecture-review.md#m35-01-acceptance-map) to scenarios, server events, recipient projections and client controls. D14–D15 are assigned to M4. Runtime verification remains with the implementing tasks.
- [x] **M3.5-02** *(Requires 01)* Map D01–D06 and D13 to scoring inputs, outputs and expected totals. Check full participation against the existing pairwise matrix and partial participation against the approved examples. [Contract and worked cases](docs/gameplay-rules.md#m35-02-scoring-contract) cover full pairwise scores, submitted votes, unavailable components and No Decision. Engine tests compare 5,080 vote combinations against the independent pair matrix, including partial rounds. D06 tests distinguish a silent subset from room-wide silence. Numerical tests cover all four collective outcomes, full per-member awards, 50/50 hybrid scoring, fallback and silence.
- [x] **M3.5-03** *(Requires 01)* [Editable submissions and authoritative closure](docs/m3-gameplay-contract.md). The host sees “All players have voted” after full participation and can close or wait. Private choice versions prevent stale retries. Server closure and expiry resolve once. At that stage M3 participation flags, timeout scoring and recovery pause were retained. Later M3.5 work superseded them.
- [x] **M3.5-04** [Abstentions, voting ties and No Decision](docs/m3-gameplay-contract.md). Verified zero awards, unchanged standings and completed history through the final round. Proceeded on user instruction with M3.5-02 partial. Only submitted pairs contribute to the individual component.
- [x] **M3.5-05** *(Requires 03, 04)* Preserve original deadlines and recover the correct round, choice and results across disconnects under D09–D10.
- [x] **M3.5-06** *(Requires 02, 04, 05)* Provide host selection of all three scoring modes. [Server settings](docs/m3-gameplay-contract.md#m35-06-scoring-settings) preserve mode and membership through recovery. Verified host permissions, roster validation and client agreement on awards.
- [x] **M3.5-07** *(Requires 05, 06)* Show round points and cumulative scores in the leaderboard. Revealed moves, abstentions, last-round points and totals appear together. Verified finite completion, duplicate acknowledgements and round-bound unlimited host termination with current controls. Verified team-mode standings in Chromium and two-round cumulative totals at 2, 3 and 20 players.
- [x] **M3.5-08** *(Requires 05, 07)* Preserve session identity, authoritative state and recovery across navigation and refresh.
- [x] **M3.5-09** *(Requires 06, 08)* Separate Home, Create Room, Join Room and Lobby. Verify permissions, readiness, countdown and leave.
- [x] **M3.5-10** *(Requires 07, 08, 09)* Separate Active Game and Match Completion. Verify history, mobile controls, aborted results and rematch. Current UI regression plays a second match in the same three sessions and checks fresh readiness, standings and history. Verified the [approved layout](docs/interface-navigation.md#approved-active-game-direction), restricted navigation, recovery of interrupted results and the host return to Lobby.
- [x] **M3.5-11** *(Requires 10)* Evaluate 2, 8, 20, 32, 40 and 60 participants in stages. Record latency, traffic, memory and recovery against documented thresholds. [Capacity decision](docs/pre-m4-architecture-review.md#m35-11-capacity-decision) keeps the default at 20 and the configured ceiling at 32. All 18 local size/mode trials, two simultaneous timed rooms and three long-history browser cases passed. The [final regression limits and measurements](docs/pre-m4-architecture-review.md#final-local-capacity-checks) cover all modes and the M3.5-10 completion screen.
- [x] **M3.5-12** *(Requires 01–11)* Review regressions, disclosure, performance, error handling, logs and documentation. Record automated and browser results, measured limits and remaining risks. Stop for approval before M4. Interim local regression passed 109 Node tests and 27 Chromium tests, with four targeted browser cases rerun after the vote and rematch changes. The subsequent scoring settings regression passed 110 Node tests and 27 Chromium tests, including log disclosure checks and recovery. All six 20-round concurrent guest recovery probes passed again. Scoring regression passed 117 Node and 29 Chromium tests after adding team history to serialized results. Screen regression passed 120 Node and 33 Chromium tests, including three 1,000-round recovery fixtures. [Final local acceptance](docs/pre-m4-architecture-review.md#m35-12-local-acceptance) passed with 122 Node and 34 Chromium tests after the privacy and delayed confirmation fixes.

## Milestone 4 — Identity, profiles, statistics, Personal Analysis and reporting (unstarted)

M3.5 completion and separate approval precede M4. Apply D13–D15 to persistence design. Review durable storage, migration, backup and recovery before introducing a database. Retain avatars, behaviour analysis, badges and achievements.

### Persistence and profile UX

- [ ] **M4-01: Design SQLite schema and migration strategy.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M3-12, M3.5-12. Definition of Done: schema covers profiles, match summaries, rounds, achievements, versions, indexes, and rollback/backup guidance.
- [ ] **M4-02: Implement database connection, migration, and error boundary.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M4-01, M1-06. Definition of Done: startup applies migrations safely, errors are logged, and database files are excluded from Git.
- [ ] **M4-03: Create profile identity and nickname validation.** Priority: High. Risk Level: High. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-02. Definition of Done: nickname length/character rules are server enforced and a stable profile identifier is used.
- [ ] **M4-04: Add avatar selection with safe asset constraints.** Priority: Medium. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M4-03. Definition of Done: allowed avatars render safely; arbitrary remote upload/URL injection is rejected unless a separate upload design is approved.
- [ ] **M4-05: Build profile page and local-storage session preference.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-03, M4-04. Definition of Done: profile displays and edits safely; local storage contains only documented non-sensitive preferences.

### Statistics, analysis, and achievements

- [ ] **M4-06: Persist completed match and round history.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M4-02, M3-09. Definition of Done: completed matches are stored transactionally once and can be retrieved by profile.
- [ ] **M4-07: Calculate profile statistics.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-06. Definition of Done: matches, wins, losses, draws, totals, cooperation/defection counts, and rates are tested against known histories.
- [ ] **M4-08: Implement explainable behaviour analysis and badges.** Priority: High. Risk Level: Medium. Difficulty: Hard. Estimated Time: Half day. Dependencies: M4-07. Definition of Done: rule thresholds are documented, deterministic, and display the evidence behind each badge.
- [ ] **M4-09: Implement achievement definitions and idempotent unlock tracking.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-06, M4-07. Definition of Done: each unlock condition is tested; an achievement cannot be awarded twice.
- [ ] **M4-10: Build statistics, history, and achievement views.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-07 through M4-09. Definition of Done: empty, loading, error, and populated states are accessible and match persisted data.

### Personal Analysis and facilitator reporting

- [ ] **M4-13** Preserve scoring version, settings, final decisions, abstentions, No Decision and reproducible outcomes in history. Verify mode and room-size comparisons against approved metrics.
- [ ] **M4-14** Provide private Personal Analysis and history from Home. Verify identity and deny cross-player access.
- [ ] **M4-15** Provide a separate facilitator/group report including No Decision. Verify access, visibility and retention against D14–D15.

### Quality and documentation

Include M4-13 through M4-15 in the following acceptance and review tasks.

- [ ] **M4-11: Test persistence, privacy, and data edge cases.** Priority: High. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M4-01 through M4-10. Definition of Done: tests cover migrations, duplicate writes, missing profiles, corrupt/local storage data, and unauthorized profile access.
- [ ] **M4-12: Review database performance, security, refactoring, and documentation.** Priority: Medium. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M4-11. Definition of Done: indexed queries are profiled, sensitive data policy is documented, and README/TODO/CHANGELOG are current.

## Milestone 5 — AI opponents (0% complete)

Apply the approved submission, disclosure, abstention and scoring contracts to strategy tests and simulation statistics.

### AI framework and strategies

- [ ] **M5-01: Define the AI strategy interface and deterministic test harness.** Priority: Critical. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M3-02, M3-12. Definition of Done: all strategies receive only permitted match history/context and return one valid move; seeded randomness is testable.
- [ ] **M5-02: Implement Always Cooperate.** Priority: High. Risk Level: Low. Difficulty: Easy. Estimated Time: 30 min. Dependencies: M5-01. Definition of Done: strategy always returns cooperate in unit tests.
- [ ] **M5-03: Implement Always Defect.** Priority: High. Risk Level: Low. Difficulty: Easy. Estimated Time: 30 min. Dependencies: M5-01. Definition of Done: strategy always returns defect in unit tests.
- [ ] **M5-04: Implement Random strategy with injectable RNG.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M5-01. Definition of Done: seeded tests demonstrate only valid moves and predictable sequences.
- [ ] **M5-05: Implement Tit For Tat.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M5-01. Definition of Done: cooperates first and mirrors the opponent's prior move.
- [ ] **M5-06: Implement Grim Trigger.** Priority: High. Risk Level: Medium. Difficulty: Easy. Estimated Time: 1 hour. Dependencies: M5-01. Definition of Done: cooperates until the opponent defects, then defects thereafter.
- [ ] **M5-07: Implement Pavlov.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M5-01, M3-02. Definition of Done: behavior follows the documented win-stay/lose-shift rule against all payoff outcomes.
- [ ] **M5-08: Implement Adaptive AI with bounded, documented adaptation.** Priority: High. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M5-01, M5-02 through M5-07. Definition of Done: adaptation uses only match data, has deterministic tests, and cannot emit invalid moves.

### Modes, UI, and quality

- [ ] **M5-09: Add server-authoritative Human-vs-AI match setup.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-11, M3-01, M5-01. Definition of Done: a human can select an allowed strategy and complete a match through the same engine.
- [ ] **M5-10: Add AI-vs-AI simulation mode.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M5-01 through M5-08. Definition of Done: selected strategies complete bounded matches without browser choice controls.
- [ ] **M5-11: Add AI selection and strategy-explanation UI.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M5-09. Definition of Done: choices are accessible, descriptions are accurate, and unavailable modes are not selectable.
- [ ] **M5-12: Integrate AI match results with statistics safely.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M4-06, M5-09. Definition of Done: AI matches are labelled and counted according to documented profile-statistics policy.
- [ ] **M5-13: Test strategies, simulations, failures, performance, and documentation.** Priority: High. Risk Level: Medium. Difficulty: Hard. Estimated Time: Half day. Dependencies: M5-01 through M5-12. Definition of Done: strategy matrices, long simulations, invalid configuration, and UI flows pass; docs and changelog are updated.

## Milestone 6 — Product polish and deployment (0% complete)

### Responsive UI and interaction

- [ ] **M6-01: Establish responsive layout rules for desktop, tablet, and mobile.** Priority: High. Risk Level: Medium. Difficulty: Hard. Estimated Time: Half day. Dependencies: M2-15, M3-13, M4-12, M5-13. Definition of Done: core pages meet documented breakpoints with no horizontal overflow or inaccessible controls.
- [ ] **M6-02: Optimise touch targets and mobile gameplay interactions.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M6-01. Definition of Done: key actions meet touch-size guidance and gameplay is usable on a representative phone viewport.
- [ ] **M6-03: Implement system-aware dark and light themes.** Priority: Medium. Risk Level: Low. Difficulty: Medium. Estimated Time: Half day. Dependencies: M6-01. Definition of Done: theme preference persists, contrast passes checks, and no state is conveyed by color alone.
- [ ] **M6-04: Add reduced-motion-safe gameplay and UI animations.** Priority: Medium. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M3-08, M6-01. Definition of Done: reveal/countdown transitions do not delay authoritative state and respect `prefers-reduced-motion`.
- [ ] **M6-05: Add optional sound effects with mute persistence.** Priority: Low. Risk Level: Low. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M6-01. Definition of Done: sounds have user control, do not autoplay unexpectedly, and mute setting persists.
- [ ] **M6-06: Add keyboard shortcuts and full keyboard navigation.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M6-01. Definition of Done: all controls are operable by keyboard; shortcuts do not conflict with text input or browser functions.
- [ ] **M6-07: Complete accessibility semantics, focus, contrast, and screen-reader review.** Priority: High. Risk Level: Medium. Difficulty: Hard. Estimated Time: Full day. Dependencies: M6-01 through M6-06. Definition of Done: automated checks and manual keyboard/screen-reader passes identify no critical issues.
- [ ] **M6-08: Standardise actionable error, offline, and loading states.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M1-06, M1-08, M6-01. Definition of Done: every networked page displays accessible loading, recoverable error, and reconnect feedback.

### Performance, security, deployment, and release

Repeat M3.5 capacity and navigation checks under release conditions. Include M4 report privacy and screen accessibility. Use measured limits for release claims.

- [ ] **M6-09: Profile and optimise browser rendering and Socket.IO traffic.** Priority: High. Risk Level: Medium. Difficulty: Hard. Estimated Time: Half day. Dependencies: M6-01, M3-13. Definition of Done: measured page/render/event baseline exists and avoidable reflows, redundant events, and oversized payloads are removed.
- [ ] **M6-10: Complete production security review.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Half day. Dependencies: M1-06, M4-12, M5-13. Definition of Done: origin policy, headers, rate/abuse controls, dependency audit, error leakage, and data handling have documented mitigations.
- [ ] **M6-11: Add deployment configuration for Render Free Tier.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: 2 hours. Dependencies: M6-09, M6-10. Definition of Done: build/start settings, environment variables, health check, persistent-data limitations, and rollback procedure are documented and tested.
- [ ] **M6-12: Run cross-browser, device, load, and release acceptance testing.** Priority: Critical. Risk Level: High. Difficulty: Hard. Estimated Time: Full day. Dependencies: M6-01 through M6-11. Definition of Done: supported-browser/device matrix, shared matches across the verified release capacity range including 2–20 players, reconnects, AI, profiles, accessibility, and production smoke tests pass.
- [ ] **M6-13: Complete final refactoring, operational documentation, and release notes.** Priority: High. Risk Level: Medium. Difficulty: Medium. Estimated Time: Half day. Dependencies: M6-12. Definition of Done: no known critical bugs remain; README, deployment/operations guide, TODO, and CHANGELOG are finalised.

## Technical debt and audit findings

- [x] **TD-01: Replace ad-hoc `console.log` with structured logging.** Resolved in M1-06 with structured JSON logging for startup, connection, rejection, disconnect, and liveness events.
- [x] **TD-02: Resolve legacy prototype disposition.** Resolved in M1-09: prototypes are retained unchanged, deprecated from deployment, and documented in `docs/legacy-prototypes.md`.
- [x] **TD-03: Remove fragile single-page DOM assumptions as pages are added.** Resolved in M2-15: connection-status rendering now safely does nothing when a page does not include `#connection-status`.
- [ ] **TD-04: Establish test, lint, and review automation.** Partially addressed by M1-11 and M1-13. Current impact: `npm test` and documented review gates exist, but linting and enforced CI/pre-merge automation do not.
- [x] **TD-05: Improve minimal project documentation.** Resolved in M1-14 with setup, runtime, architecture, environment, verification, workflow, and changelog documentation.

## Requirements traceability

Milestone requirements are tracked above: Milestone 1 includes Express, Socket.IO, configuration, environment variables, logging, error handling, validation, reconnect, heartbeat, static serving, structure, Git, documentation, and testing. Milestones 2–6 include every listed lobby, gameplay, profile/statistics, AI, responsive-design, accessibility, performance, security, testing, documentation, and deployment requirement. Every milestone ends with explicit testing, error-handling/logging review, refactoring/performance review, and documentation work.

**Approval gate:** Stop after each milestone. Obtain approval before implementing the next milestone or making architecture-breaking changes.

Traceability follow-up before later milestones: Persistent global leaderboard remains future scope. M3 includes the all-participant match leaderboard. Other pending allocations include leaderboard, random/behaviour matchmaking, research mode, and notifications still need explicit task allocation; do not implement them during M2.
