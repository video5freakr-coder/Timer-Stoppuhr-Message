// Cloudflare Worker „lern-timer-notion“
// Verbindet den Lern-Timer mit deinem Notion-„Study Tracker“ (eine Zeile pro Tag, Spalte „Zeit“ im Format hh:mm).
//
// Einstellungen im Worker (Cloudflare → Worker → Settings → Variables and Secrets):
//   NOTION_TOKEN   (Secret)  Schlüssel deiner Notion-Integration („Internal Integration Secret“)
//   ROOM_CODE      (Secret)  dein Verbindungscode aus dem Lern-Timer – nur wer ihn kennt, darf eintragen
//   DATABASE_ID    (optional) ID der Study-Tracker-Datenbank; Standard ist unten eingetragen
//   BREAK_DATABASE_ID (optional) ID des Break Trackers; Standard ist unten eingetragen
//   WEEK_DATABASE_ID  (optional) ID der Datenbank „Durchschnitt“ (Kalenderwochen); Standard ist unten eingetragen
//   ALLOWED_ORIGIN (optional) Standard: https://video5freakr-coder.github.io
//
// Wege:
//   GET  /today?date=JJJJ-MM-TT       → { date, zeit, minutes, session, weekMinutes }
//   POST /add      { date, minutes }  → zählt die Minuten zu „Zeit“ dazu, gibt { before, after, … } zurück
//   POST /session  { date, session }  → setzt „Session“ (Titel) der Zeile
//   GET  /averages?date=JJJJ-MM-TT    → Ø Lernzeit pro Tag: 3 Mt., 4 Wo., dieser Mt., 7 Tage (alles bis gestern)
//   POST /log { id, type, title, start, end, minutes, date }
//                                     → Eintrag im Break Tracker (Typ „Study“ oder „Pause“, mit Uhrzeit und KW).
//                                       Danach wird „Zählt“ für alle Pausen dieses Lerntags neu gesetzt:
//                                       Eine Pause zählt, wenn sie zwischen der ersten und der letzten Study liegt.

const NOTION_VERSION = "2022-06-28";
const DEFAULT_DATABASE_ID = "0d81d8976ff4831fb2af81295f640873";
const PROP = { date: "Datum", time: "Zeit", session: "Session" };
const DEFAULT_BREAK_DATABASE_ID = "4371d8976ff4819f9c3cefdaa8d8a6f3";
const DEFAULT_WEEK_DATABASE_ID = "6421d8976ff483af984781dca4e5e81f";
const BREAK = { title: "Eintrag", type: "Typ", start: "Start", end: "Ende", minutes: "Minuten", day: "Lerntag", counts: "Zählt", week: "KW", id: "Eintrag-ID" };
const WEEK = { date: "Datum" };
const COUNT_TOLERANCE_MS = 2 * 60000; // Pause beginnt ein paar Sekunden nach dem Study-Ende

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN || "https://video5freakr-coder.github.io";
    const cors = {
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Lern-Timer-Code",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
    });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!env.NOTION_TOKEN || !env.ROOM_CODE) return json({ error: "Worker nicht eingerichtet (NOTION_TOKEN/ROOM_CODE fehlt)" }, 500);
    if (!sameSecret(request.headers.get("X-Lern-Timer-Code") || "", env.ROOM_CODE)) return json({ error: "Falscher Verbindungscode" }, 401);

    const notion = notionClient(env);
    const url = new URL(request.url);

    try {
      if (request.method === "GET" && url.pathname === "/today") {
        const date = validDate(url.searchParams.get("date"));
        const row = await notion.findDay(date);
        const weekMinutes = await notion.sumRange(...weekRange(date));
        return json({ date, ...describe(row), weekMinutes });
      }

      if (request.method === "POST" && url.pathname === "/add") {
        const body = await request.json().catch(() => ({}));
        const date = validDate(body.date);
        const minutes = Math.round(Number(body.minutes));
        if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) return json({ error: "Ungültige Minutenzahl" }, 400);
        let row = await notion.findDay(date);
        if (!row) row = await notion.createDay(date);
        const before = parseHM(readText(row, PROP.time));
        const after = before + minutes;
        await notion.update(row.id, { [PROP.time]: { rich_text: [{ type: "text", text: { content: formatHM(after) } }] } });
        return json({ date, before, after, zeit: formatHM(after), session: readText(row, PROP.session) });
      }

      if (request.method === "POST" && url.pathname === "/session") {
        const body = await request.json().catch(() => ({}));
        const date = validDate(body.date);
        const session = String(body.session ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
        let row = await notion.findDay(date);
        if (!row) row = await notion.createDay(date);
        await notion.update(row.id, { [PROP.session]: { title: session ? [{ type: "text", text: { content: session } }] : [] } });
        return json({ date, session });
      }

      if (request.method === "GET" && url.pathname === "/averages") {
        const today = validDate(url.searchParams.get("date"));
        const t = new Date(`${today}T12:00:00Z`);
        const shift = (date, days) => new Date(date.getTime() + days * 86400000);
        const iso = date => date.toISOString().slice(0, 10);
        const yesterday = shift(t, -1);
        const monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1, 12));
        const start3 = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 3, 1, 12));
        const periods = [
          { key: "3M", label: "3 Mt.", start: start3, end: shift(monthStart, -1) },
          { key: "4W", label: "4 Wo.", start: shift(t, -28), end: yesterday },
          { key: "Mt", label: "Dieser Mt.", start: monthStart, end: yesterday },
          { key: "7T", label: "7 Tage", start: shift(t, -7), end: yesterday }
        ];
        const byDay = await notion.minutesByDay(iso(start3), iso(yesterday));
        return json({
          date: today,
          periods: periods.map(period => {
            const days = Math.round((period.end - period.start) / 86400000) + 1;
            if (days < 1) return { key: period.key, label: period.label, days: 0, minutes: null };
            let sum = 0;
            for (const [day, minutes] of Object.entries(byDay)) {
              if (day >= iso(period.start) && day <= iso(period.end)) sum += minutes;
            }
            return { key: period.key, label: period.label, days, minutes: Math.round(sum / days) };
          })
        });
      }

      if (request.method === "POST" && url.pathname === "/log") {
        const body = await request.json().catch(() => ({}));
        const entry = validEntry(body);
        const result = await notion.logEntry(entry);
        const counted = await notion.recount(entry.date);
        return json({ ...result, counted });
      }

      return json({ error: "Unbekannter Weg" }, 404);
    } catch (error) {
      return json({ error: String(error.message || error) }, error.status || 502);
    }
  }
};

