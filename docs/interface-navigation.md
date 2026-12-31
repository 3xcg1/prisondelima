# Screen navigation and report boundaries

**Approved target.** M3.5 covers the live match screens. M4 covers private analysis and facilitator reporting. M3.5 acceptance mapping is complete. M3.5-08 through 10 use a shared document. M4 remains unstarted. See the [roadmap](../TODO.md) and [gameplay rules](gameplay-rules.md).

## Screen responsibilities

| Screen | Player task and information |
| --- | --- |
| Home | Choose Create Room, Join Room or Personal Analysis. |
| Create Room | Configure the hosted match, including rounds, timer, scoring mode and existing room settings. |
| Join Room | Supply display name and room code, resolve joining errors and enter the lobby. |
| Lobby | Review roster, readiness and settings. Preserve host controls, countdown, leave and recovery. |
| Active Game | Follow round progress and time, submit or revise a decision, and view the current-match leaderboard. |
| Match Completion | Review final results and retain the existing host-controlled return to the lobby for another match. Distinguish aborted results from completed outcomes. |
| Personal Analysis | Review the player's own private statistics and match history, separate from live standings. |
| Facilitator/group report | Review group results separately from personal analysis. Include No Decision rounds. Access and report detail require D14–D15. |

## Active Game host controls

When every participant has submitted, show the host **“All players have voted”** and enable early closure. The host can close the round or leave the timer running. Choices remain editable until closure. This message gives no vote breakdown. In the current implementation, only the host can inspect individual submission status through More columns. Guests see their own confirmed choice and the roster size. Neither the compact nor the expanded guest view indicates who else has voted, how many have voted or whether everyone has voted. Refresh preserves that boundary. After closure everyone sees the same locked moves and points.

## Navigation and reveal

Home leads through either Create Room or Join Room to Lobby. The shared countdown leads to Active Game. Each round closes into a brief leaderboard view within Active Game. Show the finalized decisions, round points and updated cumulative scores. Keep lifetime statistics and previous matches off this leaderboard. Continue to the next round or Match Completion without a separate round-results screen. Preserve access to completed round history.

Personal Analysis is a separate destination from Home. A player's room role alone establishes no entitlement to private analysis. Apply D14–D15 to report access and visible fields. Existing AI, settings, profile, achievement and broader leaderboard plans retain their later scope. Their placement is outside this screen map.

## Continuity

Both `/` and `/lobby.html` serve the same document. The public routes are Home, `#create-room` and `#join-room`. Session membership takes priority over browser history. The app displays recovery until the server supplies a room and, for an active room, a match snapshot. The room owns the lobby and countdown. The match phase owns play and completion. No credentials appear in URLs. Explicit leave returns to Home.

Create Room sends optional validated rounds, timer, visibility and scoring mode with the host name. Existing name-only clients retain the defaults. Team modes require the host to assign the roster after players join. The server checks the roster again before countdown. Personal Analysis is labelled as future functionality. Navigation must not act as an implicit leave, resubmit a choice, change a deadline or expose another player's data. On recovery, use the authoritative room and match snapshots to restore the appropriate screen even if the round changed.

Use [D11–D12](pre-m4-architecture-review.md#decision-register) for progression and unlimited matches. The earlier five-second example does not establish the approved timing.

## Approved Active Game direction

[Desktop host view](review/active-game-desktop.png) · [Mobile host view](review/active-game-mobile.png)

The desktop and mobile visual direction is approved. The desktop layout places decisions and host controls next to current standings. Mobile stacks the same panels, keeping the timer and decision buttons first. The last-round column refers to completed play. Expand history for past decisions and pair results. Participant views omit host actions. The sample roster, choices and time are illustrative.

## Implemented play and completion

The live screen shows a checked, pressed choice after server confirmation. The host sees whether the timer can continue. The current player's leaderboard row is highlighted. The caption identifies the last scored round and mode. More columns shows win, tie and loss counts. During voting the host also sees submission status. Reveals show locked choices in the leaderboard. History is initially collapsed during play.

Finishing or aborting switches to the completion view. Decisions disappear, history opens and the final standings and statistics remain available. An interruption shows completed rounds only and never declares a winner. The host can return the room to the lobby. A new match resets score details, history selection and choice state. Tables scroll within their own containers on narrow screens.
