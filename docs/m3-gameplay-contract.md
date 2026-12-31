# M3 shared multiplayer gameplay

## M3.5-08 through 10 session navigation

Both entry paths load the [screen controller](interface-navigation.md#continuity). Name-only `room:create` requests still work. An optional `settings` object must include rounds, timer (`turnTimerSeconds`), visibility and `scoringMode`. The server validates all four before creating the room. Team assignments can only be saved in the lobby with actual member IDs. Creation does not bypass the roster checks at start.

Room and match snapshots drive navigation, including recovery to `#completion` after interruption. Changing a fragment cannot send a match action or change membership.

## M3.5-07 leaderboard and progression

On reveal the current leaderboard shows each final choice or abstention beside the round award and running total. Selecting older history does not replace these figures. The final finite round goes directly to the summary with this leaderboard still visible, including on No Decision.

Keep the existing server progression controls. Each member sends `match:next` with the match ID and round once during reveal. The server can combine acknowledgement updates, then opens the next round once all have continued. A delayed or repeated acknowledgement cannot advance twice. No fixed display timer has been added.

Only the host can finish an unlimited match during reveal. The browser now sends `match:end` with `{matchId, round}`. This supersedes the historical identity-only request below. Clients must reload to use the new request format. Binding it to the visible round prevents delayed requests from terminating a later reveal.

## M3.5-06 scoring settings

The host may include `scoringMode` in a waiting-room `room:settings:update` alongside `rounds` and `turnTimerSeconds`, with optional `visibility`. Omitting the field preserves the current setting. New rooms default to `pairwise`. The visibility-only request is unchanged. The server includes the mode in room settings, copies it into the match at start and returns it on resumption.

For `collective` or `hybrid`, include `teams` with two nonempty arrays of player IDs. Every room member must appear exactly once. Check membership at save and again before countdown. A changed roster requires the host to update the assignment. Explicit `pairwise` clears teams. Unauthorized changes return `FORBIDDEN`, changes outside waiting return `ROOM_NOT_EDITABLE`, and invalid team assignments return `INVALID_ROOM_SETTING` without partial writes.

Team modes add `individual` (per-player component) and `teamResults` (ordered votes, move and payoff per team) to completed history only. The room-wide vote remains separate. `points` and `totals` are authoritative for the selected mode. See the [scoring contract](gameplay-rules.md#m35-02-scoring-contract).

## M3.5-05 deadline-preserving recovery

A temporary disconnect changes room connectivity only. It does not alter the match phase, deadline, choice or private version. Other members may continue. The current host keeps authority during the existing 30-second grace window. Guests cannot close on behalf of a missing host. A timed round closes on schedule, including when the host is offline. An untimed round still needs the host to return and close it.

On resume, validate the existing rotating credential, settle any overdue turn before publishing and send the returning socket full retained history with the authoritative current phase. A still-open choice remains editable at its saved version. A completed round remains locked. Explicit departure or grace expiry still aborts an active match and preserves completed rounds. A finished match stays finished. Process replacement still ends the session.

## M3.5-04 vote results and abstentions

At closure each completed history entry carries the room-wide vote result. The same entry is available in incremental updates and full recovery history. No running totals are sent. These results describe the vote separately from the existing pairwise score.

| Field | Meaning |
| --- | --- |
| `choices` | Map of player IDs to final submitted moves only. |
| `timedOutPlayerIds` | IDs without a submission at expiry. These players abstained. |
| `votes` | Counts named `cooperate`, `defect` and `abstain`. Only the first two determine the vote. |
| `outcome` | `cooperate` for a strict Cooperate majority, `defect` for a Defect majority or nonempty tie, `no_decision` when nobody submits. |
| `points`, `totals` | Per-player round awards and running scores. Unavailable pairwise awards are null and display as a dash. A genuine zero displays as 0. |

In the current pairwise implementation only pairs of submitted moves earn points. With one vote there is a decision but no pair. Unavailable awards leave totals and round win/tie/loss records unchanged. Abstentions never increment either move count or change streaks. Existing rates and average score still use completed rounds as their denominator.

No Decision awards zero to every player and preserves scores, ranks and win/tie/loss records. Each such round counts once and follows normal reveal or final completion. A match with no submissions shows No Decision in its summary. History retains the outcome for later reporting. No team rules, reporting service or new scoring modes are introduced here.

## M3.5-03 submission and closure update

The following changes supersede the M3 locking and automatic reveal rules below. The remainder of this document preserves the [M3 baseline](milestone-3-verification.md) at `8efc9e8`. See the [gameplay rules](gameplay-rules.md) for later milestones.

| Event | Payload | Current server guarantee |
| --- | --- | --- |
| `match:choose` | `{matchId, round, choice, choiceVersion}` | In choosing, accept the member's latest move only if the supplied version matches that member's current version. Omission means version zero for compatibility with first submissions. Reject invalid versions and stale retries. |
| `match:state` | Personalized match | First submissions update the sender and the host. Edits update only the sender. The server derives host identity from the room. A guest receives only their own submitted flag, ownChoice and ownChoiceVersion, including on recovery. The private version starts at zero each round and advances on each accepted submission. The shared revision does not advance for private choices. The browser ignores lower private versions within the same match and round, while accepting a reset on a new round or rematch. No vote totals or other moves are sent before closure. |
| `match:close` | `{matchId, round}` | Only the current room host can close a choosing round after everyone has submitted. Reject early requests with VOTES_INCOMPLETE, unauthorized requests with FORBIDDEN and stale rounds or phases with their normal errors. |

The last submission leaves the round open. The host sees “All players have voted” and can close or wait. All players may revise until closure. Without a timer the host must close after everyone submits. During timed play neither a submission nor a revision moves the deadline. At or after the deadline, expiry takes precedence over a late edit or close even when the timer callback is delayed. The server resolves once, then publishes the same completed history to each recipient. Late edits and repeated close requests cannot change it.

M3.5-04 supersedes the timeout Defect policy. M3.5-05 supersedes the recovery pause. `match:next` acknowledges results. `match:end` remains the unlimited-match termination control.

## Historical M3 contract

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
