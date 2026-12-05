# Architecture and Ownership

This document records the Milestone 1 foundation and Milestone 2 lobby. Current M3 additions and approved recovery/event changes are described in [M3 gameplay contract](m3-gameplay-contract.md). It remains smaller than the eventual project structure in `PROJECT_SPEC.md`; gameplay and later-milestone services are not created until their owning milestone begins.

## Historical M1/M2 structure

```text
prison_dilemma/
├── server/
│   ├── config.js
│   ├── errors.js
│   ├── logger.js
│   ├── room-model.js
│   ├── room-service.js
│   ├── server.js
│   ├── socket.js
│   └── validation.js
├── public/
│   ├── css/main.css
│   ├── index.html
│   ├── lobby.html
│   └── js/
│       ├── lobby.js
│       ├── main.js
│       ├── network.js
│       ├── waiting-room.js
│       └── ui.js
├── test/
│   ├── application-integration.test.js
│   ├── milestone2-room-model.test.js
│   ├── milestone2-client-lifecycle.test.js
│   ├── startup-environment.test.js
│   └── milestone2-ui.test.js
├── browser-tests/lobby.spec.js
├── playwright.config.js
├── docs/
│   ├── git-workflow.md
│   ├── legacy-prototypes.md
│   ├── milestone-1-architecture.md
│   ├── milestone-1-verification.md
│   └── milestone-2-room-model-verification.md
├── .env.example
├── CHANGELOG.md
├── package.json
├── PROJECT_SPEC.md
├── README.md
└── TODO.md
```

The root-level `prisondilemma.html`, `pd-webrtc.html`, and `pd-webrtc-v2.html` files are deliberately omitted from the deployed tree above because they are retained legacy prototypes, not application entry points. Their status is defined in [Legacy Prototype Classification](legacy-prototypes.md).

## Frontend boundary (`public/`)

The browser owns presentation and transport feedback only. It must not decide game outcomes, room membership, authorization, or durable state.

| Path | Responsibility |
| --- | --- |
| `public/index.html` | Home page, connection status, and entry link to the lobby. |
| `public/lobby.html` | Lobby create/join forms, waiting-room roster/readiness, host match settings, and a return-to-home link. |
| `public/css/main.css` | Shared page, navigation, action-link, and status presentation. |
| `public/js/main.js` | Binds Socket.IO lifecycle events and initializes room forms. |
| `public/js/lobby.js` | Validates form input locally, emits the existing create/join events, and renders pending, success, and safe server-error feedback. It does not own room state. |
| `public/js/waiting-room.js` | Renders server-provided room snapshots, roster status, host match settings, join/leave/host-change announcements, readiness controls, and lobby resume state. It stores only the private reconnect token in tab-scoped session storage. Its membership callback updates the form controller through `main.js`; transient requests and dirty settings stay client-local. |
| `public/js/network.js` | Creates the Socket.IO client with the bounded reconnect policy. It supplies Socket.IO a mutable copy of immutable local defaults. |
| `public/js/ui.js` | Renders connection and reconnect status when the current page provides a status element; otherwise it safely does nothing. |

### Current browser lifecycle

1. `network.js` opens the Socket.IO connection.
2. The server emits `connection:ready`.
3. `main.js` presents a connected status.
4. On transport loss, `main.js` presents reconnect attempts; it presents an error after retries are exhausted.

Socket.IO transport reconnect triggers a private `room:resume` request when this tab has a saved lobby token. The server restores eligible waiting-room membership and state during the recovery window. This does not restore an `in_match` session or gameplay state.

## Backend boundary (`server/`)

The server owns configuration validation, HTTP and Socket.IO transport setup, client-event validation, safe error responses, and operational logging. Future game and room decisions must remain server-authoritative.

