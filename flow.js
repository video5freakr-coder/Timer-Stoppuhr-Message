// Trägt gestoppte Study- und Break-Stoppuhren automatisch ein.
//  Study: Minuten (0–44 s ab, ab 45 s auf) zur Spalte „Zeit“ im Study Tracker. Erst wenn Notion den
//         Eintrag bestätigt, wird die Zeit von der Stoppuhr abgezogen – bei einem Fehler geht nichts verloren.
//  Break: Minuten (0–29 s ab, ab 30 s auf). Die Break-Stoppuhr wird sofort auf 0 gesetzt, der Eintrag
//         wartet in einer Warteschlange auf diesem Gerät, bis der Worker ihn angenommen hat.
//  Beide Abschnitte kommen zusätzlich mit Uhrzeit in den Break Tracker (Typ Study bzw. Pause).

import * as C from "./core.js?v=11.3.1";
import { storageKey } from "./app.js?v=11.3.1";

const RETRY_MS = 60000;
const MAX_QUEUE = 500;

const pad = value => String(value).padStart(2, "0");
const clockTime = ms => { const date = new Date(ms); return `${pad(date.getHours())}:${pad(date.getMinutes())}`; };

export function createFlow(controller, notion, { toast = () => {} } = {}) {
  const key = storageKey(`breakLog.${controller.room}`);
  let queue = [];
  try { queue = JSON.parse(localStorage.getItem(key) || "[]"); } catch (_) { queue = []; }
  if (!Array.isArray(queue)) queue = [];
  let flushing = false;
  let lastError = "";

  const saveQueue = () => {
    try { localStorage.setItem(key, JSON.stringify(queue.slice(-MAX_QUEUE))); } catch (_) {}
  };

  function enqueue(type, startMs, endMs, minutes) {
    const date = C.studyDate(type === "Pause" ? startMs : endMs);
    queue.push({
      id: C.uid(),
      type,
      title: `${type} ${clockTime(startMs)}–${clockTime(endMs)}`,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      minutes,
      date
    });
    saveQueue();
    flush();
  }

  async function flush() {
    if (flushing || !queue.length || !notion?.enabled?.() || !notion.log) return;
    flushing = true;
    try {
      while (queue.length) {
        await notion.log(queue[0]);
        queue.shift();
        saveQueue();
      }
      lastError = "";
    } catch (error) {
      lastError = String(error?.message || error);
    } finally {
      flushing = false;
    }
  }

  async function onStudy(event) {
    const minutes = C.roundMinutes(event.ms);
    if (minutes < 1 || !notion?.enabled?.()) return; // bleibt auf der Stoppuhr und zählt beim nächsten Mal mit
    try {
      const result = await notion.add(minutes, C.studyDate(event.endAt));
      controller.consume(event.id, event.ms);
      enqueue("Study", event.endAt - event.ms, event.endAt, minutes);
      toast(`Study +${C.formatHM(minutes)} eingetragen · heute ${C.formatHM(result.after)}`);
    } catch (error) {
      toast(`Study nicht eingetragen: ${error.message || error}. Die Zeit bleibt auf der Stoppuhr.`);
    }
  }

  function onBreak(event) {
    const minutes = C.roundBreakMinutes(event.ms);
    controller.consume(event.id, event.ms);
    if (minutes < 1) return;
    enqueue("Pause", event.endAt - event.ms, event.endAt, minutes);
    toast(`Pause ${C.formatHM(minutes)} gespeichert`);
  }

  controller.onStop(event => {
    if (event.role === "study") onStudy(event);
    else if (event.role === "break") onBreak(event);
  });

  setInterval(flush, RETRY_MS);
  setTimeout(flush, 3000);

  return {
    enqueue,
    flush,
    get pending() { return queue.length; },
    get lastError() { return lastError; }
  };
}
