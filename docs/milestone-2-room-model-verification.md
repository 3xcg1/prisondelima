# Milestone 2 Verification and Final Review

Latest verification: 2026-11-08. M2 implementation and scoped acceptance are ready for user sign-off; M3 remains unstarted.

The earlier records and completion claims below are historical. The final client-lifecycle acceptance record supersedes their test counts, browser limitations, and unconditional completion conclusions.

> The dated M2-01 through M2-15 records below describe the original two-player revision. The corrective M2 acceptance record at the end supersedes its room-capacity and start-threshold claims. M2 is not complete until that revised checklist passes.

## Automated checks

`npm test` passed all 25 tests, covering the transport baseline, room model, create/join validation, host authorization, leave/migration, client-side form validation, and ready-state updates. The two-client join integration check verifies both the host and joining client receive the updated roster.

## Manual room-model smoke check

Ran a direct Node.js check against `server/room-model.js` that:

1. Created a room record with a server-supplied code and host identity.
2. Registered it and confirmed its socket lookup.
3. Serialized public state and confirmed it did not expose `socketId`.
4. Emptied the room, invoked cleanup, and confirmed the registry and socket index no longer contained it.

Result: passed. This direct check verifies the M2-01 model primitives; it does not exercise a lobby UI, which remains future M2 work.

## M2-02 room-creation checks

The M2-02 tests cover room-code collision retries and exhaustion, active-room capacity, server-assigned host identity, public-state redaction, invalid display names, forged client fields, and repeated create attempts.

For the manual server check, started the app with `npm start`, then connected a Socket.IO client to `http://127.0.0.1:3000`. The client received HTTP 200 from `/`, created a room through `room:create`, verified the six-character code and host flag, confirmed the room payload omitted `socketId`, and confirmed a second create returned `ALREADY_IN_ROOM`. Result: passed. The development server was then stopped.

`npm run build` was attempted per the project workflow; this project has no build script.

## M2-03 two-client manual check

Started the app with `npm start` and connected two independent Socket.IO clients, representing two browser tabs. Client 1 created a room; client 2 joined with the generated code in lowercase. Client 2 received a two-player public snapshot with the original host marker, both connected flags, and the expected player order. Result: passed. The development server was then stopped.

## M2-04 two-client host authorization check

Started the app with `npm start`, created a room from client 1, and joined from client 2. Client 1 changed visibility to `public` and received `room:settings:updated`. Client 2's valid visibility update and `room:start` attempt both returned `FORBIDDEN`. Client 1's start attempt returned `ROOM_NOT_READY` because the players were not ready. Result: passed. Both clients were disconnected and the development server was stopped.

## M2-05 two-client leave check

Started the app with `npm start`, connected two independent Socket.IO clients, and had client 1 create a room and client 2 join it. Client 2 emitted `room:leave` with `{}` and received `room:left` with `closed: false`; client 1 received `room:updated` showing only the host. Client 2 then successfully created a fresh room, confirming its old socket membership was cleared. Result: passed.

## M2-06 two-client host migration check

Started the app with `npm start` and connected two independent Socket.IO clients. Client 1 created a room, client 2 joined, and client 1 explicitly left. Client 2 received `room:updated` showing itself as host and successfully changed room visibility, confirming the migrated host permission. Client 1 received `room:left` with `closed: false`. Result: passed. Unexpected disconnect and reconnect recovery was added in M2-13.

## M2-07 lobby navigation check

Automated static-page checks verify `/` links to `/lobby.html`, `/lobby.html` serves successfully, the lobby exposes Create Room and Join Room section links, and the page has a return-to-home link. A browser binary is unavailable in the current environment, so the requested visual browser check could not be performed here.

## M2-08 create/join form check

Automated tests cover trimmed display names, the 24-character limit, control-character rejection, room-code normalization, invalid code rejection, lobby form markup, and existing Socket.IO room creation/join behavior. The browser binary remains unavailable, so visible form feedback could not be manually inspected in a browser. M2-09 later added the synchronized waiting-room view.