| Path | Responsibility |
| --- | --- |
| `server/server.js` | Application composition and lifecycle: Express static serving, HTTP error middleware, Socket.IO construction, validated heartbeat settings, process-local room registry, and startup/listen logging. |
| `server/socket.js` | Registers connection lifecycle and validated room creation, joining, resumption, host settings, and start-request events; owns countdown/reconnect timers and logs room disconnect/recovery transitions. |
| `server/config.js` | Sole owner of environment parsing and validation for `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, heartbeat settings, and `MAX_ROOM_PLAYERS` (default 20, range 3–32). |
| `server/validation.js` | Shared wrapper for client-originated Socket.IO events and the current `connection:ack` payload validator. |
| `server/errors.js` | Shared application/validation/configuration errors, safe client error representation, HTTP 404 handler, and HTTP error middleware. |
| `server/logger.js` | JSON structured-log factory and severity methods. |
| `server/room-model.js` | In-memory room record, bounded registry, socket membership index, legal lifecycle transition guard, centralized host-promotion policy, membership and cleanup primitives, and serialisable public-state projection. It does not register network events or generate room codes. |
| `server/room-service.js` | Generates unique room codes with Node crypto; creates, joins, and removes server-owned memberships; handles leave/disconnect/resume policies; and authorizes readiness, settings, and start operations from socket membership. |

### Current Socket.IO contract

| Direction | Event | Payload / result | Owner |
| --- | --- | --- | --- |
| Server → client | `connection:ready` | `{ socketId }` after a transport connection. | `server/socket.js` |
| Client → server | `connection:ack` | Exact `{ socketId }`; must equal the current socket ID. | `server/socket.js` + `server/validation.js` |
| Server → client | `connection:acknowledged` | `{ socketId }` after successful acknowledgement. | `server/socket.js` |
| Server → client | `app:error` | `{ error: { code, message } }` for rejected client payloads. | `server/validation.js` |
| Client → server | `room:create` | Exact `{ displayName }`; trimmed name must contain 1–24 characters and no control characters. A socket already in a room cannot create another. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:created` | `{ room, playerId, reconnectToken }`; the private token is returned only to its player, stored as a hash server-side, and omitted from public snapshots. | `server/socket.js` + `server/room-model.js` |
| Browser behavior | Create form | Requires a trimmed 1–24 character display name without control characters, disables room actions while the request is pending, then displays the server-assigned room code on `room:created`. | `public/js/lobby.js` |
| Server → client | `app:error` for `room:create` | Stable codes include `INVALID_PAYLOAD`, `INVALID_DISPLAY_NAME`, `ALREADY_IN_ROOM`, `ROOM_CAPACITY_REACHED`, and `ROOM_CODE_UNAVAILABLE`. | `server/validation.js` + `server/room-service.js` |
| Client → server | `room:join` | Exact `{ roomCode, displayName }`; code is trimmed/uppercased and validated against the generated format; name follows the create rules. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:joined` | `{ room, playerId, reconnectToken }`; the private token is returned only to its player, stored as a hash server-side, and omitted from public snapshots. `room:updated` is broadcast to all room members on the same membership change. | `server/socket.js` + `server/room-model.js` |
| Client → server | `room:resume` | Exact `{ reconnectToken }`; the server restores only this player's disconnected waiting-room membership within the 30-second grace period and rotates the token. It briefly rejects a token if the prior transport is still closing, allowing the browser to retry. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:resumed` | `{ room, playerId, reconnectToken }` confirms the restored identity and supplies the rotated private token. The updated public snapshot is also broadcast to all room members. | `server/socket.js` + `server/room-model.js` |
| Browser behavior | Join form | Requires a valid six-character room code and display name, normalizes the code to uppercase, disables room actions while pending, and confirms success on `room:joined`. | `public/js/lobby.js` |
| Server → client | `app:error` for `room:join` | Stable codes include `INVALID_PAYLOAD`, `INVALID_ROOM_CODE`, `INVALID_DISPLAY_NAME`, `ALREADY_IN_ROOM`, `ROOM_NOT_FOUND`, `ROOM_NOT_JOINABLE`, `ROOM_FULL`, and `DUPLICATE_PLAYER_NAME`. | `server/validation.js` + `server/room-service.js` |
| Client → server | `room:leave` | Exact empty object `{}`; membership is resolved from the server's socket index. Host departure promotes the remaining member with the lowest `joinOrder`; an empty room is removed. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:left` | `{ roomCode, closed }` acknowledges the departing client. | `server/socket.js` |
| Client → server | `room:ready:update` | Exact `{ ready }` with a boolean. The server resolves the member from the socket and accepts changes only while the room is waiting. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:updated` | `{ room }` authoritative snapshot broadcast after membership/readiness/settings/disconnect/resume/expiry changes and when the room enters countdown or in-match state; host is identified by `hostPlayerId` and each player's `isHost` flag. | `server/socket.js` + `server/room-model.js` |
| Server → client | `app:error` for `room:ready:update` | `INVALID_READY_STATE`, `NOT_IN_ROOM`, or `ROOM_NOT_WAITING` for malformed values, missing membership, or a non-waiting room. | `server/validation.js` + `server/room-service.js` |
| Server → client | `room:closed` | `{ roomCode, reason: "empty" }` informs any room members when the last member leaves. | `server/socket.js` |
| Server → client | `app:error` for `room:leave` | `NOT_IN_ROOM` when the connection has no registered room membership; malformed payloads use `INVALID_PAYLOAD`. | `server/validation.js` + `server/room-service.js` |
| Client → server | `room:settings:update` | Exact `{ visibility }`, `{ rounds, turnTimerSeconds }`, or `{ rounds, turnTimerSeconds, visibility }`. The combined browser form update is validated completely before any settings are changed; earlier payloads remain supported. Only the recorded host can update settings in a waiting room. Rounds are `null` for unlimited or an integer from 1–1000; timer is `null`, 30, 60, or 90 seconds. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:updated` | `{ room }` authoritative public snapshot broadcast to every room member after a successful settings change. | `server/socket.js` + `server/room-model.js` |
| Server → client | `room:settings:updated` | `{ room }` confirmation to the requesting host after a successful setting change. | `server/socket.js` + `server/room-model.js` |
| Client → server | `room:start` | Empty object `{}`. Only the host may start, and only from waiting with at least three connected, ready players. The server enters countdown once and rejects duplicate starts. | `server/socket.js` + `server/validation.js` + `server/room-service.js` |
| Server → client | `room:countdown` | `{ room, secondsRemaining }` broadcasts the authoritative countdown room and the same 3, 2, 1 ticks to all members. | `server/socket.js` + `server/room-model.js` |
| Server → client | `room:started` | `{ room }` confirms the room transitioned to `in_match` after countdown. Gameplay remains future work. | `server/socket.js` + `server/room-model.js` |
| Server → client | `room:countdown:cancelled` | `{ room }` returns remaining members to waiting if someone explicitly leaves during countdown. | `server/socket.js` + `server/room-service.js` |
| Server → client | `app:error` for host-only/recovery operations | Non-host or stale sockets receive stable authorization errors; resume errors include `PLAYER_STILL_CONNECTED`, `INVALID_RECONNECT_TOKEN`, `RECONNECT_WINDOW_EXPIRED`, and `ROOM_NOT_RESUMABLE`. Other codes include `INVALID_ROOM_SETTING`, `ROOM_NOT_EDITABLE`, and `ROOM_NOT_READY`. | `server/validation.js` + `server/room-service.js` |

