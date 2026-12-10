// Mini-Fenster (Bild-in-Bild) über die Document Picture-in-Picture API von Edge/Chrome.
// Das Fenster bleibt über allen anderen Fenstern sichtbar, bis du es schliesst.
// Modus: "both" (Stoppuhren und Timer), "stopwatch" oder "timer". Die Schrift wächst mit dem Fenster.

import * as C from "./core.js?v=11.1";
import { ICONS } from "./ui.js?v=11.1";

const MODES = { both: "Beide", stopwatch: "Stoppuhr", timer: "Timer" };

const PIP_CSS = `
:root { color-scheme: dark; --bg:#191919; --text:rgba(255,255,255,.78); --strong:rgba(255,255,255,.9); --muted:rgba(255,255,255,.42); --soft:rgba(255,255,255,.07); --danger:#eb5757; --danger-soft:rgba(235,87,87,.16); --ok:#4dab9a; --accent:#2383e2; }
* { box-sizing: border-box; }
html, body { margin:0; height:100%; overflow:hidden; background:var(--bg); color:var(--text); font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; font-weight:400; }
.pip { position:relative; display:flex; flex-direction:column; gap:2px; height:100%; padding:3px 6px; }
.modes { position:absolute; top:3px; right:4px; z-index:2; display:flex; gap:2px; opacity:0; transition:opacity .15s; }
body:hover .modes { opacity:1; }
.modes button { min-width:0; min-height:0; padding:2px 6px; border-radius:6px; font-size:10px; font-weight:500; color:var(--muted); background:#262626; }
.modes button[aria-pressed="true"] { color:var(--strong); background:#333; }
.list { display:flex; flex-direction:column; gap:2px; min-height:0; }
.row { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:0 6px; padding:2px 4px; border-radius:7px; }
.row + .row { border-top:1px solid var(--soft); }
.meta { grid-column:1 / -1; display:flex; gap:6px; justify-content:space-between; font-size:10px; line-height:1.2; color:var(--muted); }
.name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500; }
.status { white-space:nowrap; }
.time { color:var(--strong); font-size:clamp(14px, 11vw, 64px); font-weight:300; letter-spacing:-.02em; font-variant-numeric:tabular-nums; line-height:1.05; }
.secondary .time { font-size:clamp(12px, 7vw, 36px); }
.actions { display:flex; gap:3px; }
button { display:inline-grid; place-items:center; min-width:24px; min-height:22px; border:0; border-radius:7px; padding:3px 6px; font:inherit; font-size:11px; font-weight:500; color:var(--text); background:var(--soft); cursor:pointer; }
button.stop { color:#fff; background:var(--danger); }
.bar { grid-column:1 / -1; height:2px; border-radius:2px; background:var(--soft); overflow:hidden; }
.bar span { display:block; height:100%; background:var(--accent); }
.overrun .time, .overrun .status { color:var(--danger); }
.overrun .bar span { background:var(--danger); }
.running:not(.overrun) .status { color:var(--ok); }
.ringing { background:var(--danger-soft); animation:ring 1.2s ease-in-out infinite; }
@keyframes ring { 50% { background:transparent; } }
.empty { margin:auto; color:var(--muted); font-size:11px; }
[hidden] { display:none !important; }
`;

export function pipSupported() {
  return "documentPictureInPicture" in window;
}

function priority(clock, now) {
  if (clock.kind === "timer" && C.alarmActive(clock, now)) return [0, clock.endsAt];
  if (clock.kind === "timer" && clock.running) return [1, clock.endsAt];
  if (clock.running) return [2, clock.order];
  if (C.isActive(clock, now)) return [3, clock.order];
  return [4, clock.order];
}

