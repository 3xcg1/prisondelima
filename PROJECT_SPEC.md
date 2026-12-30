You are my senior software engineer.

We are transforming this project into a complete online multiplayer Prisoner's Dilemma game.

====================================================
CRITICAL INSTRUCTIONS
====================================================

This is an EXISTING project.

DO NOT blindly rewrite everything.

First inspect the entire project.

Explain:

- current architecture
- current files
- what already works
- what should be preserved
- what should be replaced

Wait for approval before making major architectural changes.

Never rewrite working code.

Never remove working features.

Implement one milestone at a time.

Preserve backward compatibility whenever possible.

### Existing Code Preservation

Treat the current project as the source of truth.

When implementing a milestone:

- Preserve existing functionality.
- Reuse existing code whenever practical.
- Prefer extending existing modules over replacing them.
- Refactor incrementally.
- Avoid unnecessary file renames.
- Do not delete code unless it has been fully replaced.
- Explain all breaking changes before implementing them.
- Wait for approval before any architectural rewrite.


====================================================
ENGINEERING DECISION MAKING
====================================================

When multiple valid solutions exist:

- Compare the options.
- Recommend the best option.
- Explain the trade-offs.
- Wait for approval before implementing the chosen approach.



====================================================
PROJECT STATUS
====================================================

This project is under active development.

Some features already exist.

Some features are partially implemented.

Some features are planned but not implemented.

Do not assume missing features are bugs.

Always inspect the existing implementation before deciding what to build next.


====================================================
PROJECT GOAL
====================================================

Build a production-quality online multiplayer game.

Priorities:

1. Clean architecture
2. Maintainable code
3. Modular design
4. Mobile friendly
5. Beginner friendly
6. Free to deploy
7. Easy to extend

====================================================
TECH STACK
====================================================

Frontend

- HTML
- CSS
- Vanilla JavaScript

Backend

- Node.js
- Express
- Socket.IO

Database

- SQLite

Version Control

- Git

Hosting Target

- Render Free Tier

Source Control

- GitHub

====================================================
PROJECT STRUCTURE
====================================================

Restructure into:

project/

    server/

        server.js

        socket.js

        matchmaking.js

        gameEngine.js

        playerManager.js

        ai.js

        statistics.js

        achievements.js

        database.js

    public/

        index.html

        lobby.html

        game.html

        profile.html

        leaderboard.html

        settings.html

        css/

        js/

            network.js

            game.js

            ui.js

            scoreboard.js

            profile.js

            statistics.js

            settings.js

        assets/

    database/

        game.db

## Gameplay direction before M4

This section governs future gameplay and navigation. The original flow, page layout, controls and scoring descriptions below preserve earlier design context and M3 behaviour where implemented. They do not override these targets. Original milestone acceptance criteria remain attached to their milestones. See the [roadmap](TODO.md).

