# Render staging preparation

## Current boundary

Application preparation is local. A Render service has not been created, and no online deployment or internet-device acceptance is claimed. The user performs all GitHub pushes. Creating a service, deploying and incurring costs require separate approval.

## Before approval

Run the local checks in [the verification record](milestone-3-verification.md) with `STAGING_URL` unset. Record the candidate commit with `git rev-parse HEAD`. The project skill `$prepare-render-staging` can coordinate these checks. A healthy local server does not establish public reachability.

## Initial dashboard setup after approval

1. Have the user publish the approved commit and confirm its SHA on GitHub. Check the workspace's current usage, payment status and Free limits. Stop if costs or a paid plan are required.
2. Choose **New → Web Service** and select the approved GitHub repository and `main` branch. Use one Node service with Free compute. Singapore is a nearby [region](https://render.com/docs/regions) for Malaysian testers if available. Changing region later requires a new service.
3. Leave Root Directory blank when `package.json` is at the repository root. Set Build Command to `npm ci --omit=dev`, Start Command to `npm start` and Health Check Path to `/healthz`.
4. Set Auto-Deploy to **Off** and confirm it in service settings. Review the environment table below. Leave the default Render hostname enabled.
5. **Deploy Web Service starts the first public build and deployment**, even with automatic updates disabled. Stop here unless that action has explicit approval. After deployment, verify the live SHA, open the assigned HTTPS URL and check `/healthz` for `{"status":"ok"}`. Open `/lobby.html` and confirm the connection before sharing the URL.

`npm ci --omit=dev` installs locked runtime packages without local test tooling. `npm start` launches Express and Socket.IO on Render's port. The host terminates HTTPS and forwards both HTTP and upgraded WebSocket traffic to the same Node server. The application binds `0.0.0.0`.

| Setting | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24.16.0`, matching the locally verified runtime |
| `SKIP_INSTALL_DEPS` | `true` so the explicit build command handles installation once |
| `CLIENT_ORIGIN` | Leave unset for the assigned Render URL. For a custom domain set its exact HTTPS origin without a path. |
| `RENDER`, `RENDER_EXTERNAL_URL` | Provided automatically by Render. Leave unchanged. |
| `MAX_ROOM_PLAYERS` | `20` |
| `SOCKET_PING_INTERVAL_MS` | `25000` |
| `SOCKET_PING_TIMEOUT_MS` | `20000` |
| `PORT` | Leave unset. Render supplies this, normally `10000` |

Store future secrets in Render's environment settings. Keep `.env` files outside Git. Production accepts a single HTTPS browser origin. An explicit CLIENT_ORIGIN takes priority. Otherwise, on Render only, the server validates the assigned onrender.com URL. Missing or malformed settings stop startup. Never copy localhost values from .env.example to Render. A staging deployment uses production runtime behaviour while remaining a separate testing service and URL.

## Updates without manual integration

1. Ask the coordinator to prepare and verify a staging update.
2. Review its commit summary and automated results.
3. Publish the approved commits to GitHub yourself using your preferred Git client. The coordinator can explain the current pending commits without operating a push.
4. Between test matches, open the staging service and choose **Manual Deploy → Deploy latest commit**. Alternatively approve a specific deployment action through a connected deployment tool in a future session.
5. Wait for the service to become live, check `/healthz`, and run the short room/game smoke test.

The application currently serves gameplay inside `/lobby.html`. Its testing label and no-index headers identify staging. Its URL remains publicly reachable. A future production service must have its own URL, environment and explicit release selection.

## Logs and troubleshooting

Open the service's **Logs** tab and use live viewing. Search `server.listening`, `server.stopping`, `server.stopped`, `room.match_started`, `match.state_changed`, `room.player_resumed`, `room.reconnect_window_expired` or `socket.event_rejected`. Build failures appear in the selected deploy's build log. Logs exclude hidden choices and reconnect credentials.

If the website is slow on first opening, wait approximately a minute for a sleeping Free service. The browser explains startup delay and offers a retry button after bounded automatic retries. If connection fails, check the deploy log, `PORT`, Node version and effective HTTPS origin including any `CLIENT_ORIGIN` override. Use the HTTPS URL so the browser opens secure WebSocket traffic. Look for HTTP 101 on the `/socket.io/` WebSocket upgrade in browser network tools during acceptance.

## Restart and storage policy

A temporary network failure can recover the same match within 30 seconds while its Node process survives. Server restart, redeployment or sleep ends all affected rooms and matches. A stale browser session is released with session-ended feedback and can create/join again. An existing WebSocket can be interrupted by platform maintenance, even on paid compute.

Free local files are temporary. A local SQLite file would be lost on restart/redeploy/sleep. A paid persistent disk preserves files, but restoring live matches also requires a separately designed durable-state recovery system. No database or storage service is introduced for M3 preparation.

## Free hosting comparison for M3

Checked 2026-12-28. Prices are in USD. **Keep Render Free for scheduled M3 tests.** It matches the existing GitHub release steps and serves HTTPS and Socket.IO together. Warm it before inviting players, use one process and deploy only between matches. No free option here guarantees uninterrupted play or verified 20-player capacity.

| Host and ongoing allowance | Compute, outbound traffic and files | Sleep, connections and fit |
| --- | --- | --- |
| [Render Free](https://render.com/docs/free) gives each workspace 750 shared running hours per calendar month without rollover. Exhaustion suspends Free web services until reset. Bandwidth or build overages can incur charges. Without a payment method, expect suspension or blocked builds respectively. | [0.1 CPU, 512 MB RAM](https://render.com/docs/compute-plans). [Hobby includes 5 GB/month](https://render.com/docs/outbound-bandwidth). Outbound WebSocket responses count. Billable public internet overage costs $0.15/GB. Temporary files only. Persistent disks require paid compute. | Sleeps after 15 minutes without inbound HTTP or WebSocket traffic. Allow about a minute to wake. See GitHub and WebSocket references below. |
| [Koyeb](https://www.koyeb.com/docs/faqs/pricing) includes one free web instance per organization. Card required. The FAQ describes a $29 verification hold and an immediate prorated Pro charge at signup. Avoid for a strict zero-spend test. | [0.1 vCPU, 512 MB RAM, 2 GB temporary SSD, no volumes](https://www.koyeb.com/docs/reference/instances). FAQ lists 100 GB/month and a future $0.04/GB overage rate once billing starts. | Frankfurt or Washington, DC only. Sleeps after one hour without traffic. [GitHub builds](https://www.koyeb.com/docs/build-and-deploy/deploy-with-git) and [WebSockets up to 12 hours with keep-alives](https://www.koyeb.com/docs/reference/edge-network). |
| [Railway Free](https://docs.railway.com/pricing/free-plan) offers $5/month without a card after a separate $5 trial lasting up to 30 days. Select Free and redeploy after trial. Services stop when credit runs out. | [Up to 1 vCPU, 0.5 GB RAM, 1 GB temporary disk](https://docs.railway.com/pricing/plans). A [0.5 GB persistent volume](https://docs.railway.com/volumes), compute and $0.05/GB egress share the credit. | Sleeps after 5–10 minutes without outbound traffic. [GitHub deploys](https://docs.railway.com/deployments/github-autodeploys) and [WebSockets without HTTP time limits](https://docs.railway.com/networking/public-networking/specs-and-limits). Useful for short tests if credit remains. |
| [Oracle Cloud](https://www.oracle.com/cloud/free/faq/) separates Always Free from $300 trial credit for up to 30 days. Expect card verification. Upgrading to paid usage exposes excess resources to charges. | [Always Free Arm A1](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) totals 2 OCPUs and 12 GB RAM, 10 TB outbound/month and 200 GB combined boot and block storage in the home region. | No routine request-based sleep. Oracle may reclaim idle VMs after seven days of low utilization. Replacement depends on capacity. More headroom, but we would manage GitHub pulls, Node, TLS, WebSocket proxying and patching ourselves. |

All four can run the existing Node.js and Express server with Socket.IO. Use one instance, keep polling and WebSocket upgrades on the same origin, and verify actual Node 24 availability in the build logs. Select the Free tier explicitly and stop if checkout requires a paid plan. Before granting access, confirm dashboard limits, region and billing settings. Never rely on idle sleep to cap costs because heartbeat traffic can keep services awake.

On replacement, assume temporary files disappear. For future SQLite work, mount the same retained Railway volume or preserve and reattach an Oracle block volume. Back up separately and test restoration. Neither restores the current in-memory match.

## Online acceptance awaiting service approval

After an approved deployment, the coordinator can run the real-browser gameplay acceptance against the actual website origin with

```bash
STAGING_URL=https://YOUR-STAGING-SERVICE.onrender.com npm run test:browser
```

Replace the example origin with the service URL. This command creates temporary test rooms on that website. It requires local Playwright browser prerequisites, launches no local application server and selects gameplay and full-room cases. The full-room case opens 20 independent WebSocket clients from one browser, checks two rounds, returns everyone to waiting and verifies one room closure. It reports the time until all connections are ready. For that case alone append `-- browser-tests/roster.spec.js`. This is a functional check, not a sustained load test. Its isolated local-process restart case is excluded because Render restart must be authorized and tested through the service dashboard. Warm the Free service before starting. The normal command without `STAGING_URL` retains all local lobby/gameplay regression cases.

- Three real people play from independent devices, including Wi-Fi and mobile internet.
- Twenty active clients finish one shared match over the staging HTTPS endpoint. Record separately how many are automated clients and how many are human devices on distinct networks.
- Inspect pre-reveal and recovery payloads, verify scores against independent fixtures and confirm one shared reveal revision.
- Test Wi-Fi/mobile switching, airplane mode, browser refresh, multiple disconnects and 30-second expiry.
- Restart the service during a match. Confirm session-ended feedback, rejection of obsolete credentials and successful fresh-room creation.
- Verify abandoned-room cleanup, explicit leave, all-player standings, final results and rematch.
- Record deployed commit, date, devices, browsers, networks, failures and measured connection behaviour.

## Provider references

Recheck plan terms and dashboard allowances before purchasing or deploying.

- [Render web service requirements](https://render.com/docs/web-services)
- [WebSocket support and shutdown behaviour](https://render.com/docs/websocket)
- [Free-tier limitations](https://render.com/docs/free)
- [Render-provided variables and build controls](https://render.com/docs/environment-variables)
- [Health checks](https://render.com/docs/health-checks)
- [Environment variables](https://render.com/docs/configure-environment-variables)
- [Node version selection](https://render.com/docs/node-version)
- [Deployment controls](https://render.com/docs/deploys)
- [Dashboard logs](https://render.com/docs/logging)
- [Current pricing](https://render.com/pricing)
