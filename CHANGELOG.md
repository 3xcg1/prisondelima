# Changelog

All notable changes to this project are documented here.

## M3.5 — Local acceptance complete

- Prevent delayed private confirmations from reverting a player's newer choice while preserving counter resets for new rounds and rematches.
- Record 122 passing Node tests and 34 passing Chromium tests, the disclosure and logging checks, and remaining online verification limits. M4 remains unstarted.

## M3.5 — Local capacity acceptance

- Add a repeatable loopback capacity check for all three modes and simultaneous deadlines, plus isolated rendering limits for the final mobile screen. Existing room limits stay unchanged.

## M3.5 — Guest submission privacy

- Restrict open-round participation indicators to the host and each player's own confirmation. Keep other guests' progress out of expanded standings, reconnect snapshots and shared revision counts.
- Disable hidden host actions and test the host and guest views before and after reveal.

## M3.5 — Active Game and Match Completion

- Show decisions beside standings on desktop and above them on mobile. Identify the selected choice, local player and last scored round. Keep detailed leaderboard columns and round history available.
- Separate completion and interrupted outcomes from live controls. Restore the correct view after refresh and preserve host-controlled rematches.

## M3.5 — Navigation and room setup

- Separate Home, Create Room, Join Room and Lobby on one connection. Restore authoritative room and match state before allowing entry actions.
- Validate host configuration on room creation and assign teams in the lobby. Preserve name-only requests, refresh recovery, host permissions and explicit leave.

## M3.5 — Capacity evaluation