Socket.IO configuration applies the validated ping interval and ping timeout. A `ping timeout` is logged as `socket.liveness_timeout` and delivered to the normal disconnect handler, where M2 room recovery policy marks the player disconnected, migrates host authority when needed, and starts the grace timer. In-match recovery remains deferred to M3.

## Cross-cutting ownership

- **Configuration:** `.env.example` documents the non-secret configuration contract; `server/config.js` validates it. Heartbeat settings are active; `CLIENT_ORIGIN` is validated but origin enforcement is deferred. Feature modules must consume configuration rather than read `process.env` directly.
- **Validation:** Every future client-originated Socket.IO event must be registered through `registerValidatedHandler` with an event-specific validator before it changes server state.
- **Errors:** `server/errors.js` controls HTTP-safe errors. `server/validation.js` converts rejected socket payloads into safe `app:error` events. Stack traces and internal values are not sent to clients.
- **Logging:** `server/logger.js` owns structured JSON records. Server, connection, rejected-event, liveness, and room lifecycle events include safe room state/player counts and active-room counts where relevant.
- **Static serving:** Express serves `public/` only. It does not expose root-level prototypes.

## Test structure (`test/`)

`test/application-integration.test.js` uses the Node built-in test runner and installed `socket.io-client`. It starts the server on a temporary loopback port and covers M1 transport behavior plus M2 room protocol integration. `test/milestone2-room-model.test.js` covers internal room state, host promotion, and registry invariants; `test/milestone2-ui.test.js` covers the optional connection-status element. `test/milestone2-client-lifecycle.test.js` exercises real controllers with a small DOM/socket harness; `test/startup-environment.test.js` verifies optional `.env` loading and exported-variable precedence. The complete Node suite has 59 tests.