- **Implemented and locally verified.** The [M3 contract](docs/m3-gameplay-contract.md) and [verification record](docs/milestone-3-verification.md) cover one shared all-pairs match, locked moves, timeout Defect, paused recovery and acknowledgement-based progression. Online acceptance remains pending.
- **Approved target, implementation underway.** M3.5-03 supersedes the M3 choice lock and automatic reveal on full participation. M3.5-04 replaces automatic timeout Defect with abstentions, nonempty voting ties resolving to Defect and whole-round No Decision. M3.5-05 keeps deadlines running during reconnects. See the [current event contract](docs/m3-gameplay-contract.md). Follow the [gameplay rules](docs/gameplay-rules.md) and [screen responsibilities](docs/interface-navigation.md) for M3.5 and later planning. Existing functionality remains until separately approved implementation.
- **D01–D15 APPROVED.** The [decision register](docs/pre-m4-architecture-review.md#decision-register) records the design requirements. The [roadmap](TODO.md) tracks implementation dependencies and acceptance criteria separately.

### Approved gameplay target

Keep one shared room and one roster across all rounds. Only the host starts from waiting with at least two connected ready players. The host chooses the number of rounds and selects individual pairwise, collective group or hybrid scoring. Preserve the existing payoff matrix for fully submitted individual play. Each member receives the full team payoff from the [collective matrix](docs/gameplay-rules.md#collective-group). Hybrid scoring weights available individual and team points 50/50, using a sole available component at full value.

Design for 2–8 social players and 20–40 team-building participants, including intermediate sizes. Company team-building does not require competing teams. D01 governs grouping within the shared room. A configurable maximum of 60 is subject to performance testing. Current configuration remains 3–32 with a default maximum of 20.

Players can revise Cooperate or Defect until closure. The server keeps the latest accepted choice, hides choices from others and hides vote totals until closing. When every participant has submitted, the host sees “All players have voted” and may close early or let the timer run to the original deadline. The indication does not lock choices. D07 governs visibility of individual submission progress. Lock and reveal all final submissions together. Preserve the accepted choice and deadline across reconnects. Restore the current round with editing while open and locked results after closure.

Missing moves are abstentions excluded from submitted totals. A nonempty tied vote means Defect. If nobody submits in the whole round, record No Decision in history and reports, award zero points to all, preserve standings and count the round toward completion. D06 governs the distinct case of one silent team while another submits.

### Approved screen target

Home offers Create Room, Join Room and Personal Analysis. Separate host configuration and joining from the Lobby roster, readiness and host controls. Active Game combines decisions, round progress and the current-match leaderboard. Use that leaderboard briefly for round points and updated cumulative scores, with no separate round-results screen. Match Completion presents final results. Keep private Personal Analysis and history separate from facilitator/group reporting. Preserve state and recovery across screens.

====================================================
GAME FLOW — ORIGINAL DESIGN CONTEXT
====================================================

HOME

↓

Choose

- Create Room
- Join Room
- Play AI
- Statistics
- Settings

↓

Lobby

↓

Waiting Room

↓

Players Join

↓

Host Configures Match

↓

Players Ready

↓

Pre-Match Countdown (3...2...1)

↓

Match Starts

↓

Gameplay

↓

Players Lock Choices

↓

All Participants Submitted or Server Deadline Reached

↓

Round Reveal

↓

Score Update

↓

Next Round

↓

Repeat Until Final Round

↓

Match Summary

↓

Statistics Updated

↓

Return to Lobby or Play Again


====================================================
GAME STATES — IMPLEMENTED M3 BASELINE
====================================================


M3 uses the approved Option C architecture. One shared match includes every room member in a fixed active roster. Each player locks one hidden Cooperate or Defect move per round. That move applies against every other participant. The server evaluates every unordered pair exactly once and sums each player's pairwise points. Default capacity remains 20 and minimum start eligibility is two connected ready players. Existing configurable capacity remains supported.

All players share choosing, reveal, paused, finished and aborted phases. A player's locked status is public, while their move remains private until round resolution. The final configured round resolves directly to finished. Every participant acknowledges a reveal before the next shared round. Missing choices at an enabled server deadline become Defect and are labelled as timeouts. No-timer rounds wait for every choice. The host can end unlimited matches after a completed reveal.

Temporary disconnection pauses the entire match and remaining turn time for recovery. The same player, match, round and locked choice can resume within the existing 30-second credential window. All disconnected participants must return before play resumes. Expiry or explicit departure aborts the shared match while retaining completed-round standings. Server restart or redeployment loses process-local state and ends affected sessions. Clients clearly release obsolete recovery state and permit a new room.

The in-match leaderboard includes every participant, with equal scores sharing competition rank. A unique round-score leader records a round win, shared leaders record a round tie, and lower scorers record a round loss. Rates and streaks describe completed resolved moves, including disclosed timeout defaults.

M3 incrementally presents gameplay inside the existing lobby page using separate game and scoreboard modules. This preserves one Socket.IO connection and its private tab-scoped recovery credential. The earlier game.html layout is illustrative. Screen routing remains a future architecture decision.

Render staging preparation is authorized during M3. Service creation, deployment and spending require separate approval. The coordinator may make reviewed local commits. GitHub pushes are performed exclusively by the user.



====================================================
MATCH SETTINGS — M3 BASELINE
====================================================

Host chooses:

Rounds

5

10

20

50

Custom

Unlimited

Custom rounds are a whole number from 1 through 1000. The room snapshot represents unlimited rounds as `rounds: null`.

Optional timer

30

60

90

No timer

The room snapshot represents no timer as `turnTimerSeconds: null`.

====================================================
GAMEPLAY
====================================================

Each player has two buttons.

Cooperate

Defect

After selecting:

Disable buttons.

Display:

"You have locked your choice."

Do NOT reveal the move.

When all participants have submitted or the server deadline resolves missing choices:

Reveal

Your move

Opponent move

Points earned

Running score

Round winner

Next round button

====================================================
SCORING
====================================================

Classic Prisoner's Dilemma

CC

3 / 3

CD

0 / 5

DC

5 / 0

DD

1 / 1

====================================================
LIVE SCOREBOARD
====================================================

Display:

Current round

Remaining rounds

Your score

Opponent score

Rounds won

Rounds tied

Rounds lost

Progress bar

====================================================
MATCH HISTORY
====================================================

Show every round.

Round

Your move

Opponent move

Points

Running total

====================================================
MATCH SUMMARY
====================================================

Winner

Final score

Cooperation rate

Defection rate

Average score

Longest streak

====================================================
PLAYER PROFILE
====================================================

Nickname

Avatar

Games played

Wins

Losses

Draws

Lifetime score

====================================================
BEHAVIOUR ANALYSIS
====================================================

Track

Cooperate %

Defect %

Opening move

Forgiveness

Retaliation

Risk level

Longest cooperation streak

Longest defection streak

Average score

Generate behaviour badge.

Examples

Peacekeeper

Balanced

Strategist

Ruthless

Unpredictable

====================================================
ACHIEVEMENTS
====================================================

Trust Builder

Master Betrayer

Iron Wall

Tit-for-Tat

Perfect Match

Win Streak

====================================================
AI MODE
====================================================

Implement:

Always Cooperate

Always Defect

Random

Tit For Tat

Grim Trigger

Pavlov

Adaptive AI

====================================================
MATCHMAKING
====================================================

Room system

Private rooms

Public rooms

Random matchmaking

Behaviour matchmaking

Research mode

====================================================
LEADERBOARD
====================================================

Rank by

Wins

Score

Cooperation rate

Defection rate

Win streak

====================================================
SETTINGS
====================================================

Dark mode

Light mode

Sound

Animations

Notifications

====================================================
CODE QUALITY
====================================================

Use ES6 modules.

Avoid duplicated code.

Use classes where appropriate.

Keep functions short.

Document important functions.

Separate networking from game logic.

Separate UI from game logic.

====================================================
DEVELOPMENT PROCESS
====================================================

Do NOT implement everything at once.

Work in milestones.

Before coding each milestone:

Explain

- what files will change
- why
- expected impact

Wait for approval.

====================================================
MILESTONE 1
====================================================

Objectives

- Create the new project architecture.
- Preserve working code.
- Move code into modules.
- Implement Express.
- Implement Socket.IO.
- Serve frontend.
- Verify multiplayer connection works.

Definition of Done

A milestone is complete only when:

- All planned features for this milestone are implemented.
- Existing functionality remains operational.
- Manual testing passes.
- No critical known bugs remain.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.

Stop.

Wait for approval.

====================================================
MILESTONE 2
====================================================

Objectives

Build a complete multiplayer lobby and match setup system.

The lobby should allow players to create, discover, join, configure, and prepare for matches before gameplay begins.

Requirements

Room Management

- Create Room
- Join Room
- Leave Room
- Room Code Generation
- Room Code Validation
- Private Rooms
- Public Rooms
- Room Browser (optional if supported later)

Lobby

- Waiting Room
- Player List
- Host Identification
- Player Ready Status
- Ready / Not Ready Toggle
- Host Controls
- Match Settings Preview

Ready System

- Ready button
- Not Ready button
- Rooms support 2–20 players by default; the maximum capacity is configurable.
- Only the host can start, with at least two connected players ready.
- The server broadcasts one synchronized 3–2–1 pre-match countdown before the match-start transition
- An explicit leave during countdown cancels it and returns the remaining room to waiting

Match Configuration

Host can configure:

- Number of Rounds
- Turn Timer
- Public / Private Room
- AI Opponent (future compatible)
- Match Name (optional)

Networking

- Synchronize lobby state across all players.
- Notify players when someone joins or leaves.
- Notify players when settings change.
- Handle reconnects while in lobby.
- Handle unexpected disconnects.

Lobby recovery policy: a private reconnect credential can reclaim the same disconnected player for 30 seconds. During the grace period the room retains that player, readiness, and settings while showing the player as disconnected. If the host disconnects, authority moves to the earliest-joined connected player and does not move back on the host's return. An explicit leave remains immediate. A disconnect during countdown cancels the countdown. Expiry removes the disconnected player and closes the room if empty. Reconnecting to an `in_match` room is outside M2 and belongs to gameplay recovery.

Validation

Prevent:

- Invalid room codes
- Duplicate player names within a room
- Starting with insufficient players
- Invalid match settings

User Experience

Display:

- Room Code
- Connected Players
- Ready Status
- Host
- Match Settings
- Connection Status

Definition of Done

A milestone is complete only when:

- Players can create a room.
- Players can join an existing room.
- Room settings synchronize correctly.
- Ready system works correctly.
- Match starts only when requirements are met.
- Players can safely leave the room.
- Host migration works if the host disconnects.
- Manual testing passes.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.

Stop.

Wait for approval.

====================================================
MILESTONE 3
====================================================
Implement gameplay.

Hidden choices.

Round synchronization.

Scoreboard.

Round history.


Definition of Done

A milestone is complete only when:

- All 2–20 active players can complete one shared match successfully.
- Hidden choices remain hidden until all participants submit or the server deadline resolves the round.
- Simultaneous reveal works correctly.
- Score calculation follows the Prisoner's Dilemma payoff matrix.
- The scoreboard updates correctly after every round.
- Match history records every completed round.
- Turn synchronization is reliable.
- Invalid or duplicate submissions are rejected.
- Disconnects are handled gracefully.
- Reconnect recovery functions correctly (if implemented in this milestone).
- Manual testing passes.
- Existing functionality remains operational.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.

Stop.

Wait for approval.

====================================================
MILESTONE 3.5 — GAMEPLAY REFINEMENT AND SCREEN NAVIGATION
====================================================

Acceptance mapping and editable round closure are implemented. Preserve M3 acceptance evidence. Trace affected rules to the approved decision text. Verify revised gameplay, recovery, screen transitions and capacity against the [future acceptance plan](docs/pre-m4-architecture-review.md#future-acceptance-plan). Record tested limits and outstanding risks. Stop for review before M4.

====================================================
MILESTONE 4
====================================================

Unstarted. After M3.5 and separate approval, extend the original scope with private Personal Analysis, scoring-version-aware history, abstention-aware metrics and separate facilitator/group reporting. Apply D13–D15 and storage requirements before persistence design. Include No Decision in history and reports, and verify access boundaries.

Implement player profiles.

Statistics.

Behaviour analysis.

Achievements.


Definition of Done

A milestone is complete only when:

- Players can create or use a profile.
- Nickname and avatar are stored correctly.
- Lifetime statistics update after every completed match.
- Match history is recorded correctly.
- Behaviour analysis generates accurate metrics.
- Behaviour badges are assigned correctly.
- Achievements unlock under the correct conditions.
- Player data persists correctly between sessions (if local persistence is implemented).
- Manual testing passes.
- Existing functionality remains operational.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.


Stop.

Wait for approval.

====================================================
MILESTONE 5
====================================================

Objectives

Align AI decisions and statistics with the finalized gameplay and disclosure rules.

Build a modular AI framework that supports multiple AI strategies without modifying the game engine.

Requirements

- Create a reusable AI framework.
- Separate AI logic from the game engine.
- Allow AI strategies to be added without changing existing code.
- Allow Human vs AI matches.
- Allow AI vs AI matches.
- Allow AI selection before a match starts.
- Record AI match statistics.
- Ensure AI follows the same game rules as human players.

Implement the following AI strategies:

- Always Cooperate
- Always Defect
- Random
- Tit For Tat
- Grim Trigger
- Pavlov
- Adaptive AI

Definition of Done

A milestone is complete only when:

- Human vs AI works.
- AI vs AI works.
- All AI strategies produce valid moves.
- Statistics update correctly.
- Manual testing passes.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.

Stop.

Wait for approval.

====================================================
MILESTONE 6
====================================================
Retain release-scale capacity, privacy and screen accessibility checks after earlier M3.5 testing.

UI polish.

Animations.

Responsive design.

Accessibility improvements.

Deployment preparation.

Stop after every milestone.

Never continue automatically.

Definition of Done

A milestone is complete only when:

- The interface is responsive on desktop, tablet, and mobile devices.
- UI animations work smoothly without affecting gameplay.
- Sound effects function correctly and can be disabled.
- Accessibility improvements have been implemented and verified.
- Loading indicators and error messages are displayed appropriately.
- Dark mode and light mode work correctly.
- Performance meets acceptable standards during gameplay.
- Production deployment has been successfully tested.
- Manual testing passes.
- Existing functionality remains operational.
- Documentation is updated.
- TODO.md is updated.
- CHANGELOG.md is updated.

Stop.

Wait for approval.


====================================================
IMPORTANT
====================================================

Never rewrite the project from scratch.

Preserve working functionality whenever possible.

Always explain the plan before modifying files.

Do not implement features that are not described in this specification unless you first recommend them and receive approval.

If you believe a new feature would significantly improve the project:

- Explain the benefit.
- Explain the trade-offs.
- Wait for approval before implementing it.
