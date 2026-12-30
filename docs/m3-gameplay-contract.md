# M3 shared multiplayer gameplay

## Authorization and ownership

The user approved Option C implementation and Render Free staging preparation after checkpoint `dda3669`. The primary Codex session coordinates the shared repository, integration, tests, documentation and local commits. Workers own exclusive engine, frontend and new gameplay-test files. Only the user publishes commits to GitHub. Render service creation, deployment and charges require separate approval.

## Match rules

Every room member becomes an active participant when countdown completes. The roster remains fixed for the match. Only the host can start from waiting. At least two connected members must be ready. In a two-player room both must be ready and each round scores one pair. Additional unready members participate too. A roster member still in disconnected grace causes the new match to pause until recovery or expiry. Default capacity remains 20 and existing configuration supports up to 32.

Every player locks one cooperate or defect choice each round. For every unordered pair, CC awards 3/3, CD awards 0/5, DC awards 5/0, and DD awards 1/1. Each player's round score sums all opponents. Twenty players produce 190 interactions. Three choices C,C,D produce 3,3,10 points.

All choices remain hidden until every participant submits or the enabled server deadline expires. Missing choices become Defect and are recorded in `timedOutPlayerIds`. This policy is disclosed in the waiting room and gameplay view. No-timer rounds require all submissions. Only the server resolves a round and changes totals.

Every participant acknowledges the revealed round before the server opens the next round. The final finite round finishes immediately. The host may end an unlimited match only during a completed reveal. Only the host can return a terminal match to waiting; this clears readiness for everyone. Players may always leave explicitly.

Equal cumulative scores share competition rank. A sole highest round score counts as a round win. Shared highest scores count as round ties. Other scores count as round losses. Cooperation/defection rates, average score and streaks use resolved moves, including disclosed timeout defaults. Aborted standings are labelled as incomplete results.

## State and recovery

`server/gameEngine.js` owns pure state mutation, payoff calculations, summary metrics and private projections. `server/match-service.js` coordinates deadlines and per-player snapshots. Existing room services retain membership, permissions and rotating credential ownership. Gameplay presentation uses the existing lobby page and socket, with separate `game.js` and `scoreboard.js` modules.

The match phases are `choosing`, `reveal`, `paused`, `finished` and `aborted`. A lock is per-player state within choosing. A server UUID identifies each match, each round has a positive integer number, and revisions increase after accepted mutations. Timer callbacks verify the match object, UUID, round, phase and deadline before resolution.

Unexpected disconnection pauses all play and freezes remaining turn time. Locked choices and acknowledgements remain intact. Existing hashed rotating credentials reclaim the same player within 30 seconds. Resume waits for every disconnected participant. Expiry or explicit departure aborts the whole fixed-roster match and retains completed history. Departed/expired membership is removed through the existing room registry and empty rooms are cleaned up.

Server restart or redeployment clears process-local rooms and matches. Graceful shutdown announces `server:restarting`, stops timers and closes transports. A replacement server rejects obsolete credentials. The client states that the session ended and permits create/join again. No lost match data is reported as recovered.

## Socket events

All client payloads require exact keys and pass through `registerValidatedHandler`. Socket membership determines the acting player. Requests never accept a player ID, score or room object as authority.

| Direction | Event | Payload | Rules and response |
| --- | --- | --- | --- |
| Client to server | `match:choose` | `{matchId, round, choice}` | Current member and round, choosing phase, valid move, before deadline, one lock. Success publishes personalized `match:state` |
| Client to server | `match:next` | `{matchId, round}` | Reveal phase, one acknowledgement per participant. All acknowledgements open one round |
| Client to server | `match:end` | `{matchId}` | Host only, unlimited match, reveal phase. Publishes finished state |
| Client to server | `match:return` | `{matchId}` | Host only, finished/aborted phase. Publishes waiting `room:updated` and resets readiness |
| Server to client | `match:state` | `{match}` | Private projection for that member after start, accepted mutations, recovery or lifecycle changes |
| Server to client | `server:restarting` | `{message}` | Graceful shutdown notice, session loss explained |
| Client to server | `room:resume:confirm` | `{reconnectToken}` | Confirms storage of the replacement credential for the current socket. Retires the preceding credential |
| Server to client | `app:error` | `{error:{code,message},event?}` | Gameplay rejections add originating `event`; existing room/connection errors retain their original envelope. Includes `STALE_MATCH`, `STALE_ROUND`, `NOT_IN_MATCH`, `CHOICE_LOCKED`, `INVALID_MATCH_PHASE`, `TURN_EXPIRED`, `FORBIDDEN`, `RATE_LIMITED` |

Room identity events precede the corresponding match projection. `room:resume` now accepts a real in-match player within grace and returns the same identity plus a rotated credential before sending match state. Artificial in-match rooms without an engine remain ineligible.

The browser saves the replacement credential and immediately confirms receipt. Until confirmation, one preceding token hash may reclaim only a disconnected player within the grace window. This handles a lost recovery response. While the previous transport remains connected, an unconfirmed preceding credential gets a retryable `PLAYER_STILL_CONNECTED` rejection. Confirmation permanently invalidates it. The `connection:ready` event includes `resumeRetryWindowMs` (heartbeat interval plus timeout plus grace, normally 75 seconds). The browser retries overlap every 500 ms. The server still enforces the 30-second grace from detected disconnect. The server keeps hashes only and never exposes them in public state.

Snapshots contain match identity, round, phase, revision, settings, deadline, all-player public scores/status/metrics, `ownChoice`, completed history and reason. `historyOffset` identifies the previously delivered prefix and `completedRounds` identifies the full resolved round count. Ordinary messages send only new history entries. Initial and recovered connections receive full retained history with offset zero. The browser merges ordered suffixes and reconnects for a full snapshot if a gap is detected. The hidden current choice map is never broadcast. History contains only resolved choices, timeout IDs, per-player points and cumulative totals. A browser displays approximate remaining seconds; the server deadline controls acceptance.

## Resource and staging boundaries

Socket.IO limits incoming packets to 16 KiB. Validated events share a 120-request per-socket 10-second window. Production requires a single HTTPS origin (explicit `CLIENT_ORIGIN` or the Render-provided `RENDER_EXTERNAL_URL` on Render) and checks origins on polling and WebSocket handshakes. Native clients without an Origin remain subject to member credentials and event validation. These controls do not constitute private invitation authentication.

History remains in memory, with incremental normal delivery and full snapshots on initial connection/recovery. The browser renders one selected round at a time. Long unlimited matches grow memory and can consume substantial bandwidth. No silent history truncation is applied. Production sizing and durable history remain later work. M3 staging uses one instance because room state is process-local.
