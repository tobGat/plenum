// Übersetzungshilfe für Kinder, die Deutsch erst lernen: Die Lehrkraft lässt die Texte einer Lektion vorab von einem KI-Chat
// übersetzen; die Übersetzungen liegen in der Lektion (lesson.i18n) und erscheinen am Gerät des Kindes klein unter dem deutschen Text.
// lesson.i18n = { <code>: { name, map: { <deutscher Text>: <Übersetzung> } } } – der deutsche Text ist der Schlüssel: wird er im
// Editor geändert, passt die alte Übersetzung nicht mehr und gilt als fehlend. Die Geräte laden dafür nichts aus dem Internet.
import { TYPES } from './types/index.js';
import { isObj, str } from './util.js';

// Häufige Erstsprachen an österreichischen Schulen (name: deutsch für die Lehrkraft, own: Eigenbezeichnung für das Kind)
export const LANGS = [
  { code: 'en', name: 'Englisch', own: 'English' },
  { code: 'tr', name: 'Türkisch', own: 'Türkçe' },
  { code: 'bks', name: 'Bosnisch/Kroatisch/Serbisch', own: 'Bosanski / Hrvatski / Srpski' },
  { code: 'ar', name: 'Arabisch', own: 'العربية' },
  { code: 'uk', name: 'Ukrainisch', own: 'Українська' },
  { code: 'ro', name: 'Rumänisch', own: 'Română' },
  { code: 'hu', name: 'Ungarisch', own: 'Magyar' },
  { code: 'pl', name: 'Polnisch', own: 'Polski' },
  { code: 'fa', name: 'Persisch (Farsi/Dari)', own: 'فارسی / دری' },
  { code: 'ru', name: 'Russisch', own: 'Русский' },
  { code: 'sq', name: 'Albanisch', own: 'Shqip' },
  { code: 'so', name: 'Somali', own: 'Soomaali' },
];
export const MAX_LANGS = 12;
const okCode = (c) => typeof c === 'string' && /^[a-z][a-z0-9-]{1,15}$/.test(c);
// Kennung einer frei eingegebenen Sprache
export const langCode = (name) => { const known = LANGS.find((l) => l.name.toLowerCase() === str(name).trim().toLowerCase()); return known ? known.code : `x-${str(name).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'sprache'}`; };
export const langInfo = (code, name = '') => LANGS.find((l) => l.code === code) || { code, name: name || code, own: name || code };

// Felder, die deutsch bleiben: Lösungswörter (um sie geht es beim Lernen), Adressen, Quellen, Notizen der Lehrkraft
const SKIP = new Set(['notes', 'source', 'url', 'search', 'start', 'end', 'section', 'pages', 'page', 'compareName', 'compareSource', 'answers', 'extra', 'word', 'dates']);
const SKIP_TYPE = { gap: new Set(['text']) };
const worth = (s) => typeof s === 'string' && /\p{L}{2}/u.test(s);
function collect(obj, fields, skip, out) {
  for (const f of fields || []) {
    if (SKIP.has(f.key) || (skip && skip.has(f.key))) continue;
    const v = obj ? obj[f.key] : undefined;
    if (f.kind === 'text' || f.kind === 'textarea') { if (worth(v)) out.add(v); }
    else if (f.kind === 'strlist') (Array.isArray(v) ? v : []).forEach((x) => { if (worth(x)) out.add(x); });
    else if (f.kind === 'choices' || f.kind === 'pins') (Array.isArray(v) ? v : []).forEach((x) => { if (x && worth(x.text)) out.add(x.text); });
    else if (f.kind === 'objlist') (Array.isArray(v) ? v : []).forEach((o) => collect(o, f.fields, null, out));
  }
}
// Feste Beschriftungen der App, die das Kind zum Mitmachen braucht (Knöpfe, Hinweise) – sie werden mit übersetzt
export const UI_STRINGS = ['Prüfen', 'Senden', 'Abschicken', 'Abgeben', 'Erneut abgeben', 'Ich bin fertig', 'Zurücksetzen', 'Frage stellen', 'Reihenfolge ändern', 'Richtig', 'Falsch', 'Arbeitsauftrag', 'Schaut nach vorne', 'Deine Antworten'];
// Alle Texte einer Lektion, die übersetzt werden – jeder nur einmal, in der Reihenfolge der Folien; am Ende die festen Beschriftungen
export function trStrings(lesson) {
  const out = new Set();
  for (const s of (lesson && lesson.slides) || []) { const def = TYPES[s.type]; if (def) collect(s, def.fields, SKIP_TYPE[s.type], out); }
  UI_STRINGS.forEach((s) => out.add(s));
  return [...out];
}

