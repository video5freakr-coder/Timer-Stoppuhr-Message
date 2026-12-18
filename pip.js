// Mini-Fenster (Bild-in-Bild) über die Document Picture-in-Picture API von Edge/Chrome.
// Zeigt eine Gruppe: Stoppuhr und Timer, nur Zahlen mit dem Namen klein darüber.
// Browser erlauben nur ein Mini-Fenster gleichzeitig: Der ⧉-Knopf einer anderen Gruppe wechselt die Gruppe.
// Fährt die Maus über das Fenster, erscheint klein der Umschalter Beide / Stoppuhr / Timer.
// Klingelt ein Timer, stoppt ein Klick auf seine Zeit den Alarm.
// Der kleine Knopf ↗ unten rechts holt die App nach vorne, ohne das Mini-Fenster zu schliessen.
// Unten links: Start/Pause der Gruppe (nur Symbol). Oben links (beim Darüberfahren): zwischen Gruppen wechseln.

import * as C from "./core.js?v=11.3.1";

const MODES = { both: "Beide", stopwatch: "Stoppuhr", timer: "Timer" };
const ICON_PLAY = '<svg viewBox="0 0 16 16" width="9" height="9" aria-hidden="true"><path d="M4 2.2v11.6L13.4 8z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16" width="9" height="9" aria-hidden="true"><rect x="3" y="2.2" width="3.4" height="11.6" rx="1" fill="currentColor"/><rect x="9.6" y="2.2" width="3.4" height="11.6" rx="1" fill="currentColor"/></svg>';

const PIP_CSS = `
:root { color-scheme: dark; --bg:#191919; --strong:rgba(255,255,255,.9); --muted:rgba(255,255,255,.42); --soft:rgba(255,255,255,.07); --danger:#eb5757; --danger-soft:rgba(235,87,87,.16); }
* { box-sizing: border-box; }
html, body { margin:0; height:100%; overflow:hidden; background:var(--bg); font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
.pip { position:relative; display:flex; flex-direction:column; justify-content:center; gap:1px; height:100%; padding:2px 8px; }
.modes { position:absolute; top:2px; right:3px; z-index:2; display:flex; gap:2px; opacity:0; transition:opacity .15s; }
body:hover .modes { opacity:1; }
.modes button { border:0; border-radius:6px; padding:1px 6px; font:inherit; font-size:9px; color:var(--muted); background:#262626; cursor:pointer; }
.modes button[aria-pressed="true"] { color:var(--strong); background:#333; }
.row { display:flex; flex-direction:column; min-height:0; border-radius:6px; }
.name { overflow:hidden; color:var(--muted); font-size:clamp(8px, min(4vw, 9vh), 13px); line-height:1.15; white-space:nowrap; text-overflow:ellipsis; }
.time { color:var(--strong); font-size:clamp(12px, min(15vw, 30vh), 90px); font-weight:360; letter-spacing:-.02em; font-variant-numeric:tabular-nums; line-height:1.02; }
.single .time { font-size:clamp(14px, min(18vw, 60vh), 120px); }
.overrun .time { color:var(--danger); }
.ringing { background:var(--danger-soft); cursor:pointer; animation:ring 1.2s ease-in-out infinite; }
@keyframes ring { 50% { background:transparent; } }
.empty { margin:auto; color:var(--muted); font-size:11px; }
.back { position:absolute; right:3px; bottom:3px; z-index:2; display:grid; place-items:center; width:16px; height:16px; padding:0; border:0; border-radius:5px; font:inherit; font-size:10px; line-height:1; color:var(--muted); background:rgba(255,255,255,.06); cursor:pointer; opacity:.55; }
.back:hover { opacity:1; color:var(--strong); background:rgba(255,255,255,.14); }
.toggle { position:absolute; left:3px; bottom:3px; z-index:2; display:grid; place-items:center; width:16px; height:16px; padding:0; border:0; border-radius:5px; color:var(--muted); background:rgba(255,255,255,.06); cursor:pointer; opacity:.7; }
.toggle:hover { opacity:1; color:var(--strong); background:rgba(255,255,255,.14); }
.groups { position:absolute; top:2px; left:3px; z-index:2; display:flex; gap:2px; opacity:0; transition:opacity .15s; }
body:hover .groups { opacity:1; }
.groups button { border:0; border-radius:6px; min-width:15px; padding:1px 4px; font:inherit; font-size:9px; color:var(--muted); background:#262626; cursor:pointer; }
.groups button[aria-pressed="true"] { color:var(--strong); background:#333; }
`;

export function pipSupported() {
  return "documentPictureInPicture" in window;
}

