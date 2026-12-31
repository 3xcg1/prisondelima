// Only public entry screens can be selected by URL. A live session owns its route.
export function screenFor(hash, member, roomState, phase) {
  if (roomState === "in_match") {
    if (!phase) return "recovering";
    return ["finished", "aborted"].includes(phase) ? "completion" : "game";
  }
  if (roomState) return "lobby";
  if (member) return "recovering";
  if (hash === "#create-room" || hash === "#join-room") return hash.slice(1);
  return "home";
}

export function bindNavigation() {
  let member = false;
  let roomState = null;
  let phase = null;
  const panels = document.querySelectorAll("[data-screen]");
  const draw = () => {
    const screen = screenFor(location.hash, member, roomState, phase);
    const hash = screen === "home" ? "" : "#" + screen;
    if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
    if (document.body.dataset.page === screen) return;
    document.body.dataset.page = screen;
    for (const panel of panels) {
      panel.hidden = !panel.dataset.screen.split(" ").includes(screen);
    }
    const target = document.querySelector("[data-screen]:not([hidden])");
    target?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", draw);
  return {
    draw,
    membership(active) {
      member = active;
      if (!active) { roomState = null; phase = null; }
      draw();
    },
    room(room) {
      roomState = room?.state ?? null;
      if (roomState !== "in_match") phase = null;
      draw();
    },
    match(currentPhase) {
      phase = currentPhase;
      draw();
    },
  };
}
