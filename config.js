// ─────────────────────────────────────────────────────────────
//  Hier die Adresse deiner Firebase Realtime Database eintragen.
//  Du findest sie in der Firebase-Konsole unter
//  "Realtime Database" → Reiter "Daten" ganz oben, z.B.:
//  https://lern-timer-1a2b3-default-rtdb.europe-west1.firebasedatabase.app
//
//  Leer lassen = die App läuft nur lokal (ohne Synchronisierung).
// ─────────────────────────────────────────────────────────────

export const FIREBASE_DATABASE_URL = "https://lern-timer-default-rtdb.europe-west1.firebasedatabase.app";

// ─────────────────────────────────────────────────────────────
//  Notion-Anbindung (Knopf „In Datenbank“ und Study Tracker in der Windows-App).
//  Adresse deines Cloudflare Workers „lern-timer-notion“, z.B.:
//  https://lern-timer-notion.video5freakr.workers.dev
//
//  Leer lassen = kein Eintragen in Notion.
// ─────────────────────────────────────────────────────────────

export const NOTION_WORKER_URL = "https://lern-timer-notion.video5freakr.workers.dev";

// Seite, die „Notion öffnen“ in der Benachrichtigung aufruft (deine Study-Seite).
export const NOTION_PAGE_URL = "https://www.notion.so/e4d1d8976ff483a3a5b6812f54aa235e";
