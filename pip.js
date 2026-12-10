// Mini-Fenster (Bild-in-Bild) über die Document Picture-in-Picture API von Edge/Chrome.
// Zeigt eine Gruppe: Stoppuhr und Timer, nur Zahlen mit dem Namen klein darüber.
// Browser erlauben nur ein Mini-Fenster gleichzeitig: Der ⧉-Knopf einer anderen Gruppe wechselt die Gruppe.
// Fährt die Maus über das Fenster, erscheint klein der Umschalter Beide / Stoppuhr / Timer.
// Klingelt ein Timer, stoppt ein Klick auf seine Zeit den Alarm.
// Der kleine Knopf ↗ unten rechts holt die App nach vorne, ohne das Mini-Fenster zu schliessen.

import * as C from "./core.js?v=11.2.2";

const MODES = { both: "Beide", stopwatch: "Stoppuhr", timer: "Timer" };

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
      if (root.children[index + 2] !== row) root.insertBefore(row, root.children[index + 2] || null);
      const ms = clock.kind === "timer" ? C.timerMs(clock, now) : C.stopwatchMs(clock, now);
      const ringing = clock.kind === "timer" && C.alarmActive(clock, now);
      row.className = ["row", shown.length === 1 && "single",
        clock.kind === "timer" && (ms < 0 || (clock.running && ms <= 0)) && "overrun", ringing && "ringing"].filter(Boolean).join(" ");
      const time = C.formatCompact(ms, clock.kind);
      if (row._refs.name.textContent !== clock.label) row._refs.name.textContent = clock.label;
      if (row._refs.time.textContent !== time) row._refs.time.textContent = time;
    });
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
    const modeButton = event.target.closest("button[data-mode]");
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
