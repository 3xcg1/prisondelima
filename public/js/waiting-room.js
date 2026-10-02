/** Render server-owned room snapshots in the lobby without mutating room state. */
export function bindWaitingRoom(socket) {
  const waitingRoom = document.querySelector("#waiting-room");
  if (!waitingRoom) return;

  const codeElement = waitingRoom.querySelector("#waiting-room-code");
  const noticeElement = waitingRoom.querySelector("#room-notice");
  const rosterElement = waitingRoom.querySelector("#room-roster");
  let currentRoom = null;

  const renderRoom = (room, notice) => {
    currentRoom = room;
    codeElement.textContent = room.code;
    noticeElement.textContent = notice;
    waitingRoom.hidden = false;
    rosterElement.replaceChildren();

    for (const player of room.players) {
      const row = document.createElement("li");
      row.className = "room-roster__player";

      const identity = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = player.displayName;
      const role = document.createElement("span");
      role.className = "room-roster__role";
      role.textContent = player.isHost ? "Host" : "Player";
      identity.append(name, role);

      const state = document.createElement("p");
      state.className = "room-roster__state";
      const connectionState = player.connected ? "Connected" : "Disconnected";
      const readyState = player.ready ? "Ready" : "Not ready";
      state.textContent = `${connectionState} · ${readyState}`;

      row.append(identity, state);
      rosterElement.append(row);
    }
  };

  socket.on("room:created", ({ room }) => {
    renderRoom(room, `Room ${room.code} created. Share the code to invite another player.`);
  });

  socket.on("room:joined", ({ room }) => {
    renderRoom(room, `You joined room ${room.code}.`);
  });

  socket.on("room:updated", ({ room }) => {
    if (!currentRoom || currentRoom.code !== room.code) {
      renderRoom(room, `Room ${room.code} is ready.`);
      return;
    }

    const previousIds = new Set(currentRoom.players.map((player) => player.playerId));
    const nextIds = new Set(room.players.map((player) => player.playerId));
    const addedPlayer = room.players.find((player) => !previousIds.has(player.playerId));
    const removedPlayer = currentRoom.players.find((player) => !nextIds.has(player.playerId));

    let notice = "Room roster updated.";
    if (addedPlayer) notice = `${addedPlayer.displayName} joined the room.`;
    else if (removedPlayer) notice = `${removedPlayer.displayName} left the room.`;
    else if (currentRoom.hostPlayerId !== room.hostPlayerId) {
      const host = room.players.find((player) => player.isHost);
      notice = `${host?.displayName || "A player"} is now the host.`;
    }
    renderRoom(room, notice);
  });
}