## M2-09 synchronized waiting-room roster check

The automated two-client join check subscribes both the existing host and joining client to `room:updated` before joining. Both receive the same authoritative two-player roster, while the joining client also receives its `room:joined` acknowledgement.

For the live two-client check, client 1 created a room and client 2 joined. Both received the same roster containing host/player roles, `ready: false`, and `connected: true`. Client 2 then left and client 1 received the reduced roster. Result: passed. The lobby renderer displays host/player role, ready/not-ready state, and connected/disconnected state from the public room snapshot; unexpected disconnect recovery was added in M2-13.

## M2-10 ready/unready synchronization check

Automated tests verify boolean payload validation, socket-derived membership, waiting-room enforcement, and ready/unready broadcasts. The two-client manual check toggled host and guest ready on and off in turn; after each request, both clients received identical snapshots with the expected per-player `ready` values. Readiness updates are unavailable outside the waiting state.

## M2-11 host match-settings check

`npm test` covers the rounds/timer allowed values, custom-round boundaries, malformed setting payloads, host-only authorization, waiting-room-only updates, and matching snapshots delivered to both clients. A live two-client Socket.IO check set 20 rounds and a 60-second timer as host; both clients received identical `room:updated` snapshots and the host received `room:settings:updated`. A guest attempt to change settings returned `FORBIDDEN`. Result: passed. Browser-level visual inspection was not performed.

## M2-12 gated start and countdown check

Automated two-client coverage verifies a one-player start and a start with one unready player both return `ROOM_NOT_READY`; after both members are ready, both receive identical countdown ticks `[3, 2, 1]` and the same `room:started` snapshot with state `in_match`. Explicit leave during countdown returns the remaining room to `waiting` and cancels the countdown. The UI disables the host start control until both connected players are ready and renders the synchronized countdown/start state. A live two-client check repeated the blocked-start cases, then readied both players and confirmed identical ticks and final snapshots. Result: passed.

## M2-13 unexpected disconnect and lobby recovery check

Automated coverage validates a private exact-shape reconnect token, preserves the same player identity/readiness during rebind, rotates the token, rejects replayed tokens and old socket IDs, migrates host authority to the connected guest, and expires disconnected players after 30 seconds. A live two-client check created and joined a room, disconnected the host transport unexpectedly, and observed the guest become host while the old host remained visibly disconnected. A fresh client resumed with the host's private token and received the same player ID and room snapshot; the promoted host remained host. Replaying the old token returned `INVALID_RECONNECT_TOKEN`. Result: passed. Disconnecting during M2-12 countdown cancels countdown; unexpected disconnect during `in_match` remains M3 recovery work.

## M2-14 lifecycle, permissions, and edge-case coverage

Added regression tests for grace-window boundary behavior, expiry of a disconnected guest while retaining the host, slot reuse after expiry, rejection of new joins during countdown and `in_match`, and denial of readiness/settings actions from the old socket after a member has resumed on a new socket. Existing automated coverage continues to check code generation and validation, full-room rejection, explicit leave and host migration, readiness synchronization, allowed/invalid settings and host permissions, gated start/countdown/cancellation, reconnect-token rotation/replay rejection, and grace expiry. `npm test` passes all 39 tests, including multi-client Socket.IO integration scenarios; `git diff --check` passes.

The environment has no browser binary, so a visual two-browser UI review could not be performed. The original integration tests connect independent Socket.IO clients and assert matching authoritative room snapshots. This conclusion was superseded by the corrective M2 findings below.

## M2-15 final review

Reviewed the complete M2 room model, services, Socket.IO handlers, browser lobby, tests, TODO, README, architecture, changelog, and verification record. Consolidated host promotion into one room-model helper while retaining connected-only host succession after unexpected disconnect and ordinary earliest-member succession after leave/expiry. The integration suite also checks that a joiner becomes host when the sole host is still disconnected. Room lifecycle logs now carry room state, player count, and active-room count where relevant. The shared connection-status renderer now safely handles pages without `#connection-status`; tests cover both absent and present elements. Renamed the mixed transport/lobby integration test file to `application-integration.test.js` to match its scope.

