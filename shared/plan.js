// Jahresplan (.plenumplan): Themenserien in einer Reihe – z. B. die Planung eines Schuljahres in einem Fach.
// Jeder Eintrag verweist auf eine Themenserie (series = ID) und kann einen Zeitraum tragen („Sept.–Okt.“).
// Ohne DOM – wird von Server (Prüfung, Ablage) und Browser (Übersicht) genutzt.
import { newId, isObj, asArr, str } from './util.js';
import { rowsOf } from './series.js';

export const PLAN_FORMAT = 'plenum-jahresplan';
export const PLAN_VERSION = 1;
export const PLAN_MAX = 60; // höchstens so viele Themenserien in einem Jahresplan
export const SPAN_MAX = 40;

const okId = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
const text = (v, max) => str(v).replace(/\s+/g, ' ').trim().slice(0, max);

// Prüfen und reparieren: ungültige Einträge und doppelt genannte Serien fallen weg.
export function normalizePlan(input) {
  let P = input;
  if (isObj(P) && isObj(P.plan)) P = P.plan;
  if (!isObj(P) || (P.format && P.format !== PLAN_FORMAT)) return null;
  if (Number.isInteger(P.version) && P.version > PLAN_VERSION) return null;
  const now = new Date().toISOString();
  const out = { format: PLAN_FORMAT, version: PLAN_VERSION, id: okId(P.id) ? P.id : newId('J'), title: text(P.title, 90) || 'Neuer Jahresplan', subject: text(P.subject, 40), grade: text(P.grade, 40),
    description: text(P.description, 400), createdAt: str(P.createdAt) || now, updatedAt: str(P.updatedAt) || now, items: [] };
  const ids = new Set(), seen = new Set();
  for (const it of asArr(P.items)) {
    if (!isObj(it) || !okId(it.series) || seen.has(it.series) || out.items.length >= PLAN_MAX) continue;
    const item = { id: okId(it.id) && !ids.has(it.id) ? it.id : newId('e'), series: it.series };
    const span = text(it.span, SPAN_MAX);
    if (span) item.span = span;
    ids.add(item.id); seen.add(it.series);
    out.items.push(item);
  }
  return out;
}

export function newPlan(title = 'Neuer Jahresplan') {
  const now = new Date().toISOString();
  return { format: PLAN_FORMAT, version: PLAN_VERSION, id: newId('J'), title, subject: '', grade: '', description: '', createdAt: now, updatedAt: now, items: [] };
}

// Wie geht es nach der letzten Lektion einer Themenserie weiter? Die erste Stelle mit Lektion in der nächsten Serie des Plans
// (leere Serien und führende Platzhalter werden übersprungen). getSeries(id) liefert die Serie, hasLesson(id) prüft die Lektion.
// Ergebnis: null oder { series, next: [{ lesson, title, skipped: [] }] } – zwei Einträge, wenn dort zwei Themen zur Wahl stehen.
export function nextInPlan(plan, seriesId, getSeries, hasLesson = () => true) {
  const at = plan.items.findIndex((x) => x.series === seriesId);
  if (at < 0) return null;
  for (const it of plan.items.slice(at + 1)) {
    const S = getSeries(it.series);
    if (!S) continue;
    const skipped = [];
    for (const row of rowsOf(S.cards)) {
      const ready = row.filter((c) => c.lesson && hasLesson(c.lesson));
      if (ready.length) return { series: S, next: ready.map((c) => ({ lesson: c.lesson, title: c.title, skipped: [...skipped] })) };
      row.forEach((c) => skipped.push(c.title));
    }
  }
  return null;
}
