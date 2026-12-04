// Themenserie mit KI planen: Plenum schreibt den Auftrag (Prompt) für einen KI-Chat und baut aus der Antwort eine Serie
// mit Platzhalter-Karten in passender Reihenfolge. Die KI erstellt dabei keine Inhalte – nur Titel, Stichworte und Abfolge.
import { newSeries, normalizeSeries, SCOPE_MAX } from './series.js';
import { newId, isObj, asArr, str } from './util.js';

export const PLAN_MAX = 40; // höchstens so viele Themen aus einer Antwort
const text = (v, max) => str(v).replace(/\s+/g, ' ').trim().slice(0, max);

// Die KI liefert eine einfache Abfolge – die Themen stehen in der Reihenfolge des Unterrichts. Themen zur Wahl (zwei an einer
// Stelle) legt die Lehrkraft danach selbst an.
// lessons: vorhandene Lektionen, die in die Serie eingebunden werden sollen – [{ key: 'L1', title, subject, grade, desc }].
// Die KI ordnet sie an passender Stelle ein und kennzeichnet sie mit „lektion“: "L1".
export const lessonKeys = (list) => (list || []).slice(0, PLAN_MAX).map((l, i) => ({ ...l, key: `L${i + 1}` }));
// bases: Lektionen als GRUNDLAGE der Serie – [{ title, subject, grade, desc, texts: [Text je Folie] }]. Sie werden nicht selbst zu Karten:
// Die KI verteilt ihre Inhalte auf mehrere Themen und erweitert sie zu einer vollständigen Reihe.
export const BASE_MAX = 3;
const baseBlock = (b, i) => [`G${i + 1}: ${text(b.title, 90)}${[b.subject, b.grade].filter(Boolean).length ? ` (${[b.subject, b.grade].filter(Boolean).join(', ')})` : ''}${b.desc ? ` – ${text(b.desc, 200)}` : ''}`,
  ...(Array.isArray(b.texts) ? b.texts : []).slice(0, 40).map((t) => text(t, 220)).filter(Boolean).map((t, k) => `   Folie ${k + 1}: ${t}`)];
export function buildSeriesPrompt({ topic = '', subject = '', grade = '', count = 8, notes = '', lessons = [], bases = [] } = {}) {
  const have = lessonKeys(lessons), base = (bases || []).slice(0, BASE_MAX);
  const n = Math.max(2, have.length, Math.min(PLAN_MAX, parseInt(count, 10) || 8));
  const example = { titel: 'Titel der Themenserie', fach: subject || 'Fach', schulstufe: grade || 'Schulstufe', beschreibung: 'Zwei kurze Sätze für die Übersicht: Worum geht es, und was können die Schüler:innen am Ende?',
    themen: ['Erstes Thema', have.length ? text(have[0].title, 60) : 'Zweites Thema', 'Drittes Thema'].map((titel, i) => ({ nr: i + 1, titel, notiz: 'Schwerpunkt in Stichworten', inhalte: ['Inhalt A', 'Inhalt B', 'Inhalt C'], ...(have.length && i === 1 ? { lektion: have[0].key } : {}) })) };
  return [
    'Du hilfst einer Lehrkraft, eine Themenserie (Unterrichtsreihe) zu planen. Sie wird in der Unterrichts-App „Plenum“ als Abfolge von Themenkarten angelegt.',
    '',
    'AUFGABE:',
    `Thema der Serie: ${text(topic, 200) || (base.length ? `(ergibt sich aus der Grundlage: ${base.map((b) => text(b.title, 90)).join('; ')})` : '(siehe Wünsche)')}`,
    ...(subject ? [`Fach: ${text(subject, 40)}`] : []),
    ...(grade ? [`Schulstufe / Klasse: ${text(grade, 40)}`] : []),
    `Umfang: genau ${n} Themen${have.length ? ` (einschließlich der ${have.length === 1 ? 'vorhandenen Lektion' : `${have.length} vorhandenen Lektionen`})` : ''}. Ein Thema entspricht einer Unterrichtseinheit (eine Stunde oder Doppelstunde).`,
    ...(notes ? [`Wünsche der Lehrkraft: ${text(notes, 600)}`] : []),
    ...(have.length ? ['', 'VORHANDENE LEKTIONEN (gibt es schon – jede kommt genau einmal in der Serie vor, an der fachlich passenden Stelle):',
      ...have.map((l) => `${l.key}: ${text(l.title, 90)}${[l.subject, l.grade].filter(Boolean).length ? ` (${[l.subject, l.grade].filter(Boolean).join(', ')})` : ''}${l.desc ? ` – ${text(l.desc, 160)}` : ''}`)] : []),
    ...(base.length ? ['', `GRUNDLAGE DER SERIE (${base.length === 1 ? 'diese Lektion gibt es schon; sie ist' : 'diese Lektionen gibt es schon; sie sind'} zu umfangreich für eine Einheit und soll${base.length === 1 ? '' : 'en'} auf mehrere Themen aufgeteilt und erweitert werden):`, ...base.flatMap(baseBlock)] : []),
    '',
    'REGELN:',
    ...[
      'Erstelle KEINE Unterrichtsinhalte, Folien, Aufgaben oder Texte – nur die Abfolge der Themen.',
      'Die Themen bauen sinnvoll aufeinander auf: vom Einstieg über Erarbeitung und Übung bis zu Wiederholung oder Abschluss.',
      '„beschreibung“ der Serie ist Pflicht: genau zwei kurze Sätze (zusammen höchstens 220 Zeichen) – sie stehen in der Übersicht auf dem Deckblatt.',
      '„titel“: kurz und konkret, höchstens 50 Zeichen, ohne Nummer davor.',
      '„notiz“: Schwerpunkt oder Lernziel in Stichworten, höchstens 120 Zeichen.',
      '„inhalte“: 3–5 Stichworte, was genau in diesem Thema behandelt wird (zusammen höchstens 250 Zeichen). Die Themen sind überschneidungsfrei: Jeder Inhalt, Begriff und jedes Verfahren steht bei genau EINEM Thema. Was ein früheres Thema behandelt, wird später nur vorausgesetzt oder kurz wiederholt, aber nicht noch einmal eingeführt.',
      'Die Themen stehen in genau der Reihenfolge, in der sie unterrichtet werden – eine einfache Abfolge ohne Verzweigungen und ohne parallele Themen.',
      'Jedes Thema baut auf dem vorigen auf; gib keine Felder für Vorgänger oder Abhängigkeiten an.',
      ...(have.length ? ['Für jede vorhandene Lektion gibt es genau ein Thema mit dem Feld „lektion“ (z. B. "lektion": "L1") und dem Titel dieser Lektion. Plane die übrigen Themen so, dass sie zu den vorhandenen passen und nichts doppelt vorkommt. Neue Themen haben kein Feld „lektion“.'] : []),
      ...(base.length ? ['Verteile die Inhalte der Grundlage vollständig auf die Themen der Serie und ergänze, was für eine runde Unterrichtsreihe fehlt (z. B. Einstieg, Vertiefung, Übung, Wiederholung). Nenne in „inhalte“, welche Inhalte der Grundlage in das Thema gehören. Die Grundlage selbst ist kein Thema und bekommt kein Feld „lektion“.'] : []),
      'Antworte ausschließlich mit einem JSON-Codeblock in genau dieser Form, ohne Text davor oder danach:',
    ].map((r, k) => `${k + 1}. ${r}`),
    '',
    '```json',
    JSON.stringify(example, null, 2),
    '```',
  ].join('\n');
}