The original review concluded no M2 correctness regression; that conclusion was superseded by the corrective M2 findings below. In-match reconnect/disconnect policy, gameplay state, choices, scores, and match timers remain deferred to M3.

## Corrective M2 multiplayer acceptance — 2026-10-02

The revised contract is 3–20 players by default, with `MAX_ROOM_PLAYERS` configurable from 3 through 32. Starting remains a lobby operation and requires at least three connected, ready players. This work does not add pairing, gameplay, or matchmaking behavior.

### Automated verification

`npm test` passes 45 tests. Coverage includes a synchronized three-player roster, independent ready/unready states across three clients, rejection with fewer than three ready members, start/countdown with three members, 20-player capacity and 21st-player rejection, explicit guest and host leave, 3+ host migration, explicit-leave credential invalidation, unexpected guest/host disconnect restoration, player ID/readiness/settings preservation, duplicate prevention, token rotation and replay rejection, grace expiry, and countdown/in-match lifecycle protections. The lobby static check verifies the visible Leave Room control. `git diff --check` and JavaScript syntax checks pass.

### Live multi-client verification

- Three independent Socket.IO clients joined one room and received identical authoritative three-player snapshots.
- A guest explicitly left; the remaining members immediately received the reduced roster. The departed player's reconnect credential returned `INVALID_RECONNECT_TOKEN`.
- The host transport was disconnected unexpectedly. The remaining guest became host, and a fresh client restored the original host player ID with a rotated credential. The room contained no duplicate, and other members received the identical restored snapshot. Replaying the stale token returned `INVALID_RECONNECT_TOKEN`.
- Twenty clients occupied one room; all 20 received the same final roster. Client 21 received `ROOM_FULL`.

These live checks used independent Socket.IO clients rather than browser tabs. No browser executable is installed in this environment, so clicking the Leave Room button and observing the browser's automatic transport reconnect could not be manually exercised. The visible button markup and its client event wiring were inspected and are covered through the static UI check; the underlying room leave and resume protocol was exercised live and by automated integration tests.

### Remaining scope and technical debt

No M2 functional blocker remains after the automated and live protocol checks. The browser-level visual check is an environment limitation. Existing technical debt remains: process-local room state is lost on server restart, there is no lint/CI command, and production origin enforcement/security review remains future work. M3 gameplay and in-match recovery were not started.

## Final M2 client-lifecycle acceptance — 2026-11-08

### Corrections and evidence

- Create/join → leave → create/join works in the same page. Membership callbacks also lock both forms after refresh/resume and release them after failed recovery.
- Interrupted readiness, settings, and start actions are reconciled from resumed snapshots without replay; room controls pause while offline/recovering. Only one mutation is pending at a time. Interrupted leave discards local recovery eligibility; a lost acknowledgement cannot reclaim the departed player. If the request never reached the server, ordinary disconnect expiry applies.
- Host visibility controls and public/private preview are implemented. A combined settings payload validates visibility/rounds/timer before mutation and broadcasts one confirmed settings snapshot; old settings formats remain compatible. Integration tests verify authorization, validation, synchronization, and unchanged state after rejection.
- Dirty rounds/custom rounds/timer/visibility inputs survive unrelated roster/readiness snapshots. Previews remain authoritative. Successful save updates the draft baseline; room or host ownership changes reset it.
- Browser acceptance reproduced two additional defects and verified their fixes: author CSS overriding `hidden`, and duplicate roster snapshots erasing countdown-cancellation feedback.
- Start/dev now load optional `.env`; dedicated startup checks verify capacity configuration and exported-variable precedence. Room recovery expiry remains exactly the existing 30-second policy.

### Final automated results

