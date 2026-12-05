# Prisoner's Dilemma Online

An in-progress online multiplayer Prisoner's Dilemma game built with Node.js, Express, Socket.IO, HTML, CSS, and vanilla JavaScript.

## Current status

**M1 is complete. M2 corrections are implemented and acceptance-tested; user sign-off is pending.** Rooms support up to 20 players by default (configurable) and require at least three connected, ready players to start. The waiting room supports leave/create/join without reloading, host-configurable visibility, and automatic lobby restoration using a private player reconnect credential. M3 gameplay has not started.

Gameplay, in-match recovery, profiles, AI, and production deployment remain unimplemented. Lobby reconnect uses a private session token and 30-second recovery window; unexpected host disconnect migrates authority to the earliest-joined connected member. The waiting room displays room membership, ready/connection state, match settings, and countdown state from server snapshots. M2 lifecycle and permission edge cases are covered by automated multi-client tests. M3 has not started.

## Requirements

- Node.js 24 (the start/dev commands use `--env-file-if-exists`)
- npm

## Setup and run

```bash
npm install
cp .env.example .env
npm start
```

Open [http://localhost:3000](http://localhost:3000). The page should change from a connecting state to a connected state and display a server-assigned client ID.

For development with Node's watch mode:

```bash
npm run dev
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Starts the local Express and Socket.IO server. |
| `npm run dev` | Starts the server with Node watch mode. |
| `npm test` | Runs all 59 Node integration, model, client-controller, UI-status and startup tests. |
| `npm run test:browser` | Runs 13 real Chromium lobby acceptance tests against a separate local server. |

There is no build, lint, or CI command yet. `npm run build` is therefore expected to report that no build script exists.

## Environment

Copy `.env.example` to `.env` for local overrides. Start/dev load this optional file; exported environment variables take precedence. Never commit `.env` or credentials.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port. |
| `MAX_ROOM_PLAYERS` | `20` | Maximum players per room (3–32). |
| `NODE_ENV` | `development` | Runtime mode: `development`, `test`, or `production`. |
| `CLIENT_ORIGIN` | Unset (`null`); example file uses `http://localhost:3000` | Validated browser-origin configuration reserved for the production Socket.IO origin policy. Origin enforcement remains deferred to the production security review. |
| `SOCKET_PING_INTERVAL_MS` | `25000` | Socket.IO heartbeat interval in milliseconds. |
| `SOCKET_PING_TIMEOUT_MS` | `20000` | Socket.IO heartbeat timeout in milliseconds. |

Invalid values fail configuration validation safely during startup.

## Architecture

- `server/` owns Express setup, Socket.IO transport, configuration, validation, safe errors, structured logging, room state, create/join/leave flows, cleanup, and host authorization.
- `public/` owns the home/lobby pages, create/join forms, waiting-room display, ready controls, client input feedback, and browser connection-status UI. It does not own game or room state.
- `test/application-integration.test.js` covers static serving, the Socket.IO handshake, and multi-client room creation/joining/leaving, host authorization, readiness, settings, countdown, reconnect, and invalid-event cases. `test/milestone2-room-model.test.js` covers room limits, ownership, public serialization, host promotion, lifecycle, membership removal, and cleanup. `test/milestone2-ui.test.js` covers optional connection-status rendering.
- `docs/` contains the architecture, verification evidence, Git workflow, and legacy-prototype classification.

The current Socket.IO contract includes `connection:ready`, `connection:ack`, `connection:acknowledged`, `room:create`, `room:created`, `room:join`, `room:joined`, `room:resume`, `room:resumed`, `room:leave`, `room:left`, `room:ready:update`, `room:updated`, `room:closed`, `room:settings:update`, `room:settings:updated`, `room:start`, `room:countdown`, `room:countdown:cancelled`, `room:started`, and safe `app:error` responses. Explicit host leave promotes the earliest-joined remaining player; unexpected host disconnect promotes the earliest-joined connected player. The host can configure rounds, turn timers, and public/private visibility; confirmed settings are broadcast to all room members. Only the host can start a room with at least three connected, ready players; the server broadcasts the 3–2–1 countdown and start transition. Waiting-room recovery uses a rotating private player token and a 30-second grace period. See [Milestone 1 Architecture and Ownership](docs/milestone-1-architecture.md) for module and event ownership.

## Verification

Run:

```bash
npm test
```

The suite starts a temporary local server and verifies:

- Frontend static delivery and safe 404 responses.
- Socket.IO connection and acknowledgement lifecycle.
- Safe rejection of invalid Socket.IO payloads.
- Rejection of invalid configuration.
- Room-state invariants, capacity, ownership lookup, public serialization, and empty-room cleanup.
- Collision-aware room creation, server-assigned host identity, and safe room-create errors.
- Validated room lookup/join, duplicate-name rejection, 20-player capacity, and 21st-player rejection.
- Host visibility update succeeds; non-host setting changes and start attempts return `FORBIDDEN`.
- Explicit guest/host leave updates the remaining roster, clears leaver membership and recovery eligibility, and validates host migration.
- Independent ready/unready state, minimum-three start gating, and synchronized authoritative snapshots are covered across multiple room members.
- Home-to-lobby navigation, create/join form validation, and static lobby delivery.
- Server-authoritative room creation/joining and host/guest success acknowledgements; invalid names/codes, unavailable rooms, and duplicate/full-room errors are rejected by the backend.
- Every current room member receives the updated public roster when a player joins; remaining members receive the roster on explicit leave. The waiting-room view displays host, ready, and connected flags and membership-change announcements.
- Each member may set their own ready state while the room waits; the server broadcasts the resulting room snapshot to all members.
- Host-only settings and start authorization, countdown synchronization/cancellation, disconnect/reconnect recovery, host migration, expiry, stale credentials/sockets, and room eligibility are covered in the M2 integration and model suites.

Manual browser, reconnect, heartbeat, concurrent-connection, and smoke-performance results are recorded in [Milestone 1 Verification Record](docs/milestone-1-verification.md).
M2-01 through M2-15 checks and review findings are recorded in [Milestone 2 Verification and Final Review](docs/milestone-2-room-model-verification.md).

## Browser acceptance

Install the development dependencies and Chromium before running the browser suite:

```bash
npm install
npx playwright install --with-deps chromium
npm run test:browser
```

Linux browser libraries may require administrator help. Browser binaries are test tooling, not production dependencies. The suite starts its own server on port 3107 with the unchanged 30-second recovery window and a shorter heartbeat; it does not reuse a running server. `npm test` remains independent of browser installation.

Verified on 2026-11-08: **59 Node tests and 13 Chromium acceptance tests pass**, with no failures or skipped cases. Browser tests cover leave/rejoin, visibility and draft preservation, refresh recovery, all four interrupted actions both before server delivery and after delivery with lost responses, four-player start/cancellation, and actual 30-second expiry. Fault tests interrupt real WebSocket traffic; the application performs reconnection and `room:resume` itself. Traces are retained on failure under ignored `test-results/`; host/guest screenshots are captured by the settings test.

This is headless Chromium acceptance, not a cross-browser/mobile/accessibility certification. The full evidence and temporary Linux-library setup used in this session are in the M2 verification record.

## Reconnect and heartbeat behavior

The browser retries a dropped server connection up to five times with bounded backoff and reports its status. Socket.IO heartbeat settings are controlled by the environment variables above; a stale transport produces a structured `socket.liveness_timeout` log entry.

Room actions pause while disconnected or recovering. The resumed server snapshot determines whether an interrupted ready/settings/start request was applied; these actions are not automatically replayed. Unsaved settings remain drafts, while previews always show confirmed server values. Explicit leave discards the local recovery credential immediately. If its request never reaches the server, that disconnected member expires after the existing 30-second window; a lost leave acknowledgement never causes automatic reclaim.

Public/private visibility is synchronized metadata in M2; both room types currently use code-based joining. Public discovery is not implemented (the room browser is optional).

Transport reconnection is separate from room recovery. Waiting-room player identity, readiness, and settings can be restored during M2's 30-second lobby grace period. In-match/game-state recovery remains deferred to M3.

## Legacy prototypes

`prisondilemma.html`, `pd-webrtc.html`, and `pd-webrtc-v2.html` are preserved legacy BroadcastChannel/WebRTC experiments. They are not served by the current Express application and are not production dependencies. Their classification and migration boundary are documented in [Legacy Prototype Classification](docs/legacy-prototypes.md).

## Development workflow

Use the documented branch, checkpoint, review, and verification rules in [Git Workflow and Review Quality Gates](docs/git-workflow.md). Do not begin a new milestone without approval.

## Documentation

- [Project specification](PROJECT_SPEC.md)
- [Engineering roadmap](TODO.md)
- [Architecture and ownership](docs/milestone-1-architecture.md)
- [Milestone 1 verification](docs/milestone-1-verification.md)
- [Milestone 2 verification and final review](docs/milestone-2-room-model-verification.md)
- [Changelog](CHANGELOG.md)

## Remaining review items

M2 awaits user sign-off; M3 has not started. Clarify room-to-match player selection before M3-01 because the specification combines 3–20-player rooms with two-player gameplay. Room state remains process-local; production origin enforcement, lint/CI, deployment and production security review remain deferred. A fresh npm audit reports four findings in existing production dependencies (one moderate, two high, one critical); these were recorded without applying a broad dependency upgrade.
