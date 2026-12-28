---
name: prepare-render-staging
description: Prepare, verify or troubleshoot this Prisoner's Dilemma game's Render Free staging release, including GitHub handoff, Socket.IO connectivity and storage readiness. Use for staging work, not general gameplay edits.
---

# Prepare Render staging

Work from the Git root. Follow `AGENTS.md` and use [the staging guide](../../../docs/render-staging.md) for dashboard values, official links and online acceptance. Check [the verification record](../../../docs/milestone-3-verification.md) for prior evidence. Recheck current provider limits before recommending a release.

## Local checks

1. Inspect `git status -sb`, the candidate SHA, `package.json`, lockfile and `.env.example`. Use the Node version in the guide, npm and the [README](../../../README.md) browser prerequisites. Keep secrets and reconnect tokens out of reports.
2. Trace `server/config.js` and `server/server.js`. Confirm production validates the explicit HTTPS origin or Render's assigned URL, Express and Socket.IO share the platform port on all interfaces, and only one instance owns rooms. Check production dependency resolution with `npm ci --omit=dev --dry-run`. An actual clean install replaces local dependencies.
3. Clear `STAGING_URL` for local runs. Run `npm test` and `npm run test:browser`. Check `npm start`, local `/healthz` and `/lobby.html`. Stop only processes you started. Use `test/milestone3-staging.test.js` to isolate origin, transport and restart problems and `browser-tests/roster.spec.js` for full-room scoring and cleanup.
4. Check current storage code. Treat Free local SQLite files as disposable. If durable records are required, flag the storage decision and require tested backup and restoration before claiming persistence. Live room recovery also depends on the same server process.

## Release and diagnosis

- Hand the reviewed SHA to the user for GitHub publication. Never push, spend, create paid resources or change account settings. Stop before service creation, deployment, restarts or remote tests unless the specific action has separate approval. Creating the service triggers its first deploy.
- For an approved release, follow the guide's manual GitHub-to-Render workflow between matches. Compare the deployed SHA with the approved SHA. Verify health, HTTPS lobby, secure WebSocket upgrade and polling fallback before inviting testers.
- For startup failures check Node version, production dependencies, origin and port logs. For a healthy page with failed joins inspect the browser origin, CSP and `/socket.io/` transport. Distinguish cold starts and process replacement from a temporary network drop.
- Report commands, results and blockers separately for local checks, platform deployment and online play. Distinguish simulated clients from people on independent networks.
