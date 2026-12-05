# Git Workflow and Review Quality Gates

This workflow applies to the current repository and supports the milestone approval gates in `PROJECT_SPEC.md` and `TODO.md`.

## Current user-approved M3 workflow

Work in the existing repository with one coordinator and exclusive worker file ownership. The coordinator owns integration, regression runs, documentation and Git operations. Use controlled sequential editing whenever shared-repository coordination is uncertain. Preserve unrelated user changes and keep commits scoped to reviewed, verified work. The user authorizes local commits throughout M3 and future milestones. Only the user performs GitHub pushes. Render creation, deployment and charges require separate approval. This explicit instruction supersedes the general branch preference below.

## Branch and checkpoint conventions

- `main` is the stable integration branch. Do not work directly on it when a separate branch is practical.
- Use a short-lived branch for an approved task, named `milestone-<number>/<short-topic>`, for example `milestone-1/document-git-workflow`.
- Before a material or multi-file change, recommend a checkpoint commit. A checkpoint is especially important before architectural changes, refactors, or work that may need review/reversal.
- Do not push automatically, rewrite history, delete branches, or use destructive Git commands without explicit approval.
- Keep one task or tightly related change set per branch/PR. Do not mix unfinished later-milestone work into an earlier milestone change.

## Commit conventions

Use concise, imperative messages scoped to the active milestone:

```text
Milestone <number>: <short description>
```

Examples:

```text
Milestone 1: Add Socket.IO validation
Milestone 1: Document project architecture
Milestone 2: Implement lobby creation
```

- Commit only intentional files; inspect `git status` before committing.
- Never commit `.env`, `.env.*`, `node_modules/`, logs, credentials, generated database files, or other secrets. Use `.env.example` for non-secret configuration documentation.
- The current recent history already follows the `Milestone 1:` convention; new commits should retain it.

## Pull request and review expectations

Each pull request or equivalent review request must state:

- The TODO task(s) completed and the milestone scope.
- Files changed and why.
- Any architecture, event-contract, configuration, or migration impact.
- Verification performed, including command output summary and manual checks where relevant.
- Known limitations, technical debt, and remaining blockers.

Reviewers must confirm:

- The change implements only approved scope and does not begin a later milestone.
- Existing behavior is preserved unless a documented and approved migration says otherwise.
- Client-originated Socket.IO events have an event name, payload validation, success response, and safe error response.
- Secrets, stack traces, and internal configuration are not exposed.
- Tests and documentation match the implementation.

## Required verification before merge

For every application or test change:

1. Run `npm test`; it must pass before merge.
2. For lobby/client/UI changes, run `npm run test:browser` after installing Chromium and its Linux prerequisites. Required acceptance cases must pass without skips; record browser/environment limitations honestly.
3. Run `npm start` and confirm the server starts with structured `server.listening` output.
4. Run `npm run build` if a build script exists. The current project has no build script; record that fact rather than treating it as a passing check.
5. Perform relevant manual checks for browser, HTTP, Socket.IO lifecycle, invalid input, disconnect/reconnect, or heartbeat changes. Record results in the appropriate verification documentation.
6. Inspect `git diff` and `git status` to confirm only intended changes are included.

For documentation-only changes, review the documented paths, commands, and current project behavior for accuracy. `npm test` remains recommended when the documentation changes an implementation contract or completion record.

## Incomplete or blocked work

- Do not mark a TODO task complete until its stated Definition of Done is met and verification is recorded.
- Keep incomplete tasks unchecked and state the blocking condition in `TODO.md` or the review request.
- Do not conceal failing tests or bypass quality gates. Report failures with the command, relevant error, impact, and next required action.
- If a blocker requires a product, architectural, security, dependency, or deployment decision, stop at that boundary and request approval. Do not substitute unapproved future work.
- Preserve safe partial work only when it is clearly documented, independently verifiable, and does not expose incomplete behavior as complete.

## Milestone completion and approval

A milestone may be marked complete only when:

- All tasks planned for that milestone are complete or explicitly removed through an approved specification update.
- Existing functionality remains operational.
- Required automated and manual verification passes; no critical known defect remains.
- `TODO.md`, relevant documentation, and `CHANGELOG.md` are updated.
- The implementation and review evidence identify remaining technical debt and follow-up work.

After completing a milestone, stop and obtain approval before beginning the next one. A completed review or merge does not authorize work from the next milestone.