`browser-tests/lobby.spec.js` and `playwright.config.js` provide 13 Chromium acceptance cases via `npm run test:browser`. They operate the real served pages and production Socket.IO client; WebSocket fault routing drops requests or responses and closes the transport to trigger automatic recovery. One case observes actual 30-second expiry. Browser installation is required only for this separate suite.

The integration suite covers:

- Static frontend delivery and the safe HTTP 404 response.
- Successful `connection:ready` / `connection:ack` lifecycle.
- Invalid Socket.IO payload rejection through `app:error`.
- Invalid environment configuration rejection.

Manual browser, heartbeat, reconnect, concurrent-connection, and smoke-performance evidence is retained in [Milestone 1 Verification Record](milestone-1-verification.md).

## Legacy prototype boundary

The root-level prototypes are preserved source files, not runtime dependencies or production endpoints. They use BroadcastChannel or manual WebRTC and contain browser/client-authoritative experiments. Their JavaScript must not be copied into the Socket.IO application. See [Legacy Prototype Classification](legacy-prototypes.md) for inventory, accessibility, and migration boundaries.

## Later-milestone ownership

| Milestone | Components intentionally not yet implemented |
| --- | --- |
| M2 — Lobby | M2-01 through M2-15, including corrective multiplayer acceptance, are complete: configurable capacity defaults to 20, starting requires at least three ready connected members, the UI exposes explicit leave, and rotating per-player credentials restore lobby membership. In-match recovery and gameplay remain in M3. |
| M3 — Gameplay | Authoritative game state machine, payoff engine, choice secrecy, reveal, scores, timers, match history, anti-cheat checks, and in-match recovery. Likely owners: future `gameEngine` module and game UI. |
| M4 — Profiles | SQLite schema/migrations, profile identity, avatars, persisted history, statistics, behaviour analysis, and achievements. Likely owners: future database, statistics, and achievements modules. |
| M5 — AI | Strategy interface, individual AI strategies, AI match modes, and AI-statistics integration. Likely owner: future `ai` module. |
| M6 — Product and deployment | Responsive/UI polish, themes, sound, accessibility, production performance/security review, and Render deployment configuration. |

## Milestone 2 room model and lifecycle

Milestone 2 keeps room state in server memory. `RoomRegistry` owns a `Map` keyed by normalized room code and a second index from active socket ID to room code. The room model owns registry and membership primitives, services coordinate room policy, and socket handlers validate requests rather than accepting client room objects. `room:create` uses six characters from a 32-character alphabet that excludes ambiguous `I` and `O`; Node's cryptographic `randomInt` selects each character uniformly, and generation retries up to five times if a code is already present.

`createRoomRecord` creates the initial internal record from server-assigned code and host data. An internal room contains:

- `code`: unique uppercase room code.
- `state`: `waiting`, `countdown`, or `in_match`; deleting the room is its closed state.
- `hostPlayerId`: server-assigned ID of the current host.
- `maxPlayers`: per-room capacity from validated server configuration (`MAX_ROOM_PLAYERS`, default 20, range 3–32).
- `players`: up to `maxPlayers` records with `playerId`, normalized display name, `socketId`, `ready`, and monotonically increasing `joinOrder`. Recovery adds private reconnect-token hashes and a disconnect timestamp; these fields are omitted from public snapshots.
- `settings`: round count, turn-timer choice, and visibility, initialized by `createRoomRecord`.
- `createdAt`: server timestamp used for diagnostics and lifecycle decisions.

