# Milestone 1 Verification Record

Verified on 2026-08-25 against the local development server.

## Automated baseline

- `npm test` passed: static frontend delivery, safe HTTP 404 response, Socket.IO ready/acknowledgement handshake, invalid Socket.IO payload rejection, and invalid configuration rejection.

## Manual browser and lifecycle verification

The following checks passed in a browser at `http://localhost:3000`:

- Server startup produced a structured `server.listening` log and the page changed from the connecting state to the connected state.
- Server shutdown changed the page to its reconnecting state; restarting the server allowed the client to connect again.
- Multiple browser connections completed independently.
- Invalid Socket.IO payload handling returned the expected safe `app:error` response.
- HTTP success and missing-page responses returned the expected status and safe JSON error payload.

## Heartbeat/liveness verification

The server was started with:

```bash
SOCKET_PING_INTERVAL_MS=1000 SOCKET_PING_TIMEOUT_MS=1500 npm start
```

After a client transport was made unresponsive, structured logs showed this expected sequence:

1. `socket.connected`
2. `socket.liveness_timeout`
3. `socket.disconnected` with reason `ping timeout`
4. A subsequent `socket.connected` after network recovery

This validated transport liveness detection and client reconnection only at the Milestone 1 baseline. Lobby player-session restoration was added later in M2-13; in-match recovery remains a Milestone 3 responsibility.

## Basic performance baseline

- The local baseline suite completed in approximately 0.5 seconds, including server startup and teardown.
- Browser checks with multiple concurrent connections completed without observed connection failures.
- This is a development-machine smoke baseline, not a load or production-capacity benchmark.

## Known verification limitations

- Browser reconnect UI was verified manually; it is not yet browser-automated.
- No production load test has been performed.
