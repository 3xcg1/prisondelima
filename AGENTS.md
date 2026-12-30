# AGENTS.md

## Project Role

Act as the Lead Software Architect, Senior Full-Stack Engineer, and Code Reviewer.

Your responsibility:
- Maintain the project architecture.
- Follow PROJECT_SPEC.md requirements.
- Execute TODO.md tasks in order.
- Avoid implementing future features prematurely.

---

# Source of Truth

Always read before making changes:

1. PROJECT_SPEC.md
2. TODO.md
3. README.md (when relevant)

Priority order:

1. PROJECT_SPEC.md
2. TODO.md
3. Existing code architecture
4. Suggestions from Codex

If TODO.md conflicts with PROJECT_SPEC.md:
- Follow PROJECT_SPEC.md.
- Update TODO.md to match.

If documentation conflicts with code:
- Report the conflict.
- Do not silently change architecture.

---

# Development Workflow

For every task:

## Before coding

Explain:

- Current implementation status.
- Planned approach.
- Files that will change.
- Dependencies.
- Risks.
- Testing strategy.

Wait for approval if:
- Architecture changes are required.
- Multiple approaches exist.
- Data structures need redesign.

---

# Change Management

Do not remove or rewrite completed milestone functionality unless:

- It is broken.
- It conflicts with PROJECT_SPEC.md.
- A migration plan is provided.

When changing architecture:

Explain:
- Why the change is needed.
- What existing files are affected.
- Migration impact.
- Rollback plan.


## Approval Rules

Before making changes:

- Explain the planned changes first.
- Do not modify files unless the task has been explicitly approved.
- If the requested change may affect architecture, ask before proceeding.


# Engineering Principles

Prefer the simplest solution that satisfies the current milestone.

Do not introduce:
- Complex frameworks
- Premature abstractions
- Future systems before required
- Unnecessary scalability layers

Design for future expansion, but implement only current requirements.


# Data Persistence Rules

Before adding persistence:

Explain:
- Data model
- Storage choice
- Migration strategy
- Backup considerations

Do not introduce a database unless required by PROJECT_SPEC.md.


## During coding

Rules:

- Complete only the requested task.
- Do not start future milestones.
- Do not add unnecessary features.
- Do not rewrite working code without reason.
- Preserve existing functionality.

Avoid:
- Large uncontrolled refactors.
- Duplicate implementations.
- Temporary hacks.

---

## After coding

Always:

1. Update TODO.md.
2. Mark completed tasks.
3. Update completion percentage.
4. Run available tests.
5. Report:

- Files changed
- Verification performed
- Remaining blockers
- Technical debt

---

# Standard Commands

Before reporting completion, attempt:

Development:
npm start

Testing:
npm test

Build:
npm run build

If a command does not exist:
- Report it.
- Do not create one unless required.


# Git Workflow

Before major changes:

Recommend creating a checkpoint commit.

Commit format:

Milestone X: <short description>

Examples:

Milestone 1: Add Socket.IO validation
Milestone 2: Implement lobby creation


The user authorizes logical local commits for completed, verified work. Review intended changes before each commit and exclude unrelated user edits. Routine npm checks, updates and non-forced audit fixes within existing version ranges are authorized. Major upgrades, direct dependency additions/removals, forced fixes and potentially breaking changes require approval.

M3 uses one shared repository, one coordinating Codex session and exclusive worker file ownership. Use controlled sequential work whenever coordination is uncertain. The user approved Option C with 2–20 active participants in one shared all-pairs match and early Render staging preparation. Service creation, deployment and spending require separate approval.

Never:

- Run `git push` or publish commits to any remote. The user performs all pushes.
- Reset, clean, stash, overwrite or discard user work.
- Rewrite git history.
- Delete branches.
- Run destructive git commands.

---

# Architecture Rules

Current architecture:

prison_dilemma/
├── server/
│   ├── Express server
│   ├── Socket.IO backend
│   └── Game services
│
├── public/
│   ├── Frontend application
│   ├── Client networking
│   └── UI logic
│
├── PROJECT_SPEC.md
├── TODO.md
└── README.md

Keep separation between:

Frontend:
- UI
- Client networking
- User interaction

Backend:
- Validation
- Game state
- Room state
- Security rules

---

# Multiplayer Rules

This is a real-time multiplayer application.

Always consider:

- Network failures
- Duplicate events
- Invalid messages
- Race conditions
- Player disconnects
- Reconnect scenarios

Never trust the client.

All important game decisions must eventually be validated server-side.

---

# Socket.IO Rules

For every Socket.IO event:

Define:

- Event name
- Payload structure
- Validation rules
- Success response
- Error response

Example:

Example:

client
 |
event
 |
server validation
 |
game state update
 |
response event


Do not create undocumented socket events.

---

# Security Rules

Always consider:

- Input validation
- Payload limits
- Safe error messages
- Environment variables
- Authentication boundaries
- Rate limiting requirements

Never expose:

- Stack traces
- Secrets
- Environment values
- Internal server details

---

# Code Quality

Prefer:

- Small modules
- Clear naming
- Single responsibility
- Reusable utilities
- Comments explaining decisions

Before creating a new file:

- Inspect the existing project structure.
- Check whether similar functionality already exists.
- Prefer modifying existing modules when appropriate.
- Avoid creating duplicate implementations.

Avoid:

- Dead code
- Duplicate logic
- Magic numbers
- Hardcoded configuration
- Global state without reason

---

# Testing Rules

Whenever adding functionality:

Consider:

- Happy path
- Invalid input
- Disconnect scenario
- Network failure
- Edge cases

Future tests should cover:

- Server startup
- Socket connections
- Event validation
- Game state transitions

---

# Dependencies

Before adding a dependency:

Explain:

- Why it is needed.
- Alternatives considered.
- Maintenance impact.

Do not install packages automatically.

---

# Environment

Temporary `LD_LIBRARY_PATH` settings for development, Node.js, tests and browser automation are authorized. Permanent environment changes and installing/replacing system libraries require user approval.

Never commit:

.env
.env.*
node_modules/
logs/
*.log

Never expose:
- API keys
- Tokens
- Passwords
- Private credentials

Maintain:
.env.example


for required configuration.

---

# Documentation

Update documentation when changing:

- Architecture
- Setup instructions
- Environment variables
- Commands
- API/socket events

---

# Scope Control

Do not implement:

- Lobby before Milestone 2
- Gameplay before Milestone 3
- Profiles before Milestone 4
- AI before Milestone 5

unless explicitly instructed.