function notionClient(env) {
  const database = String(env.DATABASE_ID || DEFAULT_DATABASE_ID).replace(/-/g, "");
  const breakDatabase = String(env.BREAK_DATABASE_ID || DEFAULT_BREAK_DATABASE_ID).replace(/-/g, "");
  const weekDatabase = String(env.WEEK_DATABASE_ID || DEFAULT_WEEK_DATABASE_ID).replace(/-/g, "");
  async function call(path, method, body) {
    const response = await fetch(`https://api.notion.com/v1/${path}`, {
      method,
      headers: {
        "Authorization": `Bearer ${env.NOTION_TOKEN}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(`Notion: ${data.message || response.status}`);
      error.status = response.status === 404 ? 502 : response.status;
      throw error;
    }
    return data;
  }
  return {
    async findDay(date) {
      const data = await call(`databases/${database}/query`, "POST", {
        filter: { property: PROP.date, date: { equals: date } },
        page_size: 5
      });
      return data.results?.[0] || null;
    },
    createDay(date) {
      return call("pages", "POST", {
        parent: { database_id: database },
        properties: {
          [PROP.date]: { date: { start: date } },
          [PROP.time]: { rich_text: [{ type: "text", text: { content: "00:00" } }] }
        }
      });
    },
    update(pageId, properties) {
      return call(`pages/${pageId}`, "PATCH", { properties });
    },
    // Minuten pro Tag (aus „Zeit“) für einen Zeitraum.
    async minutesByDay(start, end) {
      const result = {};
      let cursor;
      do {
        const data = await call(`databases/${database}/query`, "POST", {
          filter: { and: [
            { property: PROP.date, date: { on_or_after: start } },
            { property: PROP.date, date: { on_or_before: end } }
          ] },
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {})
        });
        for (const row of data.results || []) {
          const day = row.properties?.[PROP.date]?.date?.start?.slice(0, 10);
          if (day) result[day] = (result[day] || 0) + parseHM(readText(row, PROP.time));
        }
        cursor = data.has_more ? data.next_cursor : null;
      } while (cursor);
      return result;
    },
    // Break Tracker: legt einen Eintrag an (gleiche Eintrag-ID nur einmal).
    async logEntry(entry) {
      const existing = await call(`databases/${breakDatabase}/query`, "POST", {
        filter: { property: BREAK.id, rich_text: { equals: entry.id } },
        page_size: 1
      });
      if (existing.results?.length) return { created: false, duplicate: true };
      const week = await call(`databases/${weekDatabase}/query`, "POST", {
        filter: { property: WEEK.date, date: { equals: weekRange(entry.date)[0] } },
        page_size: 1
      }).catch(() => ({ results: [] }));
      const weekPage = week.results?.[0];
      await call("pages", "POST", {
        parent: { database_id: breakDatabase },
        properties: {
          [BREAK.title]: { title: [{ type: "text", text: { content: entry.title } }] },
          [BREAK.type]: { select: { name: entry.type } },
          [BREAK.start]: { date: { start: entry.start } },
          [BREAK.end]: { date: { start: entry.end } },
          [BREAK.minutes]: { number: entry.minutes },
          [BREAK.day]: { date: { start: entry.date } },
          [BREAK.id]: { rich_text: [{ type: "text", text: { content: entry.id } }] },
          ...(weekPage ? { [BREAK.week]: { relation: [{ id: weekPage.id }] } } : {})
        }
      });
      return { created: true, week: Boolean(weekPage) };
    },
    // Setzt „Zählt“ für alle Pausen eines Lerntags: zwischen erster Study-Start und letztem Study-Ende.
    async recount(date) {
      const rows = [];
      let cursor;
      do {
        const data = await call(`databases/${breakDatabase}/query`, "POST", {
          filter: { property: BREAK.day, date: { equals: date } },
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {})
        });
        rows.push(...(data.results || []));
        cursor = data.has_more ? data.next_cursor : null;
      } while (cursor);
      const read = row => ({
        id: row.id,
        type: row.properties?.[BREAK.type]?.select?.name || "",
        start: Date.parse(row.properties?.[BREAK.start]?.date?.start || ""),
        end: Date.parse(row.properties?.[BREAK.end]?.date?.start || ""),
        counts: row.properties?.[BREAK.counts]?.checkbox === true
      });
      const items = rows.map(read);
      const studies = items.filter(item => item.type === "Study" && Number.isFinite(item.start) && Number.isFinite(item.end));
      const first = studies.length ? Math.min(...studies.map(item => item.start)) : NaN;
      const last = studies.length ? Math.max(...studies.map(item => item.end)) : NaN;
      let counted = 0;
      for (const item of items) {
        if (item.type !== "Pause") continue;
        const counts = studies.length > 0 && item.start >= first - COUNT_TOLERANCE_MS && item.end <= last + COUNT_TOLERANCE_MS;
        if (counts) counted += 1;
        if (counts !== item.counts) await call(`pages/${item.id}`, "PATCH", { properties: { [BREAK.counts]: { checkbox: counts } } });
      }
      return counted;
    },
    async sumRange(start, end) {
      let total = 0;
      let cursor;
      do {
        const data = await call(`databases/${database}/query`, "POST", {
          filter: { and: [
            { property: PROP.date, date: { on_or_after: start } },
            { property: PROP.date, date: { on_or_before: end } }
          ] },
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {})
        });
        for (const row of data.results || []) total += parseHM(readText(row, PROP.time));
        cursor = data.has_more ? data.next_cursor : null;
      } while (cursor);
      return total;
    }
  };
}

function describe(row) {
  const zeit = row ? readText(row, PROP.time) : "";
  return { found: Boolean(row), zeit: zeit || "00:00", minutes: parseHM(zeit), session: row ? readText(row, PROP.session) : "" };
}

function readText(row, name) {
  const prop = row?.properties?.[name];
  const parts = prop?.rich_text || prop?.title || [];
  return parts.map(part => part.plain_text || "").join("").trim();
}

// „03:32“, „3:32“ oder „03-32“ → Minuten
function parseHM(text) {
  const match = String(text || "").match(/^(\d{1,3})\s*[:\-.]\s*(\d{1,2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function formatHM(minutes) {
  const total = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function validEntry(body) {
  const type = body?.type === "Study" ? "Study" : body?.type === "Pause" ? "Pause" : "";
  const id = String(body?.id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const start = new Date(String(body?.start ?? ""));
  const end = new Date(String(body?.end ?? ""));
  const minutes = Math.round(Number(body?.minutes));
  const bad = message => { const error = new Error(message); error.status = 400; return error; };
  if (!type) throw bad("Ungültiger Typ");
  if (!id) throw bad("Eintrag-ID fehlt");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) throw bad("Ungültige Zeit");
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) throw bad("Ungültige Minutenzahl");
  const title = String(body?.title ?? type).replace(/\s+/g, " ").trim().slice(0, 120) || type;
  return { id, type, title, start: start.toISOString(), end: end.toISOString(), minutes, date: validDate(body?.date) };
}

function validDate(value) {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const error = new Error("Ungültiges Datum");
    error.status = 400;
    throw error;
  }
  return text;
}

// Montag bis Sonntag der Woche, in der das Datum liegt.
function weekRange(date) {
  const day = new Date(`${date}T12:00:00Z`);
  const offset = (day.getUTCDay() + 6) % 7;
  const monday = new Date(day.getTime() - offset * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return [monday.toISOString().slice(0, 10), sunday.toISOString().slice(0, 10)];
}

function sameSecret(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