// Übersetzungen einer Lektion prüfen und begrenzen (beim Laden, Speichern und Importieren)
export function normI18n(v) {
  if (!isObj(v)) return null;
  const out = {};
  for (const [code, e] of Object.entries(v)) {
    if (Object.keys(out).length >= MAX_LANGS || !okCode(code) || !isObj(e) || !isObj(e.map)) continue;
    const map = {};
    let n = 0;
    for (const [k, t] of Object.entries(e.map)) {
      if (n >= 4000) break;
      if (typeof t !== 'string' || !t.trim() || !k || k.length > 3000) continue;
      map[k] = t.trim().slice(0, 4000); n++;
    }
    if (n) out[code] = { name: str(e.name).trim().slice(0, 40) || langInfo(code).name, map };
  }
  return Object.keys(out).length ? out : null;
}

// Stand je Sprache: wie viele der aktuellen Texte sind übersetzt?
export function trStatus(lesson) {
  const all = trStrings(lesson);
  return Object.entries((lesson && lesson.i18n) || {}).map(([code, e]) => ({ code, name: e.name, total: all.length, done: all.filter((s) => e.map[s]).length }));
}
// Sprachen, die die Geräte wählen können (nur solche mit Übersetzungen für die aktuelle Lektion)
export const lessonLangs = (lesson) => trStatus(lesson).filter((x) => x.done > 0).map((x) => ({ code: x.code, name: x.name, own: langInfo(x.code, x.name).own }));

// Auftrag für den KI-Chat: nummerierte Texte hinein, dieselben Nummern mit Übersetzung heraus
export function trPrompt(lesson, langName, strings) {
  const items = Object.fromEntries(strings.map((s, i) => [String(i + 1), s]));
  return `Du übersetzt Texte einer Unterrichtsstunde aus dem Deutschen ins ${langName}.
Thema: „${lesson.title}“${lesson.subject ? ` · Fach: ${lesson.subject}` : ''}${lesson.grade ? ` · ${lesson.grade}` : ''}.
Die Übersetzung hilft Kindern, die Deutsch erst lernen: Sie steht klein unter dem deutschen Text. Schreibe deshalb einfach, klar und altersgerecht.

Regeln:
- Übersetze sinngemäß und vollständig – jeden Eintrag, keinen weglassen, nichts hinzufügen.
- Behalte die Formatierung genau bei: **fett**, Zeilenumbrüche, Aufzählungszeichen und Nummerierungen am Zeilenanfang, Zahlen, Einheiten, Links.
- Eigennamen bleiben, wie sie sind. Fachbegriffe, die die Kinder auf Deutsch lernen sollen, übersetzt du – der deutsche Begriff steht ohnehin darüber.
- Antworte nur mit einem JSON-Codeblock: ein Objekt mit denselben Nummern als Schlüssel und der Übersetzung als Wert. Kein Text davor oder danach.

Texte:
\`\`\`json
${JSON.stringify(items, null, 1)}
\`\`\``;
}

// Antwort des KI-Chats lesen: { map: { deutsch: Übersetzung }, missing: Anzahl fehlender Nummern } oder { error }
export function parseTrAnswer(text, strings) {
  const t = str(text), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return { error: 'In der Antwort ist kein JSON-Block zu finden.' };
  let obj;
  try { obj = JSON.parse(t.slice(a, b + 1)); } catch { return { error: 'Der JSON-Block der Antwort ist unvollständig oder fehlerhaft. Bitte den KI-Chat um die komplette Antwort.' }; }
  if (isObj(obj) && Object.keys(obj).length === 1 && isObj(Object.values(obj)[0])) obj = Object.values(obj)[0]; // { "uebersetzungen": { … } }
  if (!isObj(obj)) return { error: 'Die Antwort hat nicht die erwartete Form (Nummern mit Übersetzungen).' };
  const map = {};
  strings.forEach((s, i) => { const v = obj[String(i + 1)]; if (typeof v === 'string' && v.trim() && v.trim() !== s) map[s] = v.trim().slice(0, 4000); });
  const done = Object.keys(map).length;
  if (!done) return { error: 'Die Antwort enthält keine Übersetzungen zu den Nummern des Auftrags.' };
  return { map, missing: strings.length - done };
}

// Für eine Folie am Gerät: nur Übersetzungen von Texten, die das Gerät ohnehin bekommt (nichts wird vorab verraten)
export function trFor(map, data) {
  const out = {};
  const walk = (v) => {
    if (typeof v === 'string') { if (map[v]) out[v] = map[v]; }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(data);
  return out;
}
