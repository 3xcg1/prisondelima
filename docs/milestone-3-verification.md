# M3 verification record

## Two-player start correction — 2026-12-30

Local verification passed 104/104 Node tests and 23/23 Chromium tests. One ready host was denied. Two browser contexts completed a 0–5 round. Three and twenty Socket.IO clients saw their complete rosters with exactly two ready. The browser suite also exercised countdown cancellation and a 20-connection rematch reset. Online verification remains open. Earlier records reflect the former three-player minimum.

## 2026-12-28 Render preflight

Started clean at `77a273d` matching the local origin/main tracking reference. One read-only reviewer checked Render limits and finished. Updated server/config.js, test/milestone3-staging.test.js, the environment example, staging and recovery docs, project records and the repository skill `$prepare-render-staging`. No account operations, deployment or push.

- `npm test` passed 103/103. The full Chromium command below passed 22/22, including 20 automated connections. `npm ci --omit=dev --dry-run --no-audit --no-fund` succeeded. The dry run checked the install plan only. There is no build script.
- `NODE_ENV=production RENDER=true RENDER_EXTERNAL_URL=https://pd-staging.onrender.com CLIENT_ORIGIN= PORT=10000 npm start` used simulated platform values locally. `curl -fsS http://localhost:10000/healthz` returned healthy JSON. `curl -fsSI http://localhost:10000/lobby.html` returned 200 with the expected WSS policy. The server stopped cleanly. No public hostname was contacted by these checks.
- Codex quick_validate.py, skill link and UI metadata checks passed. Future session discovery remains to be confirmed.
- Next, verify the intended GitHub SHA and approval before following [the staging guide](render-staging.md). Public TLS, cloud capacity, independent devices and online restart remain unverified. SQLite is still outside M3.

## Earlier 2026-12-28 handover

Work remains in M3-12 and M3-13. After `git fetch origin`, clean main and origin/main both pointed to `c18398f` (0 ahead, 0 behind). This supersedes the historical branch comparison below. No deployment or push. Node 24.16.0. No build script.

1. Baseline at session start passed 101 Node tests and 20 Chromium cases. The existing recovery corrections use a heartbeat-aware retry window. `npm ls ws` confirmed engine.io-client 6.6.9 and shared ws 8.23.4.
2. All three agents completed and were closed. Frontend changed public/js/game.js, public/css/main.css and browser-tests/gameplay.spec.js. Backend changed server/gameEngine.js, server/match-service.js and test/milestone3-game-engine.test.js. Hosting research updated docs/render-staging.md. Coordinator reviewed and integrated, refined touch emulation and layout, added browser-tests/roster.spec.js, adjusted playwright.config.js and updated README.md, TODO.md, CHANGELOG.md, docs/m3-gameplay-contract.md and this record.
3. Focused engine tests passed 22 cases. The agent measured median serialization per 20-player publish at 21.40 µs before and 7.60 µs after in memory. This excludes network costs. The full-room Playwright check passed alone with 20 sockets ready in 4553 ms on one local browser. Two equal groups switched choices between rounds. Each player finished on 86 points. Exactly one leave closed the room.
4. First integration run passed 102 Node and 21 of 22 browser tests. Touch emulation exposed a 550px document at 360px. Constraining both page grids and wrapping unbroken text fixed the overflow. The unchanged width check passed in isolation.
5. `npm start` logged port 3000. `curl -fsS http://localhost:3000/healthz` returned healthy JSON and `curl -fsS http://localhost:3000/lobby.html` returned the lobby page. SIGINT stopped the process. Production environment startup, headers, origin enforcement and replacement run locally in test/milestone3-staging.test.js.

### Final local verification and continuation

- `npm test` passed 102/102. `npm run test:dependencies` and `npm audit --omit=dev` each reported zero vulnerabilities. No package changes.
- `LD_LIBRARY_PATH=/tmp/prison-browser-deps/extracted/usr/lib/x86_64-linux-gnu PLAYWRIGHT_BROWSERS_PATH=/tmp/prison-dilemma-browsers npm run test:browser` passed 22/22 including desktop and emulated phone, recovery, restart, and room closure. This command also ran with `-- browser-tests/roster.spec.js` and `-- --grep 'mobile Chromium'` separately. The full final run connected 20 automated clients in 4971 ms. These paths refer to preinstalled browser prerequisites on this machine.
- `git diff --check` passed. The local checkpoint containing this record is titled “M3: verify full rooms and mobile play and reuse rankings and history”. Locate it with `git log -1 --oneline -- docs/milestone-3-verification.md`. No workers remain active.
- Next session should check `git status -sb` and publication status, then confirm explicit approval for Render Free staging before creating anything. Use docs/render-staging.md for the deployment and online checklist. Verify the published revision, no-charge conditions, real devices and independent networks, provider restart and 20-client capacity. No public URL or physical-device evidence yet. Keep M3 open through that review. SQLite schema, migrations, backup and restore tests belong to M4 after approval. No database exists to test today.

## Historical protected baseline and GitHub comparison

Checkpoint `dda3669` exists and the repository was clean before M3. An authorized read-only fetch of GitHub references succeeded. GitHub main was `64c3ee5` and local main contained 25 additional commits, with zero GitHub-only commits. No push was performed. Subsequent M3 local commits add to this list.

The unpublished baseline commits, oldest first, were

