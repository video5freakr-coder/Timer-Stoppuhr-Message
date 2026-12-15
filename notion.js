// Verbindung zum Study Tracker in Notion über deinen Cloudflare Worker (siehe worker/lern-timer-notion.js).
// Der Browser darf nicht direkt mit Notion sprechen: Der geheime Notion-Schlüssel liegt nur im Worker.
// Der Worker lässt nur Anfragen mit deinem Verbindungscode zu.

import { studyDate } from "./core.js?v=11.3.0";

export function createNotionClient({ workerUrl, room }) {
  const base = String(workerUrl || "").trim().replace(/\/$/, "");
  const enabled = () => /^https:\/\//.test(base) && Boolean(room);

  async function request(path, { method = "GET", body } = {}) {
    if (!enabled()) throw new Error("Notion ist noch nicht eingerichtet");
    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers: { "Content-Type": "application/json", "X-Lern-Timer-Code": room },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (_) {
      throw new Error("Worker nicht erreichbar (Internet?)");
    }
    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data?.error || `Fehler ${response.status}`);
    return data;
  }

  return {
    enabled,
    // Zählt die Minuten zur Spalte „Zeit“ des Lerntags dazu (bis 4 Uhr morgens: Vortag).
    add(minutes, date = studyDate(Date.now())) {
      return request("/add", { method: "POST", body: { date, minutes: Math.round(minutes) } });
    },
    today(date = studyDate(Date.now())) {
      return request(`/today?date=${encodeURIComponent(date)}`);
    },
    setSession(session, date = studyDate(Date.now())) {
      return request("/session", { method: "POST", body: { date, session } });
    },
    // Ein Eintrag im Break Tracker (Study- oder Pausen-Abschnitt mit Uhrzeit).
    log(entry) {
      return request("/log", { method: "POST", body: entry });
    }
  };
}
