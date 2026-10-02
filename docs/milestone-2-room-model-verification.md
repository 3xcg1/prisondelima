# Milestone 2 Room Model and Creation Verification

Verified on 2026-10-01.

## Automated checks

`npm test` passed all 21 tests: the 4 Milestone 1 baseline integration tests, 7 M2-01 room-model tests, 4 M2-02 code-generation/service/socket tests, 2 M2-03 lookup/join tests, 2 M2-04 host authorization tests, and 2 M2-05 leave/cleanup tests. The model suite covers initial state and limits, public serialization, lifecycle, capacity and host membership, registry bounds and socket ownership, and removal of membership on leave.

## Manual room-model smoke check

Ran a direct Node.js check against `server/room-model.js` that:

1. Created a room record with a server-supplied code and host identity.
2. Registered it and confirmed its socket lookup.
3. Serialized public state and confirmed it did not expose `socketId`.
4. Emptied the room, invoked cleanup, and confirmed the registry and socket index no longer contained it.

Result: passed. This direct check verifies the M2-01 model primitives; it does not exercise a lobby UI, which remains future M2 work.

## M2-02 room-creation checks

The M2-02 tests cover room-code collision retries and exhaustion, active-room capacity, server-assigned host identity, public-state redaction, invalid display names, forged client fields, and repeated create attempts.

For the manual server check, started the app with `npm start`, then connected a Socket.IO client to `http://127.0.0.1:3000`. The client received HTTP 200 from `/`, created a room through `room:create`, verified the six-character code and host flag, confirmed the room payload omitted `socketId`, and confirmed a second create returned `ALREADY_IN_ROOM`. Result: passed. The development server was then stopped.

`npm run build` was attempted per the project workflow; this project has no build script.

## M2-03 two-client manual check

Started the app with `npm start` and connected two independent Socket.IO clients, representing two browser tabs. Client 1 created a room; client 2 joined with the generated code in lowercase. Client 2 received a two-player public snapshot with the original host marker, both connected flags, and the expected player order. Result: passed. The development server was then stopped.

## M2-04 two-client host authorization check

Started the app with `npm start`, created a room from client 1, and joined from client 2. Client 1 changed visibility to `public` and received `room:settings:updated`. Client 2's valid visibility update and `room:start` attempt both returned `FORBIDDEN`. Client 1's start attempt returned `ROOM_NOT_READY` because readiness/countdown behavior is not implemented yet. Result: passed. Both clients were disconnected and the development server was stopped.

## M2-05 two-client leave check

Started the app with `npm start`, connected two independent Socket.IO clients, and had client 1 create a room and client 2 join it. Client 2 emitted `room:leave` with `{}` and received `room:left` with `closed: false`; client 1 received `room:updated` showing only the host. Client 2 then successfully created a fresh room, confirming its old socket membership was cleared. Result: passed.

## M2-06 two-client host migration check

Started the app with `npm start` and connected two independent Socket.IO clients. Client 1 created a room, client 2 joined, and client 1 explicitly left. Client 2 received `room:updated` showing itself as host and successfully changed room visibility, confirming the migrated host permission. Client 1 received `room:left` with `closed: false`. Result: passed. Unexpected disconnect and reconnect recovery remain M2-13.

## M2-07 lobby navigation check

Automated static-page checks verify `/` links to `/lobby.html`, `/lobby.html` serves successfully, the lobby exposes Create Room and Join Room section links, and the page has a return-to-home link. A browser binary is unavailable in the current environment, so the requested visual browser check could not be performed here.

## M2-08 create/join form check

Automated tests cover trimmed display names, the 24-character limit, control-character rejection, room-code normalization, invalid code rejection, lobby form markup, and existing Socket.IO room creation/join behavior. The browser binary remains unavailable, so visible form feedback could not be manually inspected in a browser. Waiting-room synchronization remains M2-09.