| Check | Result |
| --- | --- |
| `npm test` | 59 passed, 0 failed, 0 skipped; approximately 3.9 seconds |
| Chromium acceptance (`npm run test:browser`) | 13 passed, 0 failed/skipped; approximately 52.2 seconds |
| `npm start` | Structured listening log; default capacity 20 and default heartbeat values |
| `npm run build` | Attempted; no build script exists (not a passing build) |
| JavaScript syntax and `git diff --check` | Passed |

All original 45 Node tests remain. Fourteen additional Node cases cover controller lifecycle/dirty drafts/pending-action errors, cancellation feedback, combined settings validation/permissions, and `.env` startup. No production test-only socket access or synthetic `room:resume` is used by the browser acceptance suite.

### Browser acceptance matrix

All cases passed in real headless Chromium 158.0.8127.18 using Playwright 1.65.0:

1. Create/leave/create and join/leave/join without reloading.
2. Host/guest visibility and settings synchronization, dirty draft preservation, and guest controls actually hidden by CSS.
3–10. Automatic reconnect for ready/settings/start/leave, once with the outgoing request dropped and once with the server applying it but the response lost. Real Engine.IO WebSocket traffic is routed to the actual server, then interrupted. The production client retries and restores its own token; tests never emit resume on its behalf.
11. Refresh restores identity/readiness and disables create/join during membership.
12. A browser leaves the origin; the real server timer removes the disconnected player after 30 seconds. Returning with the stale credential shows failed recovery, releases the forms, and permits joining again.
13. Four browser clients verify the minimum-three-ready gate, countdown cancellation when the fourth leaves, rejoining, and the eventual shared `in_match` boundary.

The suite starts an isolated server on port 3107, capacity 20, with 1-second heartbeat interval/timeout for deterministic transport failure detection. It does not shorten the recovery grace period. Node integration coverage separately retains 20-player capacity and player-21 rejection, credential replay/stale socket rejection, and host succession/state preservation.

Host and guest full-page screenshots were captured by the settings acceptance test and visually inspected: synchronized previews are readable, host controls are present only for the host, and membership forms are disabled. Screenshots are generated under ignored `test-results/`; they are not committed or required as source files. There were no browser page errors in the final run. Cross-browser/mobile/screen-reader certification remains M6 work; no human user sign-off is claimed.

### Reproducing browser verification

Normal setup on a machine with browser prerequisites:

```bash
npm install
npx playwright install --with-deps chromium
npm run test:browser
```

This environment originally lacked browser executables and Linux libraries. Chromium was downloaded with `PLAYWRIGHT_BROWSERS_PATH=/tmp/prison-dilemma-browsers`. The standard Linux dependency installer could not use sudo. Required Ubuntu 22.04 libraries were instead downloaded/extracted into `/tmp/prison-browser-deps/extracted` without changing system packages. The verified session command was:

```bash
LD_LIBRARY_PATH=/tmp/prison-browser-deps/extracted/usr/lib/x86_64-linux-gnu \
PLAYWRIGHT_BROWSERS_PATH=/tmp/prison-dilemma-browsers npm run test:browser
```

Both `/tmp` locations are ephemeral, external to repository source. Missing-library launch failures and intermediate acceptance failures were resolved before the final passing run; they were not skipped or reclassified as passes. Traces are retained on browser-test failure.

### Status and remaining work

All six final-audit blockers are addressed and scoped required acceptance cases are verified. M2 is ready for user sign-off; the earlier unconditional milestone closure is replaced by this evidence-based status. M3 is not started or automatically approved.

Production/security debt remains: process-local room state, origin enforcement, lint/CI and deployment work. `npm audit --json` reports four findings in existing production dependencies: body-parser (high), engine.io (high), proxy-addr (critical), and qs (moderate). This change adds development-only Playwright and does not upgrade those packages; review their reachable impact and remediate separately. In-match recovery/cleanup is outside M2. Before M3-01, clarify how 3–20-player rooms produce the specification’s two-player gameplay.
