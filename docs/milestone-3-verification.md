# M3 verification record

## Protected baseline and GitHub comparison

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

## Dependency maintenance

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