export async function openPip(controller, sounds, requestedMode) {
  let mode = MODES[requestedMode] ? requestedMode : (MODES[controller.ui.pipMode] ? controller.ui.pipMode : "both");
  const remember = () => { controller.ui.pipMode = mode; controller.saveUi(); };
  remember();

  const existing = window.documentPictureInPicture.window;
  if (existing) {
    existing._setMode?.(mode);
    existing.focus();
    return existing;
  }

  const pip = await window.documentPictureInPicture.requestWindow({ width: 210, height: mode === "both" ? 118 : 70 });
  const doc = pip.document;
  doc.title = "Lern-Timer";
  const style = doc.createElement("style");
  style.textContent = PIP_CSS;
  doc.head.append(style);
  const root = doc.createElement("main");
  root.className = "pip";
  doc.body.append(root);

  // Der Umschalter erscheint nur, wenn die Maus über dem Fenster ist – sonst nimmt er keinen Platz weg.
  const modes = doc.createElement("div");
  modes.className = "modes";
  modes.innerHTML = Object.entries(MODES).map(([value, label]) => `<button type="button" data-mode="${value}">${label}</button>`).join("");
  root.append(modes);

  const list = doc.createElement("div");
  list.className = "list";
  root.append(list);
  const rows = new Map();
  const empty = doc.createElement("p");
  empty.className = "empty";

  function buildRow(clock) {
    const row = doc.createElement("div");
    row.dataset.id = clock.id;
    row.innerHTML = `
      <div class="meta"><span class="name"></span><span class="status"></span></div>
      <div class="time"></div>
      <div class="actions">
        <button type="button" data-action="toggle" title="Start/Pause"></button>
        <button type="button" class="stop" data-action="stop-alarm" title="Alarm stoppen" hidden>Stopp</button>
      </div>
      ${clock.kind === "timer" ? '<div class="bar"><span></span></div>' : ""}`;
    row._refs = {
      name: row.querySelector(".name"),
      status: row.querySelector(".status"),
      time: row.querySelector(".time"),
      toggle: row.querySelector('[data-action="toggle"]'),
      stop: row.querySelector('[data-action="stop-alarm"]'),
      bar: row.querySelector(".bar span")
    };
    return row;
  }

  function render() {
    const now = controller.now();
    modes.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
    const all = C.visibleClocks(controller.clocks)
      .filter(clock => mode === "both" || clock.kind === mode)
      .map(clock => ({ clock, rank: priority(clock, now) }))
      .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1]);
    const anyActive = all.some(item => item.rank[0] <= 3);
    const shown = (anyActive ? all.filter(item => item.rank[0] <= 3) : all).slice(0, mode === "both" ? 4 : 3).map(item => item.clock);
    const ids = new Set(shown.map(clock => clock.id));

    for (const [id, row] of rows) {
      if (!ids.has(id)) { row.remove(); rows.delete(id); }
    }
    shown.forEach((clock, index) => {
      let row = rows.get(clock.id);
      if (!row) { row = buildRow(clock); rows.set(clock.id, row); }
      if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
      const refs = row._refs;
      const ms = clock.kind === "timer" ? C.timerMs(clock, now) : C.stopwatchMs(clock, now);
      const ringing = clock.kind === "timer" && C.alarmActive(clock, now);
      row.className = ["row", index > 0 && "secondary", clock.running && "running",
        clock.kind === "timer" && (ms < 0 || (clock.running && ms <= 0)) && "overrun", ringing && "ringing"].filter(Boolean).join(" ");
      const time = C.formatCompact(ms, clock.kind);
      if (refs.name.textContent !== clock.label) refs.name.textContent = clock.label;
      const status = C.clockStatus(clock, now);
      if (refs.status.textContent !== status) refs.status.textContent = status;
      if (refs.time.textContent !== time) refs.time.textContent = time;
      const icon = clock.running ? "pause" : "play";
      if (refs.toggle.dataset.icon !== icon) {
        refs.toggle.dataset.icon = icon;
        refs.toggle.innerHTML = ICONS[icon];
      }
      refs.stop.hidden = !ringing;
      if (refs.bar) {
        const fraction = C.isUntilFresh(clock) ? 1 : clock.durationMs > 0 ? Math.min(1, Math.max(0, ms / clock.durationMs)) : 0;
        refs.bar.style.width = ms <= 0 && clock.expiryId ? "100%" : `${(fraction * 100).toFixed(1)}%`;
      }
    });
    empty.textContent = mode === "timer" ? "Kein Timer vorhanden." : mode === "stopwatch" ? "Keine Stoppuhr vorhanden." : "Keine Uhr vorhanden.";
    if (!shown.length && !empty.isConnected) list.append(empty);
    if (shown.length && empty.isConnected) empty.remove();
  }

  pip._setMode = value => {
    if (!MODES[value]) return;
    mode = value;
    remember();
    render();
  };

  root.addEventListener("click", event => {
    const modeButton = event.target.closest("button[data-mode]");
    if (modeButton) { pip._setMode(modeButton.dataset.mode); return; }
    const button = event.target.closest("button[data-action]");
    const id = button?.closest(".row")?.dataset.id;
    if (!id) return;
    sounds.unlock();
    if (button.dataset.action === "toggle") controller.toggle(id);
    if (button.dataset.action === "stop-alarm") controller.stopAlarm(id);
    render();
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
