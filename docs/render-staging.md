# Render staging preparation

## Current boundary

Application preparation is local. A Render service has not been created, and no online deployment or internet-device acceptance is claimed. The user performs all GitHub pushes. Creating a service, deploying and incurring costs require separate approval.

The protected M2 baseline is `dda3669`. The coordinator handles local testing, change review and descriptive commits in the existing repository. The user can ask for a list of commits awaiting publication at any point.

## Initial dashboard setup after approval

1. Sign in to Render and authorize its GitHub connection for `3xcg1/prisondelima`.
2. Choose **New → Web Service** and select the repository.
3. Name it `prison-dilemma-staging`, choose Node runtime and an appropriate region, and select Free compute.
4. Use the repository root containing `package.json`. Set the build command to `npm ci --omit=dev` and the start command to `npm start`.
5. Turn automatic deployment Off. Set the health check path to `/healthz`.
6. Enter the environment settings below, using the actual HTTPS staging origin assigned to the service.
7. Review and approve the initial deployment. Confirm the deployed commit ID matches the intended local release after the user has published it.

`npm ci --omit=dev` installs locked runtime packages without local test tooling. `npm start` launches Express and Socket.IO on Render's port. The host terminates HTTPS and forwards both HTTP and upgraded WebSocket traffic to the same Node server. The application binds `0.0.0.0`.

| Setting | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24.16.0`, matching the locally verified runtime |
| `CLIENT_ORIGIN` | Actual `https://…onrender.com` origin, without a path |
| `MAX_ROOM_PLAYERS` | `20` |
| `SOCKET_PING_INTERVAL_MS` | `25000` |
| `SOCKET_PING_TIMEOUT_MS` | `20000` |
| `PORT` | Render-provided port, normally `10000` |

Store future secrets in Render's environment settings. Keep `.env` files outside Git. Runtime configuration fails safely when production lacks an explicit HTTPS browser origin. A staging deployment uses production runtime behaviour while remaining a separate testing service and URL.

## Updates without manual integration

1. Ask the coordinator to prepare and verify a staging update.
2. Review its commit summary and automated results.
3. Publish the approved commits to GitHub yourself using your preferred Git client. The coordinator can explain the current pending commits without operating a push.
4. Between test matches, open the staging service and choose **Manual Deploy → Deploy latest commit**. Alternatively approve a specific deployment action through a connected deployment tool in a future session.
5. Wait for the service to become live, check `/healthz`, and run the short room/game smoke test.

The application currently serves gameplay inside `/lobby.html`. Its testing label and no-index headers identify staging. Its URL remains publicly reachable. A future production service must have its own URL, environment and explicit release selection.

## Logs and troubleshooting

Open the service's **Logs** tab and use live viewing. Search `server.listening`, `server.stopping`, `server.stopped`, `room.match_started`, `match.state_changed`, `room.player_resumed`, `room.reconnect_window_expired` or `socket.event_rejected`. Build failures appear in the selected deploy's build log. Logs exclude hidden choices and reconnect credentials.

If the website is slow on first opening, wait approximately a minute for a sleeping Free service. The browser explains startup delay and offers a retry button after bounded automatic retries. If connection fails, check the deploy log, `PORT`, Node version and exact `CLIENT_ORIGIN`. Use the HTTPS URL so the browser opens secure WebSocket traffic. Inspect the `/socket.io/` upgrade in browser network tools during acceptance.

## Restart and storage policy

A temporary network failure can recover the same match within 30 seconds while its Node process survives. Server restart, redeployment or sleep ends all affected rooms and matches. A stale browser session is released with session-ended feedback and can create/join again. An existing WebSocket can be interrupted by platform maintenance, even on paid compute.

Free local files are temporary. A local SQLite file would be lost on restart/redeploy/sleep. A paid persistent disk preserves files, but restoring live matches also requires a separately designed durable-state recovery system. No database or storage service is introduced for M3 preparation.

Free instances sleep after 15 minutes without inbound HTTP/WebSocket messages, may restart, and share 750 running hours per workspace per month. Cold starts take approximately a minute. Free compute has 0.1 CPU and 512 MB RAM. Capacity must be measured with the online 20-player test. The smallest paid compute is published from US$7/month, with disks US$0.25/GB/month on paid compute. Bandwidth/build usage can produce extra charges or suspension. Check current dashboard allowances before deployment.

## Online acceptance awaiting service approval

After an approved deployment, the coordinator can run the real-browser gameplay acceptance against the actual website origin with

```bash
STAGING_URL=https://YOUR-STAGING-SERVICE.onrender.com npm run test:browser
```

Replace the example origin with the service URL. This command creates temporary test rooms on that website. It requires local Playwright browser prerequisites, launches no local application server and selects gameplay cases. Its isolated local-process restart case is excluded because Render restart must be authorized and tested through the service dashboard. Warm the Free service before starting. The normal command without `STAGING_URL` retains all local lobby/gameplay regression cases.

- Three real people play from independent devices, including Wi-Fi and mobile internet.
- Twenty active clients finish one shared match over the staging HTTPS endpoint. Record separately how many are automated clients and how many are human devices on distinct networks.
- Inspect pre-reveal and recovery payloads, verify scores against independent fixtures and confirm one shared reveal revision.
- Test Wi-Fi/mobile switching, airplane mode, browser refresh, multiple disconnects and 30-second expiry.
- Restart the service during a match. Confirm session-ended feedback, rejection of obsolete credentials and successful fresh-room creation.
- Verify abandoned-room cleanup, explicit leave, all-player standings, final results and rematch.
- Record deployed commit, date, devices, browsers, networks, failures and measured connection behaviour.

## Provider references

Checked during planning on 2026-12-05. Recheck the dashboard before purchasing or deploying.

- [Render web service requirements](https://render.com/docs/web-services)
- [WebSocket support and shutdown behaviour](https://render.com/docs/websocket)
- [Free-tier limitations](https://render.com/docs/free)
- [Environment variables](https://render.com/docs/configure-environment-variables)
- [Node version selection](https://render.com/docs/node-version)
- [Deployment controls](https://render.com/docs/deploys)
- [Dashboard logs](https://render.com/docs/logging)
- [Current pricing](https://render.com/pricing)