Rooms can hold up to the configured capacity (20 by default), independently of the minimum start threshold. `RoomRegistry` caps active rooms at 1,000 per process to bound memory use. Empty rooms are deleted immediately. A process restart clears all rooms; persistence and cross-process room sharing are outside Milestone 2. The active socket index prevents a live socket from occupying multiple rooms. Transport socket IDs are never treated as durable player identity.

`transitionRoomState` permits `waiting -> countdown`, `countdown -> waiting` when a start is cancelled, and `countdown -> in_match`; terminal `in_match` rooms do not transition further. Eligibility checks before a transition (for example, at least three connected players being ready) remain the owning service's responsibility. `serializePublicRoom` returns a fresh, JSON-serialisable projection containing the code, state, public settings, host player ID, and ordered player records (`playerId`, display name, host flag, ready flag, connected flag). It excludes raw socket IDs, reconnect credentials, and internal timestamps. Clients may display this projection but cannot submit it back as authoritative state. `assertRoomRecord` checks allowed states, membership/host consistency, settings shape, capacity, and timestamp before registration or projection.

Room mutation rules: a room starts in `waiting`; only the host may change settings or request a start; transition to `countdown` requires at least three connected, ready players. The server broadcasts countdown ticks 3, 2, and 1, then transitions the room to `in_match` and broadcasts `room:started`. An explicit Leave Room action immediately removes membership, invalidates that player's reconnect credential, updates the remaining roster, and returns the leaver to lobby UI. An explicit leave during countdown cancels the timer and returns remaining members to `waiting`. Unexpected lobby disconnect retains the player and readiness for 30 seconds and marks the player disconnected. A disconnected host is replaced by the earliest-joined connected player; host authority does not move back when the prior host resumes. The browser retains a private per-player rotating token in tab session storage and automatically emits `room:resume` after transport reconnect. Resume rebinds the same player ID without a new `room:join`, rotates the token, and broadcasts restored state. At grace expiry the disconnected member is removed and an empty room is deleted. Stale sockets/tokens cannot mutate or reclaim a room. In-match recovery and disconnect policy remain M3 work.

The room model and lobby are covered through M2-15, including creation, joining, M2-04 host authorization, M2-05 explicit leave, M2-06 host migration, M2-09 roster synchronization, M2-10 readiness, M2-11 host match settings, M2-12 start gating/countdown, and M2-13 lobby recovery. Rebinding after transition to `in_match` remains gameplay recovery work.

Creating placeholders for these modules now would be premature. They should be introduced with their milestone, test coverage, and documented event/state contracts.

## M2 browser lifecycle correction — 2026-11-08

`bindLobbyForms` returns a membership setter. `main.js` passes it to `bindWaitingRoom`; no extra socket events, global socket exposure, database, or gameplay services are introduced. Saved-token restoration and successful room identity events lock forms; leave, closure, or failed recovery release them.

Room mutations pause while disconnected/recovering. Only one mutation is pending because protocol errors are shared `app:error` responses. Disconnect clears transient ready/settings/start state; the resumed snapshot determines confirmed results. Requests are never replayed automatically. Draft settings survive unrelated snapshots and recovery, but reset on room/host ownership changes or successful save; confirmed previews always come from server snapshots.

Explicit leave removes the browser’s recovery credential when requested. If the connection drops before confirmation, local membership is cleared and will not auto-resume. If the server never received the leave, that disconnected member still follows the unchanged 30-second expiry policy. A received leave continues to remove membership immediately. No server recovery timing or credential rules were changed.

Visibility is host-editable in a waiting room and displayed to all members. Both public/private rooms remain code-joined; optional public discovery is not implemented. Shared CSS enforces the `hidden` attribute so guest/phase-ineligible controls stay invisible. Duplicate snapshots retain cancellation feedback.
