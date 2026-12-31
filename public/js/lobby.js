const DISPLAY_NAME_MAX_LENGTH = 24;
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/i;

export function validateDisplayName(value) {
  if (typeof value !== "string") {
    return { error: "Enter a display name." };
  }

  const displayName = value.trim();
  if (displayName.length === 0 || displayName.length > DISPLAY_NAME_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(displayName)) {
    return { error: "Enter a display name using 1–24 characters without control characters." };
  }
  return { value: displayName };
}

export function normalizeRoomCode(value) {
  if (typeof value !== "string") {
    return { error: "Enter a six-character room code." };
  }

  const roomCode = value.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    return { error: "Enter a valid six-character room code." };
  }
  return { value: roomCode };
}

/** Bind the existing room create/join protocol to the lobby's accessible forms. */
export function bindLobbyForms(socket) {
  const forms = [...document.querySelectorAll("[data-room-form]")];
  if (forms.length === 0) return () => {};

  let pendingForm = null;
  let completed = false;
  let restarting = false;

  const setBusy = (busy) => {
    for (const form of forms) {
      for (const control of form.querySelectorAll("button, input, select")) control.disabled = busy || completed || restarting;
    }
  };

  const showFeedback = (form, message, state) => {
    const feedback = form.querySelector("[data-form-feedback]");
    feedback.textContent = message;
    feedback.className = `form-feedback${state ? ` form-feedback--${state}` : ""}`;
  };

  const failPendingRequest = (message) => {
    if (!pendingForm) return;
    showFeedback(pendingForm, message, "error");
    pendingForm = null;
    setBusy(false);
  };

  for (const form of forms) {
    const action = form.dataset.roomForm;
    const displayNameInput = form.elements.namedItem("displayName");
    const roomCodeInput = form.elements.namedItem("roomCode");

    for (const input of form.querySelectorAll("input")) {
      input.addEventListener("input", () => {
        input.removeAttribute("aria-invalid");
        showFeedback(form, "", "");
      });
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (pendingForm || completed) return;
      showFeedback(form, "", "");

      const nameResult = validateDisplayName(displayNameInput.value);
      if (nameResult.error) {
        displayNameInput.setAttribute("aria-invalid", "true");
        showFeedback(form, nameResult.error, "error");
        displayNameInput.focus();
        return;
      }
      displayNameInput.removeAttribute("aria-invalid");

      let payload = { displayName: nameResult.value };
      if (action === "create" && form.querySelector("#initial-rounds")?.name === "initialRounds") {
        const raw = form.elements.namedItem("initialRounds").value;
        const rounds = raw === "" ? null : Number(raw);
        if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1 || rounds > 1000)) {
          showFeedback(form, "Use 1–1000 rounds or leave blank for unlimited.", "error");
          return;
        }
        payload.settings = { rounds, turnTimerSeconds: Number(form.elements.namedItem("initialTimer").value) || null,
          scoringMode: form.elements.namedItem("initialScoring").value, visibility: form.elements.namedItem("initialVisibility").value };
      }
      if (action === "join") {
        const codeResult = normalizeRoomCode(roomCodeInput.value);
        if (codeResult.error) {
          roomCodeInput.setAttribute("aria-invalid", "true");
          showFeedback(form, codeResult.error, "error");
          roomCodeInput.focus();
          return;
        }
        roomCodeInput.removeAttribute("aria-invalid");
        payload = { ...payload, roomCode: codeResult.value };
      }

      if (!socket.connected) {
        showFeedback(form, "The server is not connected. Wait for reconnection and try again.", "error");
        return;
      }

      pendingForm = form;
      setBusy(true);
      showFeedback(form, action === "create" ? "Creating your room…" : "Joining the room…", "pending");
      socket.emit(action === "create" ? "room:create" : "room:join", payload);
    });
  }

  socket.on("room:created", ({ room }) => {
    if (pendingForm?.dataset.roomForm !== "create") return;
    showFeedback(pendingForm, `Room ${room.code} created. Share this code with the other players.`, "success");
    pendingForm = null;
    completed = true;
    setBusy(false);
  });

  socket.on("room:joined", ({ room }) => {
    if (pendingForm?.dataset.roomForm !== "join") return;
    showFeedback(pendingForm, `You joined room ${room.code}.`, "success");
    pendingForm = null;
    completed = true;
    setBusy(false);
  });

  socket.on("app:error", ({ error }) => {
    if (!pendingForm) return;
    failPendingRequest(error?.message || "The request could not be completed. Please try again.");
  });

  // The waiting-room controller owns membership, including resume and failed recovery.
  const setRoomActive = (active) => {
    completed = active;
    pendingForm = null;
    setBusy(false);
  };

  socket.on("server:restarting", () => {
    restarting = true;
    setBusy(true);
  });

  socket.on("connection:ready", () => {
    restarting = false;
    setBusy(Boolean(pendingForm));
  });

  socket.on("disconnect", () => {
    failPendingRequest("Connection lost before the request completed. Reconnect and try again.");
  });
  return setRoomActive;
}