// Aus der Antwort (schon als Objekt gelesen) eine Serie bauen. Liefert { series, errors, notes }.
// Die Themen bilden eine Abfolge in der gegebenen Reihenfolge; Angaben zu Vorgängern („nach“) werden nicht beachtet.
// lessons: die im Auftrag genannten vorhandenen Lektionen [{ key, id, title }] – Themen mit „lektion“ (oder gleichem Titel) werden
// Karten dieser Lektionen statt Platzhalter; nicht eingeordnete Lektionen werden am Ende angehängt.
export function seriesFromPlan(data, { subject = '', grade = '', lessons = [] } = {}) {
  const errors = [], notes = [];
  if (Array.isArray(data)) data = { themen: data };
  if (isObj(data) && isObj(data.serie)) data = data.serie;
  if (isObj(data) && isObj(data.themenserie)) data = data.themenserie;
  const raw = isObj(data) ? asArr(data.themen ?? data.topics ?? data.karten ?? data.cards) : [];
  let topics = raw.map((t) => (typeof t === 'string' ? { titel: t } : t)).filter(isObj).map((t) => ({ title: text(t.titel ?? t.title ?? t.thema, 60), note: text(t.notiz ?? t.note ?? t.beschreibung ?? t.schwerpunkt, 160), scope: text(asArr(t.inhalte ?? t.inhalt ?? t.contents ?? t.scope ?? []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean).join('; '), SCOPE_MAX), nr: t.nr ?? t.nummer ?? t.id, after: t.nach ?? t.after ?? t.vorher, ref: text(t.lektion ?? t.lesson ?? t.vorhanden, 20) }))
    .filter((t) => t.title);
  if (!topics.length) { errors.push('In der Antwort wurden keine Themen gefunden (erwartet wird ein JSON-Objekt mit „themen“).'); return { series: null, errors, notes }; }
  if (topics.length > PLAN_MAX) { notes.push(`Mehr als ${PLAN_MAX} Themen – der Rest wurde weggelassen`); topics = topics.slice(0, PLAN_MAX); }
  // Vorhandene Lektionen zuordnen: über das Kürzel, sonst über den gleichen Titel; jede nur einmal
  const low = (v) => str(v).toLowerCase().replace(/\s+/g, ' ').trim(), left = [...lessons];
  const take = (pred) => { const k = left.findIndex(pred); return k >= 0 ? left.splice(k, 1)[0] : null; };
  topics.forEach((t) => { if (t.ref) { const L = take((l) => low(l.key) === low(t.ref)); if (L) { t.lesson = L.id; t.title = text(L.title, 90); } else notes.push(`„${t.title}“: Lektion ${t.ref} nicht gefunden oder doppelt – als Platzhalter angelegt`); } });
  topics.forEach((t) => { if (!t.lesson) { const L = take((l) => low(l.title) === low(t.title)); if (L) t.lesson = L.id; } });
  left.forEach((L) => { notes.push(`„${L.title}“ wurde von der KI nicht eingeordnet – am Ende angehängt`); topics.push({ title: text(L.title, 90), note: '', lesson: L.id }); });

  const S = newSeries(text(data.titel ?? data.title, 90) || 'Neue Themenserie');
  S.subject = text(data.fach ?? data.subject, 40) || text(subject, 40);
  S.grade = text(data.schulstufe ?? data.grade ?? data.klasse, 40) || text(grade, 40);
  S.description = text(data.beschreibung ?? data.description, 400);
  S.cards = topics.map((t, i) => ({ id: newId('k'), col: 0, row: i, title: t.title, ...(t.lesson ? { lesson: t.lesson } : {}), ...(t.note ? { note: t.note } : {}), ...(t.scope ? { scope: t.scope } : {}) }));
  const series = normalizeSeries(S);
  if (series.cards.length < topics.length) notes.push('Einige Themen ließen sich nicht platzieren und wurden weggelassen');
  return { series, errors, notes };
}
