# Prisoner's Dilemma Online

An in-progress online multiplayer Prisoner's Dilemma game built with Node.js, Express, Socket.IO, HTML, CSS, and vanilla JavaScript.

## Current status

M1/M2 are protected by local checkpoint `dda3669`. M3 implements the approved Option C core with 2–20 active players in one shared match. Every participant plays every other participant with one hidden move per round. The server owns all pairwise scores, shared reveals, history, standings, deadlines and recovery.

Home, Create Room, Join Room, Lobby, Active Game and Match Completion share one connection. The countdown switches everyone from the lobby to play. Temporary network loss can restore the same player, round and latest move within 30 seconds. Server restart or redeployment ends affected sessions and permits fresh room creation. Match state is process-local.

Render Free staging preparation is included. Service creation, deployment and online multi-device acceptance await separate approval. Only the user performs GitHub pushes. Local test results and remaining acceptance are recorded in [M3 verification](docs/milestone-3-verification.md).

## Gameplay and screens

[M3.5-03](docs/m3-gameplay-contract.md) lets players change their choice until closure. After everyone submits, the host sees “All players have voted” and can select **Close round** or let the timer run. Without a timer the host must close. The server reveals the latest accepted moves together. M3.5-04 records missing moves as abstentions. Only submitted pairs contribute individual points. A nonempty tied vote yields Defect. An empty vote records No Decision and awards zero without changing standings. M3.5-05 keeps the server deadline running through temporary disconnects. The configured room maximum remains 3–32, default 20.

