// Gemeinsame Steuerung für Notion-Widget und Windows-App.
// Jede Änderung wird sofort lokal gespeichert (übersteht Neuladen und Abstürze)
// und anschliessend an Firebase geschickt. Beim Verbinden gewinnt pro Uhr die neuere Änderung.

import * as C from "./core.js?v=11.3.1";

const KEY_PREFIX = "lernTimer.v10";
const LEGACY = {
  widgetState: "studyTimerWidgetStateV9",
  companionState: "studyTimerCompanionStateV9",
  v8Settings: "studyTimerWidgetSettingsV7",
  notified: "studyTimerNotifiedTokensV9"
};

const DEVICE_DEFAULTS = {
  notion: { ambientHere: true, alarmHere: "auto", notify: false },
  desktop: { ambientHere: false, alarmHere: "on", notify: true }
};

function readJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_) {
    return false;
  }
}

export function storageKey(name) {
  return `${KEY_PREFIX}.${name}`;
}

export function createController({ role, room, databaseURL, startSync }) {
  const clocksKey = storageKey(`clocks.${room}`);
  const migratedKey = storageKey(`migrated.${room}`);
  const offsetKey = storageKey("serverOffset");
  const deviceKey = storageKey(`device.${role}`);
  const uiKey = storageKey(`ui.${role}`);
  const notifiedKey = storageKey(`notified.${role}`);
  const sessionId = C.uid();

  const listeners = new Set();
  const stopListeners = new Set();
  const pendingWrites = new Map();
  let clocks = {};
  let offset = Number(localStorage.getItem(offsetKey)) || 0;
  let sync = null;
  let firstSnapshot = true;
  let migratedNow = false;
  let presence = {};
  let lastSeen = {};
  let status = databaseURL ? "connecting" : "local";
  let statusDetail = "";

  const device = { ...DEVICE_DEFAULTS[role], ...readJson(deviceKey, {}) };
  const ui = { open: {}, panels: {}, ...readJson(uiKey, {}) };
  const notified = new Set(readJson(notifiedKey, []));

  const now = () => Date.now() + offset;

  /* ---------- Laden ---------- */

  function load() {
    const stored = readJson(clocksKey);
    if (stored && typeof stored === "object" && stored.schema === C.SCHEMA) {
      for (const raw of Object.values(stored.clocks || {})) {
        const clock = C.normalizeClock(raw);
        if (clock) {
          if (raw.provisional) clock.provisional = true;
          clocks[clock.id] = clock;
        }
      }
      if (Object.keys(clocks).length) return "local";
    }

    if (localStorage.getItem(migratedKey) !== "1") {
      const legacyKey = role === "desktop" ? LEGACY.companionState : LEGACY.widgetState;
      const migrated = C.migrateV9(readJson(legacyKey), Date.now());
      if (migrated) {
        migrated.clocks.forEach(clock => { clocks[clock.id] = clock; });
        migrated.alreadyAlarmed.forEach(id => notified.add(id));
        readJson(LEGACY.notified, []).forEach(id => notified.add(String(id)));
        localStorage.setItem(migratedKey, "1");
        migratedNow = true;
        saveNotified();
        save();
        return "migrated";
      }
    }

    const defaults = C.applyV8Settings(C.defaultClocks(), readJson(LEGACY.v8Settings));
    defaults.forEach(clock => {
      clock.provisional = true;
      clocks[clock.id] = clock;
    });
    save();
    return "defaults";
  }

  function save() {
    const ok = writeJson(clocksKey, { schema: C.SCHEMA, savedAt: Date.now(), clocks });
    if (!ok) statusDetail = "Lokaler Speicher voll oder gesperrt";
    return ok;
  }

  function saveNotified() {
    writeJson(notifiedKey, [...notified].slice(-300));
  }

  /* ---------- Ereignisse ---------- */

  function emit(reason) {
    listeners.forEach(listener => {
      try {
        listener(reason);
      } catch (error) {
        console.error(error);
      }
    });
  }

  function push(clock, delay = 0) {
    if (!sync) return;
    clearTimeout(pendingWrites.get(clock.id));
    if (delay > 0) {
      pendingWrites.set(clock.id, setTimeout(() => {
        pendingWrites.delete(clock.id);
        if (clocks[clock.id]) sync.write(clocks[clock.id]);
      }, delay));
    } else {
      pendingWrites.delete(clock.id);
      sync.write(clock);
    }
  }

  /* ---------- Study/Break-Automatik ---------- */
  // Stoppt die Study-Stoppuhr, startet die Break-Stoppuhr (und ein unbenutzter Break-Timer).
  // Startet die Study-Stoppuhr, stoppt die Break-Stoppuhr (und der Break-Timer wird zurückgesetzt).
  // Wer die Änderung macht (Notion oder Windows-App), meldet das Stoppen an stopListeners –
  // dort wird die Zeit eingetragen. Zurücksetzen und Löschen zählen nicht als Stoppen.

  function flowState(t) {
    const state = {};
    for (const name of ["study", "break"]) {
      const found = C.findRole(clocks, name);
      if (found) state[name] = { id: found.watch.id, running: found.watch.running };
    }
    return state;
  }

  function applyFlow(before, t, apply) {
    const events = [];
    const study = C.findRole(clocks, "study");
    const breakRole = C.findRole(clocks, "break");
    let studyStarted = false;

    if (study && before.study && before.study.id === study.watch.id) {
      const watch = clocks[study.watch.id];
      const ms = C.stopwatchMs(watch, t);
      if (before.study.running && !watch.running && ms > 0) {
        events.push({ role: "study", id: watch.id, ms, endAt: t });
        if (breakRole && !clocks[breakRole.watch.id].running) {
          apply(breakRole.watch.id, (clock, time) => { clock.groupPaused = false; return C.start(clock, time); });
          for (const timer of breakRole.timers) {
            const current = clocks[timer.id];
            if (!current.running && !C.isActive(current, t)) apply(timer.id, (clock, time) => { clock.groupPaused = false; return C.start(clock, time); });
          }
        }
      } else if (!before.study.running && watch.running) {
        studyStarted = true;
        if (breakRole) {
          if (clocks[breakRole.watch.id].running) apply(breakRole.watch.id, (clock, time) => C.pause(clock, time));
          for (const timer of breakRole.timers) {
            if (C.isActive(clocks[timer.id], t)) apply(timer.id, (clock, time) => C.reset(clock, time));
          }
        }
      }
    }

    const breakNow = C.findRole(clocks, "break");
    if (breakNow && before.break && before.break.id === breakNow.watch.id) {
      const watch = clocks[breakNow.watch.id];
      const ms = C.stopwatchMs(watch, t);
      if (before.break.running && !watch.running && ms > 0) events.push({ role: "break", id: watch.id, ms, endAt: t, endedByStudy: studyStarted });
    }
    return events;
  }

  // Wendet Änderungen auf Kopien an, stempelt sie und verteilt sie.
  function commit(ids, mutate, { delay = 0, flow = true } = {}) {
    const t = now();
    const before = flow ? flowState(t) : null;
    const changed = new Map();
    const apply = (id, fn) => {
      const current = clocks[id];
      if (!current) return false;
      const draft = JSON.parse(JSON.stringify(current));
      if (fn(draft, t) === false) return false;
      C.touch(draft, t, role);
      clocks[id] = draft;
      changed.set(id, draft);
      return true;
    };
    for (const id of ids) apply(id, mutate);
    if (!changed.size) return false;
    const events = before ? applyFlow(before, t, apply) : [];
    save();
    for (const clock of changed.values()) push(clock, changed.size === 1 ? delay : 0);
    emit("local");
    for (const event of events) {
      stopListeners.forEach(listener => {
        try {
          listener(event);
        } catch (error) {
          console.error(error);
        }
      });
    }
    return true;
  }

  const change = (id, mutate, options) => commit([id], mutate, options);
  const changeMany = (ids, mutate, options) => commit(ids, mutate, options);

  /* ---------- Firebase ---------- */

  function handleRemote(remoteRaw) {
    const remote = {};
    for (const [key, raw] of Object.entries(remoteRaw || {})) {
      const clock = C.normalizeClock({ ...raw, id: raw?.id || key });
      if (clock && clock.id === key) remote[key] = clock;
    }

    if (firstSnapshot) {
      firstSnapshot = false;
      const remoteHasClocks = Object.keys(remote).length > 0;
      for (const clock of Object.values(clocks)) {
        if (!clock.provisional) continue;
        if (remoteHasClocks) {
          delete clocks[clock.id];
        } else {
          C.touch(clock, now(), role);
        }
      }
      pruneTombstones(remote);
    }

    const { merged, push: toPush, changed } = C.mergeClocks(clocks, remote);
    clocks = merged;

    // Hat die andere Seite schon Standard-Uhren angelegt, während hier alte v9-Uhren übernommen
    // wurden, werden die unbenutzten Standard-Uhren entfernt (keine doppelten „Stoppuhr 1“).
    if (migratedNow) {
      migratedNow = false;
      for (const id of ["default-stopwatch", "default-timer"]) {
        const clock = clocks[id];
        if (clock && !clock.deleted && !C.isActive(clock, now()) && C.visibleClocks(clocks, clock.kind).length > 1) {
          clock.deleted = true;
          C.touch(clock, now(), role);
          if (!toPush.includes(id)) toPush.push(id);
        }
      }
    }
    if (changed || toPush.length) save();
    toPush.forEach(id => {
      if (!pendingWrites.has(id)) push(clocks[id]);
    });
    if (changed || toPush.length) emit("remote");
  }

  function pruneTombstones(remote) {
    const t = now();
    for (const id of C.expiredTombstones({ ...remote, ...clocks }, t)) {
      delete clocks[id];
      delete remote[id];
      sync?.remove(id);
    }
  }

  async function connect() {
    if (!databaseURL || !startSync) return;
    status = "connecting";
    emit("status");
    try {
      sync = await startSync({
        databaseURL,
        room,
        role,
        sessionId,
        onClocks: handleRemote,
        onOffset(value) {
          if (!Number.isFinite(value)) return;
          offset = value;
          localStorage.setItem(offsetKey, String(Math.round(value)));
        },
        onPresence(value) {
          presence = value || {};
          emit("presence");
        },
        onLastSeen(value) {
          lastSeen = value || {};
          emit("presence");
        },
        onStatus(value, detail) {
          status = value;
          statusDetail = detail ? String(detail.message || detail) : "";
          emit("status");
        }
      });
    } catch (error) {
      status = "unavailable";
      statusDetail = String(error?.message || error);
      emit("status");
      // Firebase-Bibliothek nicht ladbar (offline?) – später erneut versuchen.
      setTimeout(connect, 30000);
    }
  }

  /* ---------- Öffentliche Aktionen ---------- */

  const api = {
    role,
    room,
    sessionId,
    now,
    device,
    ui,
    notified,
    get clocks() { return clocks; },
    get status() { return status; },
    get statusDetail() { return statusDetail; },
    get presence() { return presence; },
    get lastSeen() { return lastSeen; },
    get syncEnabled() { return Boolean(databaseURL); },

    isOnline(otherRole) {
      const entries = presence?.[otherRole];
      return Boolean(entries && typeof entries === "object" && Object.keys(entries).length);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // Wird aufgerufen, wenn hier die Study- oder Break-Stoppuhr gestoppt wurde: { role, id, ms, endAt }.
    onStop(listener) {
      stopListeners.add(listener);
      return () => stopListeners.delete(listener);
    },

    // Zieht eingetragene Zeit von einer Stoppuhr ab (läuft sie inzwischen wieder, läuft sie weiter).
    consume(id, ms) {
      return change(id, clock => {
        if (clock.kind !== "stopwatch") return false;
        clock.elapsedMs = Math.max(0, clock.elapsedMs - Math.max(0, ms));
      }, { flow: false });
    },

    toggle(id) { return change(id, (clock, t) => C.toggle(clock, t)); },
    reset(id) { return change(id, (clock, t) => C.reset(clock, t)); },
    adjust(id, minutes) { return change(id, (clock, t) => C.adjust(clock, Number(minutes) * C.MINUTE, t)); },
    roundSeconds(id, direction) { return change(id, (clock, t) => C.adjust(clock, C.roundSecondsDelta(clock, direction, t), t)); },
    setRemaining(id, ms) { return change(id, (clock, t) => C.setRemaining(clock, ms, t)); },
    // Pausiert die Gruppe dieser Uhr (wie „Gruppe pausieren“) – für den Knopf in der Benachrichtigung.
    pauseGroupOf(id) {
      const group = C.groupsOf(clocks).find(item => item.clocks.some(clock => clock.id === id));
      const ids = group ? group.clocks.map(clock => clock.id) : [id];
      if (C.masterMode(clocks, ids) !== "pause") return false;
      return api.master(ids);
    },
    setDuration(id, ms) { return change(id, clock => C.setDuration(clock, ms)); },
    stopAlarm(id) { return change(id, clock => C.stopAlarm(clock)); },
    setMode(id, mode) { return change(id, (clock, t) => C.setMode(clock, mode, t)); },
    setUntilHour(id, n) { return change(id, (clock, t) => C.setUntil(clock, C.clockTimeHour(n, t), t)); },
    setUntil(id, time) { return change(id, (clock, t) => C.setUntil(clock, time, t)); },

    rename(id, label) {
      const clean = String(label || "").replace(/\s+/g, " ").trim().slice(0, 40);
      return change(id, clock => {
        if (!clean || clean === clock.label) return false;
        clock.label = clean;
      });
    },

    setSound(id, patch, options) {
      return change(id, clock => {
        if (clock.kind !== "stopwatch") return false;
        clock.sound = { ...clock.sound, ...patch };
        clock.sound.volume = C.clamp(clock.sound.volume, 0, 0.38);
      }, options);
    },

    setAlarm(id, patch, options) {
      return change(id, clock => {
        if (clock.kind !== "timer") return false;
        clock.alarm = { ...clock.alarm, ...patch };
        clock.alarm.volume = C.clamp(clock.alarm.volume, 0, 0.4);
      }, options);
    },

    // Neue Gruppe: je eine Stoppuhr und ein Timer, die zusammengehören.
    addGroup() {
      const t = now();
      const group = C.uid();
      const groupNumber = C.groupsOf(clocks).length + 1;
      const free = (kind, prefix) => {
        const used = new Set(C.visibleClocks(clocks, kind).map(clock => clock.label));
        return used.has(`${prefix} ${groupNumber}`) ? C.nextLabel(clocks, kind) : `${prefix} ${groupNumber}`;
      };
      const stopwatch = C.createStopwatch({ label: free("stopwatch", "Stoppuhr"), order: t, now: t, soundEnabled: false, group });
      const timer = C.createTimer({ label: free("timer", "Timer"), order: t + 1, now: t, group });
      for (const clock of [stopwatch, timer]) {
        C.touch(clock, t, role);
        clocks[clock.id] = clock;
        ui.open[clock.id] = true;
      }
      api.saveUi();
      save();
      push(stopwatch);
      push(timer);
      emit("local");
      return group;
    },

    canDeleteGroup() {
      return C.groupsOf(clocks).length > 1;
    },

    removeMany(ids) {
      return changeMany(ids, clock => {
        if (clock.deleted) return false;
        clock.deleted = true;
      });
    },

    add(kind) {
      const t = now();
      const clock = kind === "timer"
        ? C.createTimer({ label: C.nextLabel(clocks, "timer"), order: t, now: t })
        : C.createStopwatch({ label: C.nextLabel(clocks, "stopwatch"), order: t, now: t, soundEnabled: false });
      C.touch(clock, t, role);
      clocks[clock.id] = clock;
      ui.open[clock.id] = true;
      api.saveUi();
      save();
      push(clock);
      emit("local");
      return clock.id;
    },

    canDelete(id) {
      const clock = clocks[id];
      return Boolean(clock) && C.visibleClocks(clocks, clock.kind).length > 1;
    },

    remove(id) {
      if (!api.canDelete(id)) return false;
      return change(id, clock => { clock.deleted = true; });
    },

    // Für "Rückgängig": stellt gespeicherte Kopien wieder her (laufende Uhren laufen nahtlos weiter).
    snapshot(ids) {
      return ids.map(id => clocks[id]).filter(Boolean).map(clock => JSON.parse(JSON.stringify(clock)));
    },

    restore(snapshot) {
      const byId = Object.fromEntries(snapshot.map(clock => [clock.id, clock]));
      return changeMany(Object.keys(byId), draft => {
        const saved = byId[draft.id];
        Object.keys(draft).forEach(key => delete draft[key]);
        Object.assign(draft, JSON.parse(JSON.stringify(saved)));
      }, { flow: false });
    },

    // Ohne ids: alle Uhren („Alle starten“). Mit ids: nur diese Gruppe.
    // „Alle …“ löst die Study/Break-Automatik nicht aus (die Study-Zeit bleibt dann auf der Stoppuhr).
    master(ids = null) {
      const wanted = ids ? new Set(ids) : null;
      const options = { flow: Boolean(ids) };
      const mode = C.masterMode(clocks, ids);
      const visible = C.visibleClocks(clocks).filter(clock => !wanted || wanted.has(clock.id));
      if (mode === "resume") {
        return changeMany(visible.filter(clock => clock.groupPaused).map(clock => clock.id), (clock, t) => {
          clock.groupPaused = false;
          C.start(clock, t);
        }, options);
      }
      if (mode === "pause") {
        return changeMany(visible.filter(clock => clock.running).map(clock => clock.id), (clock, t) => {
          C.pause(clock, t);
          clock.groupPaused = true;
        }, options);
      }
      return changeMany(visible.map(clock => clock.id), (clock, t) => {
        clock.groupPaused = false;
        if (clock.running) return false;
        return C.start(clock, t);
      }, options);
    },

    resetAll() {
      return changeMany(C.visibleClocks(clocks).map(clock => clock.id), (clock, t) => C.reset(clock, t), { flow: false });
    },

    resetMany(ids) {
      return changeMany(ids, (clock, t) => C.reset(clock, t));
    },

    saveDevice() { writeJson(deviceKey, device); emit("device"); },
    saveUi() { writeJson(uiKey, ui); },
    markNotified(expiryId) { notified.add(expiryId); saveNotified(); },
    flush() { save(); },

    start() {
      const source = load();
      emit("load");
      connect();
      return source;
    }
  };

  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", save);
  window.addEventListener("storage", event => {
    // Zweites Fenster desselben Geräts (z.B. zwei Notion-Tabs): lokalen Stand übernehmen.
    if (event.key !== clocksKey || !event.newValue) return;
    try {
      const stored = JSON.parse(event.newValue);
      const incoming = {};
      for (const raw of Object.values(stored.clocks || {})) {
        const clock = C.normalizeClock(raw);
        if (clock) incoming[clock.id] = clock;
      }
      const { merged, changed } = C.mergeClocks(clocks, incoming);
      clocks = merged;
      if (changed) emit("remote");
    } catch (_) {
    }
  });

  return api;
}

/* ---------- Code (Raum) bestimmen ---------- */

export function resolveRoom(role) {
  const params = new URLSearchParams(location.search);
  const fromUrl = C.cleanCode(params.get("room") || params.get("code"));
  const roomKey = storageKey(`room.${role}`);
  const stored = C.cleanCode(localStorage.getItem(roomKey));
  const legacy = C.cleanCode(localStorage.getItem(role === "desktop" ? "studyTimerCompanionCode" : "studyTimerSyncCode"));

  let room = "";
  let source = "";
  if (C.isValidCode(fromUrl)) { room = fromUrl; source = "url"; }
  else if (C.isValidCode(stored)) { room = stored; source = "stored"; }
  else if (C.isValidCode(legacy)) { room = legacy; source = "legacy"; }
  else if (role === "notion") { room = C.randomCode(); source = "new"; }

  if (room) localStorage.setItem(roomKey, room);
  return { room, source };
}

export function setRoom(role, room) {
  localStorage.setItem(storageKey(`room.${role}`), room);
}