```text
ae85260 Complete Milestone 1 foundation: config logging validation
11c2b91 Complete Milestone 1 reconnect baseline
978e49c Add Codex project development instructions
13a9442 Milestone 1: Add Socket IO heartbeat and liveness handling
ccda51a Milestone 1: Add automated baseline tests
428c78b Milestone 1: Classify legacy prototypes
6c5e7e3 Milestone 1: Document project architecture
7f8092a Milestone 1: Document Git workflow
01d2693 Milestone 1: Complete project foundation
976eeed Milestone 2: Add room state model
cad3880 Milestone 2: Add room creation
916019f Milestone 2: Add room joining
2ed2be0 Milestone 2: Add host authorisation
1ef2bee Milestone 2: Add host migration
7df80d2 Milestone 2: Add lobby navigation
5663c19 Milestone 2: Add room create and join forms
ca04d8c Milestone 2: Add synchronised waiting room
6602813 Milestone 2: Add ready state
49c3dd1 Milestone 2: Add match settings
8c8eb26 Milestone 2: Add match start countdown
9a155cd Milestone 2: Add lobby disconnect recovery
d0f0208 Milestone 2: Complete lifecycle test coverage
9aea803 Milestone 2: Complete lobby and room lifecycle
27cfe6a Milestone 2: Complete multiplayer room lifecycle
dda3669 Milestone 2: Checkpoint existing corrections before M3
```

## Implemented scope

One shared fixed-roster all-pairs match, 3–20 default active players, hidden locks, authoritative deadline resolution, shared reveals, all-player history/standings, rates/streaks, recovery pause/resume, abort, terminal return and play-again. Existing configured capacity remains supported. M3 uses a gameplay panel inside the existing lobby page with one socket and recovery credential lifecycle.

Temporary network disconnection retains identity and locked moves within 30 seconds. Server replacement clears state and ends the session. Staging preparation includes origin enforcement for both transports, production configuration validation, health endpoint, 16-KiB incoming packet bound, per-socket event budget, security headers, explicit host binding, graceful shutdown and startup retry feedback.

## Verification status

Local verification completed across 2026-12-05–06 using Node 24.16.0. The resumed session collected the previously completed browser run and reran the full Node suite after correcting the final two failures. No automated case was skipped or removed.

| Check | Result |
| --- | --- |
| `npm test` | 97 passed, 0 failed/skipped; final resumed run approximately 88 seconds |
| Chromium `npm run test:browser` | 20 passed, 0 failed/skipped; approximately 90 seconds |
| JavaScript syntax checks | All server, browser, test and Playwright configuration files passed |
| `git diff --check` | Passed |
| `npm audit --omit=dev --json` | Refreshed after resume; zero runtime findings |
| `PORT=0 npm start` | Structured listening event followed by clean stopping/stopped events. Initial sandbox port denial was resolved by the authorized local startup check outside the sandbox |
| `npm run build` | Attempted. The project has no build script |
| Remote browser selection | `STAGING_URL=https://staging.example.test npm run test:browser -- --list` selected six website gameplay cases without connecting to the example host |

The 97 Node cases retain all original M1/M2 cases and add scoring over 3–20 players, configured-capacity compatibility, 1,000-round boundaries, secrecy, incremental history, duplicate/stale/forged requests, all-player barriers, real 30-second deadline and recovery expiry, repeated recovery with a lost rotation reply, server replacement, production origin checks for both transports, payload bounds and event limits.

The 20 Chromium cases retain 13 lobby acceptance cases and add seven gameplay cases. They cover a full match and reset, locked-choice refresh, safe rejection, real process restart, lost recovery response, pending-choice concurrency and two-round history accumulation. The full-match case also exercises a 390-pixel viewport without page overflow and keyboard activation.

The interrupted run had two failures. An added error-event tag changed the exact legacy connection error envelope; tags are now scoped to new gameplay errors and the original M1/M2 assertion passes unchanged. The unlimited-match test expected repeated full history after terminal transition; it now verifies the delivered history offset, completed round count, retained reveal and all-player totals. Both failures are resolved in the final passing suite.

The verification worker stopped before its last review completed. The coordinator took over the remaining test correction, full regression, documentation and commit review sequentially. No partially running test remains from that interruption.

Automated local tests establish local behaviour. Online Render, real-device and independent-network acceptance remain pending approval and service creation. M3 remains open for that acceptance and final review.

## Historical dependency maintenance (superseded by c18398f)

Compatible `npm update` and non-forced `npm audit fix` were applied within existing package ranges. No direct dependency was added or removed and package.json version ranges remain intact. Runtime fixes include body-parser 2.4.0, engine.io 6.6.13, proxy-addr 2.0.8, qs 6.17.1, socket.io-adapter 2.5.9 and server-side ws 8.23.1. Compatible development updates include socket.io-client 4.8.4 and engine.io-client 6.6.8.

A fresh production-only audit reports zero vulnerabilities. The full audit retains three high findings through development-only socket.io-client → engine.io-client → ws 8.21.3. npm proposes a forced breaking client downgrade for those findings. That proposal was not applied. Render staging installation uses `npm ci --omit=dev`.

## Performance measurement

A local 20-player/1,000-round engine exercise resolved and advanced all rounds in approximately 30 ms. A final full snapshot measured approximately 2.80 MB with UUID player IDs. Ordinary unchanged-history snapshots measured approximately 6.3 KB and one-new-round updates approximately 9.1 KB after incremental history delivery. These observations are local measurements and do not establish Render capacity. Reconnect currently sends full retained history. Unlimited history grows in process memory without silent truncation.

## Remaining acceptance

- Actual Render HTTPS certificate and WebSocket upgrade/fallback.
- Three humans on separate devices including Wi-Fi and mobile internet.
- Twenty active clients through the staging URL, with human-device/network coverage explicitly recorded.
- Real-device temporary disconnection and recovery.
- Render restart/redeploy and fresh-session behaviour.
- Staging cleanup and measured resource/traffic behaviour.
- Wider browser/device, accessibility and production security certification in later milestones.
