# Legacy Prototype Classification

## Decision

The three root-level prototype files are **preserved unchanged and deprecated from the deployed application**. They are retained as historical product and interaction references only. They are not served by Express because the current application serves `public/` exclusively.

No file is archived or deleted in Milestone 1. Moving or removing them would change repository history and should occur only after their useful reference material is represented by tested, server-authoritative implementation in later milestones.

## Inventory

| File | Transport and scope | Preserved reference value | Disposition |
| --- | --- | --- | --- |
| `prisondilemma.html` | Browser `BroadcastChannel`; same-browser named room, peer greeting, hidden choice commit, timer, local round resolution, and score target. | Hidden-choice/reveal intent, payoff outcomes, timer and scoreboard interaction ideas. | Retained unchanged; deprecated; not deployed. |
| `pd-webrtc.html` | WebRTC data channel with manual offer/answer copy-paste; sends raw cooperate/defect messages. | Manual P2P connection experiment and minimal choice interaction. | Retained unchanged; deprecated; not deployed. |
| `pd-webrtc-v2.html` | WebRTC data channel with manual offer/answer copy-paste; client-side payoff table, round resolution, scores, and display. | Payoff matrix and basic round/score display reference. | Retained unchanged; deprecated; not deployed. |

## Relationship to the current application

The current application uses Express and Socket.IO with a server-owned event boundary:

- Static application files are served from `public/` only.
- Socket.IO connections receive `connection:ready` and client-originated events are validated.
- Liveness and reconnect transport behavior are configured centrally.

The prototypes do not meet that boundary. They have no server-side validation, permissions, reconnect/session recovery, authoritative game state, or secure production signalling. In particular, `prisondilemma.html` resolves scores in each browser, and both WebRTC pages rely on manual signalling and client-trusted messages.

## Reuse and migration boundary

Do not copy prototype JavaScript into the production codebase. Later milestones may use these as behavioral references only:

- Milestone 2 may use the prototype waiting/connection flow as UX input, but must use server-owned rooms and permissions.
- Milestone 3 may use the payoff matrix and hidden-choice intent, but must implement them in the authoritative game engine with validated state transitions.

The prototypes create no production API, Socket.IO event, data model, or compatibility commitment.

## Access and verification

When started with `npm start`, the current Express server makes these files unavailable at the root URLs:

- `/prisondilemma.html`
- `/pd-webrtc.html`
- `/pd-webrtc-v2.html`

Each should return the standard safe 404 JSON response. The files remain accessible as local source files for reference only.
