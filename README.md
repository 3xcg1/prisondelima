# Prisoner's Dilemma Online

An in-progress online multiplayer Prisoner's Dilemma game built with Node.js, Express, Socket.IO, HTML, CSS, and vanilla JavaScript.

## Current status

**Milestones 1 and 2 are complete.** The server supports validated room creation/joining, host-only match settings and start authorization, explicit leave, host migration, synchronized roster/readiness updates, a server-authoritative countdown, and temporary lobby recovery after unexpected disconnects. The lobby shows the confirmed waiting-room state to members.

Gameplay, in-match recovery, profiles, AI, and production deployment remain unimplemented. Lobby reconnect uses a private session token and 30-second recovery window; unexpected host disconnect migrates authority to the earliest-joined connected member. The waiting room displays room membership, ready/connection state, match settings, and countdown state from server snapshots. M2 lifecycle and permission edge cases are covered by automated multi-client tests. M3 has not started.

## Requirements

- Node.js 24 or a compatible current Node.js release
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
| `npm test` | Runs the application integration, room-model, and UI suites for completed M1–M2 tasks. |

There is no build, lint, or CI command yet. `npm run build` is therefore expected to report that no build script exists.

## Environment

Copy `.env.example` to `.env` for local overrides. Never commit `.env` or credentials.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port. |
| `NODE_ENV` | `development` | Runtime mode: `development`, `test`, or `production`. |
| `CLIENT_ORIGIN` | `http://localhost:3000` | Validated browser-origin configuration reserved for the production Socket.IO origin policy. Origin enforcement remains deferred to the production security review. |
| `SOCKET_PING_INTERVAL_MS` | `25000` | Socket.IO heartbeat interval in milliseconds. |
| `SOCKET_PING_TIMEOUT_MS` | `20000` | Socket.IO heartbeat timeout in milliseconds. |

Invalid values fail configuration validation safely during startup.

## Architecture

- `server/` owns Express setup, Socket.IO transport, configuration, validation, safe errors, structured logging, room state, create/join/leave flows, cleanup, and host authorization.
- `public/` owns the home/lobby pages, create/join forms, waiting-room display, ready controls, client input feedback, and browser connection-status UI. It does not own game or room state.
- `test/application-integration.test.js` covers static serving, the Socket.IO handshake, and multi-client room creation/joining/leaving, host authorization, readiness, settings, countdown, reconnect, and invalid-event cases. `test/milestone2-room-model.test.js` covers room limits, ownership, public serialization, host promotion, lifecycle, membership removal, and cleanup. `test/milestone2-ui.test.js` covers optional connection-status rendering.
- `docs/` contains the architecture, verification evidence, Git workflow, and legacy-prototype classification.

The current Socket.IO contract includes `connection:ready`, `connection:ack`, `connection:acknowledged`, `room:create`, `room:created`, `room:join`, `room:joined`, `room:resume`, `room:resumed`, `room:leave`, `room:left`, `room:ready:update`, `room:updated`, `room:closed`, `room:settings:update`, `room:settings:updated`, `room:start`, `room:countdown`, `room:countdown:cancelled`, `room:started`, and safe `app:error` responses. An explicit host leave promotes the earliest-joined remaining player; unexpected host disconnect promotes the earliest-joined connected player. The host can configure rounds (5, 10, 20, 50, custom 1–1000, or unlimited) and turn timers (30, 60, 90 seconds, or none); confirmed settings are broadcast to all room members. Only the host can start a room with two connected, ready players; the server broadcasts the 3–2–1 countdown and start transition. Waiting-room recovery uses a rotating private token and a 30-second grace period. See [Milestone 1 Architecture and Ownership](docs/milestone-1-architecture.md) for module and event ownership.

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
- Validated room lookup/join, duplicate-name rejection, and full-room rejection.
- Host visibility update succeeds; non-host setting changes and start attempts return `FORBIDDEN`.
- Explicit guest leave updates the host's roster, clears the leaver's membership, and allows that client to create another room; explicit host leave promotes the remaining player, whose updated host permission is verified.
- Host and guest ready/unready transitions update both players' states, and every room member receives the same authoritative room snapshot.
- Home-to-lobby navigation, create/join form validation, and static lobby delivery.
- Server-authoritative room creation/joining and host/guest success acknowledgements; invalid names/codes, unavailable rooms, and duplicate/full-room errors are rejected by the backend.
- Every current room member receives the updated public roster when a player joins; remaining members receive the roster on explicit leave. The waiting-room view displays host, ready, and connected flags and membership-change announcements.
- Each member may set their own ready state while the room waits; the server broadcasts the resulting room snapshot to all members.
- Host-only settings and start authorization, countdown synchronization/cancellation, disconnect/reconnect recovery, host migration, expiry, stale credentials/sockets, and room eligibility are covered in the M2 integration and model suites.

Manual browser, reconnect, heartbeat, concurrent-connection, and smoke-performance results are recorded in [Milestone 1 Verification Record](docs/milestone-1-verification.md).
M2-01 through M2-15 checks and review findings are recorded in [Milestone 2 Verification and Final Review](docs/milestone-2-room-model-verification.md).

## Reconnect and heartbeat behavior

The browser retries a dropped server connection up to five times with bounded backoff and reports its status. Socket.IO heartbeat settings are controlled by the environment variables above; a stale transport produces a structured `socket.liveness_timeout` log entry.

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