All 12 M3.5 tasks passed [local acceptance](docs/pre-m4-architecture-review.md#m35-12-local-acceptance). The [roadmap](TODO.md) tracks the remaining M3 online checks separately. Choose individual pairwise (default), collective or hybrid scoring when creating a room or in **Match settings**. For either team mode, check Team 1 members and leave Team 2 members unchecked, then save. Both teams need at least one player. After membership changes, save the updated teams before starting. See the [scoring examples](docs/gameplay-rules.md#numerical-team-examples). The [screen plan](docs/interface-navigation.md) separates live play from M4 private analysis and group reports. Groups of 20–40 are an intended use case and 60 is a performance target. Current capacity has not increased. See the [repeatable capacity checks](docs/pre-m4-architecture-review.md#final-local-capacity-checks).

See the [project specification](PROJECT_SPEC.md) for scope and the [architecture review](docs/pre-m4-architecture-review.md) for the approved D01–D15 design and separate implementation dependencies.

## Requirements

- Node.js 24 (the start/dev commands use `--env-file-if-exists`)
- npm

## Setup and run

```bash
npm install
cp .env.example .env
npm start
```

Open [http://localhost:3000](http://localhost:3000). Wait for **Connected to server** and choose **Create a room** or **Join a room**. To play locally, open a second independent browser session and join with the six-character code. Mark both players ready, then start as host.

For development with Node's watch mode:

```bash
npm run dev
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Starts the local Express and Socket.IO server. |
| `npm run dev` | Starts the server with Node watch mode. |
| `npm test` | Runs the Node regression, gameplay engine, multi-client, security and startup tests. |
| `npm run test:browser` | Runs Chromium lobby and gameplay acceptance against isolated local test servers. |

There is no build, lint, or CI command yet. `npm run build` is therefore expected to report that no build script exists.

## Environment

Copy `.env.example` to `.env` for local overrides. Start/dev load this optional file; exported environment variables take precedence. Never commit `.env` or credentials.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port. |
| `MAX_ROOM_PLAYERS` | `20` | Maximum players per room (3–32). |
| `NODE_ENV` | `development` | Runtime mode: `development`, `test`, or `production`. |
| `CLIENT_ORIGIN` | Unset (`null`); example file uses `http://localhost:3000` | Enforced browser origin for polling and WebSockets. Production requires HTTPS. On Render, omit this to use the assigned RENDER_EXTERNAL_URL. |
| `SOCKET_PING_INTERVAL_MS` | `25000` | Socket.IO heartbeat interval in milliseconds. |
| `SOCKET_PING_TIMEOUT_MS` | `20000` | Socket.IO heartbeat timeout in milliseconds. |

Invalid values fail configuration validation safely during startup.

## Architecture

- `server/` owns Express setup, Socket.IO transport, configuration, validation, safe errors, structured logging, room state, create/join/leave flows, cleanup, and host authorization.
- `public/` owns the home/lobby pages, create/join forms, waiting-room display, ready controls, client input feedback, and browser connection-status UI. It displays authoritative gameplay and room state without owning outcomes.
- `test/application-integration.test.js` covers static serving, the Socket.IO handshake, and multi-client room creation/joining/leaving, host authorization, readiness, settings, countdown, reconnect, and invalid-event cases. `test/milestone2-room-model.test.js` covers room limits, ownership, public serialization, host promotion, lifecycle, membership removal, and cleanup. `test/milestone2-ui.test.js` covers optional connection-status rendering.
- `docs/` contains the architecture, verification evidence, Git workflow, and legacy-prototype classification.

The room/transport Socket.IO contract includes `connection:ready`, `connection:ack`, `connection:acknowledged`, `room:create`, `room:created`, `room:join`, `room:joined`, `room:resume`, `room:resumed`, `room:resume:confirm`, `room:leave`, `room:left`, `room:ready:update`, `room:updated`, `room:closed`, `room:settings:update`, `room:settings:updated`, `room:start`, `room:countdown`, `room:countdown:cancelled`, `room:started`, and safe `app:error` responses. Explicit host leave promotes the earliest-joined remaining player; unexpected host disconnect promotes the earliest-joined connected player. The host can configure rounds, turn timers, and public/private visibility; confirmed settings are broadcast to all room members. Only the host can start a room with at least two connected, ready players; the server broadcasts the 3–2–1 countdown and start transition. Waiting-room recovery uses a rotating private player token and a 30-second grace period. Gameplay events and personalized snapshots are specified in the [M3 gameplay contract](docs/m3-gameplay-contract.md). The [M1/M2 architecture record](docs/milestone-1-architecture.md) preserves earlier module and event ownership.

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
- Independent ready/unready state, minimum-two start gating, and synchronized authoritative snapshots are covered across multiple room members.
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

Transport reconnection is separate from room recovery. Waiting-room and in-match identity can be restored within the existing 30-second window. During a disconnect, connected players may continue and the server resolves timed rounds on schedule. A returning player receives the current round, their latest accepted choice and completed history. Expiry or explicit departure aborts the fixed-roster match. Successful rotation is confirmed with `room:resume:confirm` so a lost recovery response can safely retry its preceding credential while disconnected.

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

## M3 gameplay and staging

Run `npm test` and `npm run test:browser` for local regression coverage. The latter includes a phone-sized Chromium touch context and one browser driving 20 independent WebSocket clients. Use `npm run test:browser -- browser-tests/roster.spec.js` for just the full-room check. Leave `STAGING_URL` unset for local tests. Run `npm run test:dependencies` to check high-severity advisories.

- [Gameplay rules and socket contract](docs/m3-gameplay-contract.md)
- [Verification evidence and pending online acceptance](docs/milestone-3-verification.md)
- [Beginner-friendly Render staging guide](docs/render-staging.md)

The coordinator makes reviewed local commits after verification. You publish approved commits yourself. Render deployment remains a separately authorized action. The game uses one server instance and keeps live rooms/history in memory. Long unlimited matches retain growing history, with incremental delivery during ordinary updates and full history on recovery.

Dependency maintenance updates the lockfile within existing version ranges. Current dependency versions and audit results are recorded in the M3 verification notes. Profiles, durable history, AI and production-release certification remain later milestones.