- Measure all scoring modes across six room sizes and exercise concurrent deadlines in two 60-player rooms. Verify scores and history after every guest reconnects.
- Check 1,000-round mobile history for each mode with production-length player IDs. Keep existing operational limits. See the [capacity decision](docs/pre-m4-architecture-review.md#m35-11-capacity-decision).

## M3.5 — Collective and hybrid scoring

- Add explicit two-team selection to the existing host form. Validate the full roster at save and start. Individual pairwise remains the default.
- Resolve final votes per team, award the full matrix value to each member and support exact half-point hybrid awards with single-component fallback.
- Include team outcomes and individual components in closed history and reconnect snapshots. Verify numerical results, abstentions, No Decision and shared standings.

## M3.5 — Server scoring settings and regression checks

- Include the active scoring mode in room, match and reconnect snapshots. Preserve legacy requests and reject unsupported modes atomically. At this stage only pairwise was playable.
- Exercise host permissions, settings during play and private data exclusion in gameplay logs.

## M3.5 — Rematch regression

- Play two complete matches in the same three browser sessions. Check that readiness, last-round awards, totals and history reset before the second match.

## M3.5 — Local capacity checks

- Measure multi-round edits, closure, advancement and history recovery across six room sizes, including simultaneous guest reconnections. Exercise the current mobile renderer with 60 players and 1,000 rounds in Chromium. Runtime room limits remain unchanged.

## M3.5 — Round results

- Show finalized moves inline with leaderboard points. Coalesce simultaneous acknowledgements, retain immediate final results and require the revealed round on unlimited end requests. Browser and server must use the same protocol version.

## M3.5 — Scoring verification

- Count only submissions from the specified roster. Test a silent group alongside a voting group without assigning teams or payouts.

- Separate the collective vote from individual points. Calculate pairwise totals in one pass over the roster after tallying. Verify against the payoff matrix across full and partial participation, including 60 players.

## M3.5 — Match leaderboard

- Show last-round points alongside cumulative totals. Distinguish unavailable pairwise awards from earned zeroes. Progression remains unchanged.

## M3.5 — Local capacity probe

- Coalesce concurrent first submissions and send subsequent choice edits privately. Added a local room probe for 2–60 clients while keeping the normal configuration range unchanged.

## M3.5-05 — Recovery during live rounds

- Preserve deadlines and editable choices across network loss. Restore completed results after closure. Retain the existing grace window, host permissions and abort rules.

## M3.5-04 — Abstentions and No Decision

- Missing moves now abstain. Completed history shows vote counts and outcomes. Nonempty ties yield Defect without changing individual moves. Empty rounds award zero, preserve standings and count toward match completion.
- Pairwise scoring uses submitted pairs. History displays a dash for unavailable awards and distinguishes them from earned zeroes.

## M3.5-03 — Editable choices and round closure

- Players can change their own choice until the server closes the round. Private choice versions reject delayed retries. After everyone submits, the host can close early or leave a timed round running. Untimed rounds require host closure.
- Updated [gameplay events](docs/m3-gameplay-contract.md) and engine, multiplayer and browser coverage. Timeout scoring and recovery rules remain unchanged.

## M3.5 acceptance planning — 2026-12-30

- Mapped D01–D15 to [acceptance cases](docs/pre-m4-architecture-review.md#m35-01-acceptance-map) for gameplay and later M4 coverage. No runtime changes.

## Pre-M4 planning — 2026-12-30

- Documented [target gameplay](docs/gameplay-rules.md), [screen navigation](docs/interface-navigation.md) and [open decisions](docs/pre-m4-architecture-review.md). Added unstarted M3.5 before M4 in the [roadmap](TODO.md). Existing runtime rules, limits and verification records are unchanged.
- Subsequently recorded user approval of D01–D15 and ordered the M3.5 tasks. Separated design requirements from technical implementation dependencies.

## M3 multiplayer start — 2026-12-30

- Allow the host to start with two connected, ready members. Larger matches still include the entire roster. The room capacity setting remains 3–32 with a default of 20.

## M3 Render preparation — 2026-12-28

- Validate the assigned HTTPS origin on Render when no override is configured. Added production configuration tests, corrected first-deploy instructions and added the repository skill `$prepare-render-staging`.

## M3 local acceptance and staging checks — 2026-12-28

- Reused competition ranks within a single broadcast while preserving personalized moves and history offsets. Updated round selection incrementally.
- Constrained page grids and wrapped long names for phone screens. Added mobile Chromium and two-round 20-client checks, including final room closure.
- Updated the free hosting comparison, recovery contract and current evidence. Public testing and persistent storage remain pending.

## M3 local multiplayer core and staging preparation — 2026-12-06

- Added one shared fixed-roster Option C match with all-player hidden moves, all-pairs scoring, authoritative reveals/deadlines, round acknowledgement, history, standings, summary and play-again.
- Added 30-second shared pause/recovery, locked-choice restoration, explicit abort on departure/expiry, and honest session-ended feedback after server replacement. Credential receipt confirmation handles lost recovery responses while retiring confirmed older credentials.
- Added incremental history delivery with full history on recovery, plus gameplay controls in the existing lobby page, preserving the current socket/session lifecycle.
- Prepared production HTTPS-origin enforcement for polling/WebSockets, payload/event limits, security headers, health endpoint, explicit binding, graceful shutdown, cold-start retry feedback and beginner-friendly Render instructions.
- Verified 97 Node cases and 20 Chromium cases, retaining M1/M2 regression coverage. Fixed the exact legacy error envelope and validated incremental terminal-history semantics during the final review.
- Render service creation, deployment and online multi-device acceptance remain pending separate approval. M3 final acceptance remains open. Local commits are coordinator-managed and all GitHub pushes are user-managed.

## Compatible dependency maintenance — 2026-12-05

- Updated runtime transitive dependencies within existing package ranges, including body-parser, engine.io, proxy-addr, qs, socket.io-adapter and ws. Compatible development client updates were also applied. Direct dependency declarations remain intact.
- Production-only npm audit reports zero findings. Three high development-only findings remain through the test client's ws dependency. The proposed forced breaking downgrade was left unapplied.
- Verified the updated dependencies with 93 Node cases and 16 Chromium cases, including existing M1/M2 acceptance, shared 3/20-player gameplay, real deadlines, recovery and server replacement.

## M2 client-lifecycle corrections — 2026-11-08

### Fixed

- Re-enable room forms after leave/closure/failed recovery and lock them during restoration and active membership.
- Pause room mutations offline, permit one pending mutation, and reconcile interrupted ready/settings/start actions from resumed snapshots without replay. An interrupted explicit leave clears local recovery eligibility.
- Add host-configurable visibility and a synchronized preview. Validate combined visibility/rounds/timer updates atomically while retaining both earlier payload formats.
- Preserve unsaved settings on unrelated snapshots, respect `hidden` in shared CSS, and preserve countdown-cancellation feedback across duplicate snapshots.
- Load optional `.env` in start/dev, retain exported-variable precedence, and ignore local environment variants and test artifacts.

### Verification and status

- All 59 Node tests and 13 real Chromium acceptance tests pass with no skipped cases. Existing tests are retained. Browser tests include genuine automatic transport reconnect, lost request/lost response cases, refresh, leave/rejoin, visibility, dirty settings, four-player countdown/cancellation, and actual 30-second expiry.
- Added development-only Playwright tooling and documented Linux browser prerequisites. Missing libraries initially blocked launch; local extraction under `/tmp` enabled verification without changing system packages.
- Earlier unconditional M2 completion claims are superseded: M2 implementation and scoped acceptance are verified and ready for user sign-off. M3 remains unstarted.
- Existing production dependency audit findings remain recorded technical debt: one moderate, two high, one critical. No broad dependency upgrade was applied.

## Corrective M2 — multiplayer room lifecycle — 2026-10-02

### Changed

- Replaced the two-player lobby cap with configurable `MAX_ROOM_PLAYERS` (default 20, supported range 3–32).
- Changed the lobby start gate to require at least three connected, ready players.
- Added a visible Leave Room control and verified intentional departure invalidates restoration eligibility.
- Kept unexpected disconnect recovery distinct: a private per-player reconnect token restores the same room member, readiness, and identity, then rotates after use.
- Expanded integration coverage for three-plus member roster/readiness/start flows, capacity and recovery lifecycle.

### Status

- Corrective M2 is complete after 45 passing automated tests and live 3-client/21-client protocol checks. Browser-level visual verification remains an environment limitation. No M3 gameplay was started.

## Milestone 2 — M2-15 final review — 2026-10-02

### Changed

- Centralized host promotion in the room model while preserving the distinct eligible-player rules for connected-only disconnect recovery and ordinary membership removal.
- Added room state, player count, and active-room count to lifecycle logs where relevant.
- Made connection-status rendering optional for pages without the shared status element and added UI regression tests.
- Renamed the mixed transport/lobby integration suite to `application-integration.test.js` and synchronized the README, architecture, TODO, and verification record with M2 completion.

### Status

- M2-01 through M2-15 are complete. The full test suite passes. In-match recovery, gameplay, and all other M3 functionality remain deferred to Milestone 3.

## Milestone 2 — M2-14 lifecycle and permission coverage — 2026-10-02

### Added

- Added regression coverage for disconnected-member expiry while retaining the connected host, freeing the room slot, and reuse of that slot.
- Covered recovery exactly at the 30-second grace boundary and rejection after a subsequent recovery window expires.
- Verified stale pre-reconnect socket IDs cannot change readiness or settings after the member is rebound to a new socket.
- Covered rejection of joins during countdown and in-match, alongside the existing create/join/full-room, leave/migration, readiness, settings, start/countdown, and recovery tests.

### Status

- M2-14 is implemented and verified by the full automated test suite. Browser-level UI review remains unavailable in this environment; multi-client Socket.IO integration coverage validates the shared server snapshots. M2-15 final review remains. In-match recovery remains M3 work.

## Milestone 2 — M2-13 lobby recovery — 2026-10-02

### Added

- Added a private rotating reconnect token and a 30-second lobby recovery window, preserving player identity, readiness, and settings.
- Marked unexpected disconnects in room snapshots, migrated disconnected host authority to the earliest-joined connected member, and removed players when recovery expires.
- Rebound resumed players to their new socket and rejected expired, replayed, and stale credentials/events; the browser retries briefly if the old connection has not closed yet.
- Cancelled the M2-12 countdown when a player unexpectedly disconnects and restored the room to waiting.

### Status

- M2-13 is implemented and verified. M2-14 lifecycle/edge-case test coverage and M2-15 final review remain. In-match recovery remains M3 work.

## Milestone 2 — M2-12 start gating and countdown — 2026-10-02

### Added

- Allowed only the host to start a room with exactly two connected, ready players.
- Added server-timed, synchronized 3–2–1 countdown events and the `in_match` start transition.
- Cancelled an active countdown and returned remaining members to waiting after an explicit leave.
- Added a host Start control and synchronized countdown/start feedback in the waiting room.

### Status

- M2-12 is implemented and verified. Lobby disconnect/reconnect recovery remains M2-13; gameplay is not part of this task.

## Milestone 2 — M2-11 host match settings — 2026-10-02

### Added

- Added host-only lobby controls for preset/custom/unlimited rounds and optional turn timers.
- Validated rounds (whole numbers 1–1000 or unlimited) and timers (30, 60, 90 seconds or none) on the server.
- Broadcast authoritative setting snapshots to all room members while preserving the host acknowledgement event.

### Status

- M2-11 is implemented and verified. Start countdown (M2-12) and unexpected disconnect/reconnect recovery (M2-13) remain outstanding.

## Milestone 2 — M2-10 ready state — 2026-10-02

### Added

- Added validated `room:ready:update` requests, resolved to the member associated with the sending socket and accepted only while the room is waiting.
- Broadcast the updated public room snapshot to every member after readiness changes.
- Added a waiting-room Ready/Unready control and displays the server-confirmed state for both players.

### Status

- M2-10 is implemented and verified. Match settings, countdown, and disconnect recovery remain later tasks.

## Milestone 2 — M2-09 waiting-room roster — 2026-10-02

### Added

- Broadcast authoritative `room:updated` snapshots to all room members when a player joins.
- Added a waiting-room roster showing names, host/player roles, connected state, and ready state, with membership-change announcements.
- Kept readiness transitions and unexpected disconnect/reconnect handling for their later tasks.

### Status

- M2-09 is implemented and verified with automated two-client membership checks.

## Milestone 2 — M2-08 create/join forms — 2026-10-02

### Added

- Added display-name and room-code inputs wired to `room:create` and `room:join`.
- Added client-side name/code validation, pending-state button disabling, room-code success messages, and safe server-error feedback.
- Added unit coverage for client normalization/validation and frontend markup checks.

### Status

- M2-08 is implemented and verified. Synchronized waiting-room state remains M2-09.

## Milestone 2 — M2-07 lobby navigation — 2026-10-02

### Added

- Added a lobby page with accessible Create Room and Join Room navigation choices and a link back home.
- Linked the home page to the lobby and added automated static-page/navigation checks.
- Kept room forms and waiting-room behavior for their later M2 tasks.

### Status

- M2-07 is implemented and verified. M2-08 owns create/join forms and client-side feedback.

## Milestone 2 — M2-06 host migration — 2026-10-02

### Added

- Explicit host departure promotes the remaining member with the lowest `joinOrder`.
- The updated public roster announces the new host; an empty room is removed.
- Added room-model and two-client integration coverage for host migration and the successor's host permissions.

### Status

- M2-06 is implemented and verified. Unexpected disconnect and reconnect recovery remain M2-13.

## Milestone 2 — M2-05 explicit room leave — 2026-10-01

### Added

- Added validated `room:leave` with socket-index based membership resolution, authoritative roster updates, and cleanup of Socket.IO room membership.
- Non-host departure updates remaining members; host migration was subsequently implemented in M2-06.
- Added tests for leave acknowledgements, stable not-in-room errors, room closure, and reuse of departed sockets.

### Status

- M2-05 is implemented and verified. Unexpected disconnect cleanup remains M2-13.

## Milestone 2 — Lobby and match setup — M2-01 — 2026-10-01

### Added

- Added the server-owned in-memory room record and bounded registry, including lifecycle states and transition guard, two-player capacity, active-room limit, socket membership lookup, and empty-room cleanup.
- Added a JSON-serialisable public-state projection that excludes socket IDs, reconnect credentials, and internal timestamps.
- Added automated coverage for room invariants, ownership, capacity, serialization, indexing, and cleanup.

### Status

- M2-01 is implemented and verified. Room network flows were added incrementally in their later M2 tasks.

## Milestone 2 — M2-02 room creation — 2026-10-01

### Added

- Added validated `room:create` and `room:created` Socket.IO events.
- Added six-character cryptographically generated room codes with collision retries and server-assigned host identity.
- Added safe errors for invalid display names, repeat room creation, capacity exhaustion, and room-code collisions.
- Added integration coverage and manual server verification for room creation.

### Status

- M2-02 is implemented and verified. Room joining and lobby UI remain unimplemented.

## Milestone 2 — M2-03 room joining — 2026-10-01

### Added

- Added validated `room:join` lookup and server-owned player membership with socket indexing.
- Added stable rejections for malformed and missing codes, rooms that are not joinable, full rooms, duplicate names, and sockets already in a room.
- Added `room:joined` with the joining client's public room snapshot. Existing-member broadcasts remain M2-09.
- Added two-client automated and manual verification.

### Status

- M2-03 is implemented and verified. Remaining lobby, host controls, and UI tasks are unimplemented.

## Milestone 2 — M2-04 host authorization — 2026-10-01

### Added

- Added socket-derived host authorization for room operations with stable `FORBIDDEN` errors.
- Added host-only room visibility updates and protected start requests; non-host setting changes and start attempts cannot mutate room state.
- Kept round/timer configuration and the ready-gated countdown for M2-11/M2-12.
- Added automated and two-client manual verification.

### Status

- M2-04 is implemented and verified.

## Milestone 1 — Application foundation — 2026-08-25

### Added

- Express server with static serving for the `public/` application.
- Socket.IO connection lifecycle with `connection:ready`, validated `connection:ack`, acknowledgement response, and safe `app:error` payload rejection.
- Validated runtime configuration and `.env.example` for server, origin, and heartbeat settings.
- Structured JSON logging, safe HTTP 404/error handling, and Socket.IO liveness-timeout logging.
- Browser connection/reconnect status feedback with bounded retry behavior.
- Socket.IO heartbeat interval and timeout configuration.
- Node built-in integration test suite, executed through `npm test`.
- Milestone 1 architecture, verification, legacy-prototype, and Git workflow documentation.

### Changed

- Classified root-level BroadcastChannel and WebRTC experiments as retained, deprecated, and not deployed through Express.
- Documented current frontend/backend ownership and deferred room/game/session responsibilities to later milestones.

### Verification

- Automated tests cover static serving, safe 404 behavior, socket handshake, invalid payload handling, and invalid configuration.
- Manual checks confirmed server lifecycle, browser reconnect behavior, multiple connections, and heartbeat timeout/recovery behavior.

### Known limitations

- No lobby, rooms, match setup, gameplay, profiles, AI, database, or deployment flow exists yet.
- No build script, lint script, or CI-enforced quality gate exists yet.
- Transport reconnect does not restore room, player-session, or game state.