export async function openPip(controller, sounds, groupId) {
  let mode = MODES[controller.ui.pipMode] ? controller.ui.pipMode : "both";
  let group = groupId || controller.ui.pipGroup || "";
  const remember = () => { controller.ui.pipMode = mode; controller.ui.pipGroup = group; controller.saveUi(); };
  remember();

  const existing = window.documentPictureInPicture.window;
  if (existing) {
    existing._setGroup?.(group);
    existing.focus();
    return existing;
  }

  const pip = await window.documentPictureInPicture.requestWindow({ width: 170, height: mode === "both" ? 96 : 56 });
  const doc = pip.document;
  doc.title = "Lern-Timer";
  const style = doc.createElement("style");
  style.textContent = PIP_CSS;
  doc.head.append(style);
  const root = doc.createElement("main");
  root.className = "pip";
  doc.body.append(root);

  const modes = doc.createElement("div");
  modes.className = "modes";
  modes.innerHTML = Object.entries(MODES).map(([value, label]) => `<button type="button" data-mode="${value}">${label}</button>`).join("");
  root.append(modes);

  const back = doc.createElement("button");
  back.type = "button";
  back.className = "back";
  back.title = "Zur App (Mini-Fenster bleibt offen)";
  back.textContent = "↗";
  root.append(back);

  const toggle = doc.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle";
  toggle.dataset.state = "";
  root.append(toggle);

  const groupBar = doc.createElement("div");
  groupBar.className = "groups";
  root.append(groupBar);
  const FIXED = 4; // modes, back, toggle, groupBar stehen vor den Zeilen

  const rows = new Map();
  const empty = doc.createElement("p");
  empty.className = "empty";
  empty.textContent = "Gruppe nicht gefunden.";

  function buildRow(clock) {
    const row = doc.createElement("div");
    row.dataset.id = clock.id;
    row.innerHTML = '<div class="name"></div><div class="time"></div>';
    row._refs = { name: row.querySelector(".name"), time: row.querySelector(".time") };
    return row;
  }

  function currentGroup() {
    const groups = C.groupsOf(controller.clocks);
    return groups.find(item => item.id === group) || groups[0] || null;
  }

  function render() {
    const now = controller.now();
    modes.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
    const found = currentGroup();
    const shown = found ? found.clocks.filter(clock => mode === "both" || clock.kind === mode) : [];
    const ids = new Set(shown.map(clock => clock.id));

    for (const [id, row] of rows) {
      if (!ids.has(id)) { row.remove(); rows.delete(id); }
    }
    shown.forEach((clock, index) => {
      let row = rows.get(clock.id);
      if (!row) { row = buildRow(clock); rows.set(clock.id, row); }
      if (root.children[index + FIXED] !== row) root.insertBefore(row, root.children[index + FIXED] || null);
      const ms = clock.kind === "timer" ? C.timerMs(clock, now) : C.stopwatchMs(clock, now);
      const ringing = clock.kind === "timer" && C.alarmActive(clock, now);
      row.className = ["row", shown.length === 1 && "single",
        clock.kind === "timer" && (ms < 0 || (clock.running && ms <= 0)) && "overrun", ringing && "ringing"].filter(Boolean).join(" ");
      const time = C.formatCompact(ms, clock.kind);
      if (row._refs.name.textContent !== clock.label) row._refs.name.textContent = clock.label;
      if (row._refs.time.textContent !== time) row._refs.time.textContent = time;
    });
    // Start/Pause der angezeigten Gruppe (wie „Gruppe starten/pausieren/fortsetzen“).
    const groupState = found ? C.masterMode(controller.clocks, found.clocks.map(clock => clock.id)) : "start";
    if (toggle.dataset.state !== groupState) {
      toggle.dataset.state = groupState;
      toggle.innerHTML = groupState === "pause" ? ICON_PAUSE : ICON_PLAY;
      toggle.title = { pause: "Gruppe pausieren", resume: "Gruppe fortsetzen", start: "Gruppe starten" }[groupState];
    }
    toggle.hidden = !found;

    // Gruppenwahl: eine Nummer pro Gruppe, Name der Stoppuhr als Hinweis.
    const groups = C.groupsOf(controller.clocks);
    const signature = groups.map(item => `${item.id}:${item.stopwatches[0]?.label || item.label}`).join("|");
    if (groupBar.dataset.signature !== signature) {
      groupBar.dataset.signature = signature;
      groupBar.innerHTML = groups.length > 1 ? groups.map((item, index) =>
        `<button type="button" data-group="${item.id}" title="${(item.stopwatches[0]?.label || item.timers[0]?.label || item.label).replace(/"/g, "&quot;")}">${index + 1}</button>`).join("") : "";
    }
    groupBar.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(found && button.dataset.group === found.id)));

    if (!shown.length && !empty.isConnected) root.append(empty);
    if (shown.length && empty.isConnected) empty.remove();
  }

  pip._setGroup = value => {
    if (value) group = value;
    remember();
    render();
  };

  root.addEventListener("click", event => {
    if (event.target.closest(".back")) {
      // Holt das App-Fenster nach vorne; das Mini-Fenster bleibt offen.
      window.focus();
      return;
    }
    if (event.target.closest(".toggle")) {
      const found = currentGroup();
      if (found) {
        sounds.unlock();
        controller.master(found.clocks.map(clock => clock.id));
        render();
      }
      return;
    }
    const groupButton = event.target.closest("button[data-group]");
    if (groupButton) {
      group = groupButton.dataset.group;
      remember();
      render();
      return;
    }
    const modeButton = event.target.closest(".modes button[data-mode]");
    if (modeButton) {
      mode = modeButton.dataset.mode;
      remember();
      render();
      return;
    }
    const row = event.target.closest(".row.ringing");
    if (row) {
      sounds.unlock();
      controller.stopAlarm(row.dataset.id);
      render();
    }
  });

  // Das Mini-Fenster ist sichtbar – seine eigenen Timer werden nicht gedrosselt.
  const interval = pip.setInterval(render, 250);
  const unsubscribe = controller.subscribe(render);
  pip.addEventListener("pagehide", () => {
    pip.clearInterval(interval);
    unsubscribe();
  });
  render();
  return pip;
}
