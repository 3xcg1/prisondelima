# Changelog

All notable changes to this project are documented here.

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
