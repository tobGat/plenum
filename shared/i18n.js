// Übersetzungshilfe für Kinder, die Deutsch erst lernen: Die Lehrkraft lässt die Texte einer Lektion vorab von einem KI-Chat
// übersetzen; die Übersetzungen liegen in der Lektion (lesson.i18n) und erscheinen am Gerät des Kindes klein unter dem deutschen Text.
// lesson.i18n = { <code>: { name, map: { <deutscher Text>: <Übersetzung> } } } – der deutsche Text ist der Schlüssel: wird er im
// Editor geändert, passt die alte Übersetzung nicht mehr und gilt als fehlend. Die Geräte laden dafür nichts aus dem Internet.
import { TYPES } from './types/index.js';
import { isObj, str, hash } from './util.js';

// Häufige Erstsprachen an österreichischen Schulen (name: deutsch für die Lehrkraft, own: Eigenbezeichnung für das Kind)
// Einfache Sprache: kein Übersetzen, sondern derselbe Inhalt in kurzen, klaren deutschen Sätzen – ersetzt am Gerät den Text
export const SIMPLE = 'de-simple';
export const LANGS = [
  { code: SIMPLE, name: 'Einfache Sprache', own: 'Einfache Sprache' },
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
export const langCode = (name) => { const known = LANGS.find((l) => l.name.toLowerCase() === str(name).trim().toLowerCase()); if (known) return known.code;
  // lange Namen und Namen in anderer Schrift bekommen einen kurzen Hash dazu, damit zwei Sprachen nie dieselbe Kennung teilen
  const n = str(name).trim().toLowerCase(), base = n.normalize('NFD').replace(/[^a-z0-9]+/g, '');
  const plain = [...n.normalize('NFD')].every((ch) => ch.codePointAt(0) < 0x370); // lateinische Schrift (mit Akzenten)
  return plain && base.length >= 2 && base.length <= 12 ? `x-${base}` : `x-${base.slice(0, 7)}${hash(n).slice(0, 5)}`; };
export const langInfo = (code, name = '') => LANGS.find((l) => l.code === code) || { code, name: name || code, own: name || code };

// Felder, die deutsch bleiben: Lösungswörter (um sie geht es beim Lernen), Adressen, Quellen, Notizen der Lehrkraft
const SKIP = new Set(['notes', 'source', 'url', 'search', 'start', 'end', 'section', 'pages', 'page', 'compareName', 'compareSource', 'answers', 'extra', 'word', 'dates']);
// „discussion“ (Impuls zur Besprechung) und die Bezeichnungen des Frage-Experiments sehen bei diesen Typen nur Lehrkraft und Beamer
const TALK = new Set(['discussion']);
const SKIP_TYPE = { gap: new Set(['text']), poll: new Set(['discussion', 'splitLabelA', 'splitLabelB']), rank: TALK, scale: TALK, wordcloud: TALK, open: TALK, ask: TALK };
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
export function trStrings(lesson, code = '') {
  const out = new Set();
  for (const s of (lesson && lesson.slides) || []) { const def = TYPES[s.type]; if (def) collect(s, def.fields, SKIP_TYPE[s.type], out); }
  if (code !== SIMPLE) UI_STRINGS.forEach((s) => out.add(s)); // Knöpfe sind schon einfach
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
  return Object.entries((lesson && lesson.i18n) || {}).map(([code, e]) => { const all = trStrings(lesson, code); return { code, name: e.name, total: all.length, done: all.filter((s) => Object.hasOwn(e.map, s) && e.map[s]).length }; });
}
// Sprachen, die die Geräte wählen können (nur solche mit Übersetzungen für die aktuelle Lektion)
export const lessonLangs = (lesson) => trStatus(lesson).filter((x) => x.done > 0).map((x) => ({ code: x.code, name: x.name, own: langInfo(x.code, x.name).own })).sort((a, b) => (b.code === SIMPLE) - (a.code === SIMPLE)); // Einfache Sprache zuerst

// Auftrag für den KI-Chat: nummerierte Texte hinein, dieselben Nummern mit Übersetzung heraus
export function trPrompt(lesson, langName, strings, code = '') {
  const items = Object.fromEntries(strings.map((s, i) => [String(i + 1), s]));
  const about = `Thema: „${lesson.title}“${lesson.subject ? ` · Fach: ${lesson.subject}` : ''}${lesson.grade ? ` · ${lesson.grade}` : ''}.`;
  const tail = `- Antworte nur mit einem JSON-Codeblock: ein Objekt mit denselben Nummern als Schlüssel und dem neuen Text als Wert. Kein Text davor oder danach.

Texte:
\`\`\`json
${JSON.stringify(items, null, 1)}
\`\`\``;
  if (code === SIMPLE) return `Du schreibst Texte einer Unterrichtsstunde in Einfache Sprache um – auf Deutsch.
${about}
Die Texte sind für Kinder, die Deutsch erst lernen oder denen das Lesen schwerfällt. Am Gerät dieser Kinder ersetzt dein Text den ursprünglichen.

Regeln:
- Kurze Sätze mit höchstens etwa zehn Wörtern, ein Gedanke pro Satz. Keine Schachtelsätze, kein Passiv, kein Konjunktiv.
- Bekannte Alltagswörter. Fachbegriffe der Stunde bleiben stehen; einen schwierigen Begriff erklärst du beim ersten Vorkommen in wenigen Wörtern.
- Inhalt, Aufgabe und Schwierigkeit bleiben gleich: nichts weglassen, nichts hinzufügen, keine Lösung verraten. Die Anrede (du/ihr) bleibt.
- Antwortmöglichkeiten und Texte, die schon einfach sind, gibst du unverändert zurück.
- Behalte die Formatierung genau bei: **fett**, gleich viele Zeilen wie im Original, Aufzählungszeichen und Nummerierungen am Zeilenanfang, Zahlen, Einheiten, Links.
- Jeden Eintrag zurückgeben, keinen auslassen.
${tail}`;
  return `Du übersetzt Texte einer Unterrichtsstunde aus dem Deutschen ins ${langName}.
${about}
Die Übersetzung hilft Kindern, die Deutsch erst lernen: Sie steht klein unter dem deutschen Text. Schreibe deshalb einfach, klar und altersgerecht.

Regeln:
- Übersetze sinngemäß und vollständig – jeden Eintrag, keinen weglassen, nichts hinzufügen.
- Behalte die Formatierung genau bei: **fett**, Zeilenumbrüche, Aufzählungszeichen und Nummerierungen am Zeilenanfang, Zahlen, Einheiten, Links.
- Eigennamen bleiben, wie sie sind. Fachbegriffe, die die Kinder auf Deutsch lernen sollen, übersetzt du – der deutsche Begriff steht ohnehin darüber.
${tail}`;
}

// same: unveränderte Texte gelten als erledigt (Einfache Sprache – was schon einfach ist, bleibt)
// Antwort des KI-Chats lesen: { map: { deutsch: Übersetzung }, missing: Anzahl fehlender Nummern } oder { error }
export function parseTrAnswer(text, strings, { same = false } = {}) {
  const t = str(text), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return { error: 'In der Antwort ist kein JSON-Block zu finden.' };
  let obj;
  try { obj = JSON.parse(t.slice(a, b + 1)); } catch { return { error: 'Der JSON-Block der Antwort ist unvollständig oder fehlerhaft. Bitte den KI-Chat um die komplette Antwort.' }; }
  if (isObj(obj) && Object.keys(obj).length === 1 && isObj(Object.values(obj)[0])) obj = Object.values(obj)[0]; // { "uebersetzungen": { … } }
  if (!isObj(obj)) return { error: 'Die Antwort hat nicht die erwartete Form (Nummern mit Übersetzungen).' };
  const map = {};
  // Gleichlautende Einträge (Eigennamen wie „Mozart“, Wörter wie „Quiz“) gelten als übersetzt – außer die Antwort
  // gibt bei einem größeren Auftrag einfach alles unverändert zurück
  let equal = 0;
  strings.forEach((s, i) => { const v = Object.hasOwn(obj, String(i + 1)) ? obj[String(i + 1)] : null; if (typeof v === 'string' && v.trim()) { map[s] = v.trim().slice(0, 4000); if (v.trim() === s) equal++; } });
  const done = Object.keys(map).length;
  if (!done) return { error: 'Die Antwort enthält keine Übersetzungen zu den Nummern des Auftrags.' };
  if (!same && equal === done && done > 3) return { error: 'Die Antwort gibt die Texte unverändert zurück – sie wurden nicht übersetzt.' };
  return { map, missing: strings.length - done };
}

// Gleich beim Erstellen mit KI: Abschnitt für den Auftrag – die KI liefert die Fassungen in "i18n" der Lektion mit.
// langs: [{ code, name }]
export function i18nPromptBlock(langs) {
  const list = (langs || []).filter((l) => l && l.code && l.name).slice(0, MAX_LANGS);
  if (!list.length) return '';
  const simple = list.some((l) => l.code === SIMPLE), foreign = list.filter((l) => l.code !== SIMPLE);
  return [
    'FASSUNGEN IN WEITEREN SPRACHEN ("i18n", gehört zur Lektion – als LETZTES Feld, nach "slides" und "handout"):',
    `  Kinder, die Deutsch erst lernen, wählen am eigenen Gerät ihre Sprache. Schreibe deshalb zu den Texten der Folien zusätzlich eine Fassung in: ${list.map((l) => `${l.name} ("${l.code}")`).join(', ')}.`,
    `  "i18n": { ${list.map((l) => `"${l.code}": { "name": "${l.name}", "map": { DEUTSCHER TEXT: FASSUNG, … } }`).join(', ')} }`,
    '  - Schlüssel in "map" ist der deutsche Text, Zeichen für Zeichen so, wie er im Feld der Folie steht (das ganze Feld, nicht einzelne Sätze). Der Wert ist die Fassung in der Sprache. Jeder Text nur einmal.',
    '  - Aufgenommen werden alle Texte der Folien, die die Klasse liest: Überschriften, Untertitel, Fragen, Aufträge, Infotexte, Karten, Listenpunkte, Antwortmöglichkeiten, Erklärungen. Keinen auslassen.',
    '  - Nicht aufgenommen werden: Lösungswörter und Lückentexte mit [[Lücken]] (sie werden auf Deutsch gelernt), "notes", Quellenangaben ("source"), Adressen, Suchbegriffe und das Merkblatt.',
    '  - Formatierung beibehalten: **fett**, gleich viele Zeilen wie im Original, Aufzählungszeichen und Nummerierungen am Zeilenanfang, Zahlen, Einheiten.',
    foreign.length ? `  - Übersetzungen (${foreign.map((l) => l.name).join(', ')}) stehen am Gerät klein unter dem deutschen Text: sinngemäß, einfach und altersgerecht; Eigennamen bleiben. Nimm dort zusätzlich diese Beschriftungen der App auf: ${UI_STRINGS.map((s) => `"${s}"`).join(', ')}.` : '',
    simple ? `  - Einfache Sprache ("${SIMPLE}") ist Deutsch und ersetzt am Gerät den ursprünglichen Text: kurze Sätze mit höchstens etwa zehn Wörtern, ein Gedanke pro Satz, bekannte Alltagswörter, kein Passiv. Fachbegriffe der Stunde bleiben stehen und werden beim ersten Vorkommen kurz erklärt. Inhalt, Aufgabe und Schwierigkeit bleiben gleich, keine Lösung verraten. Antwortmöglichkeiten und Texte, die schon einfach sind, stehen unverändert als Wert drin – kein Text fehlt.` : '',
  ].filter(Boolean).join('\n');
}

// Mitgelieferte Fassungen den Texten der Lektion zuordnen: Die KI schreibt den deutschen Schlüssel nicht immer zeichengenau ab
// (Leerzeichen, Anführungszeichen, Groß-/Kleinschreibung). Was zu keinem Text passt, fällt weg.
const loose = (s) => str(s).toLowerCase().replace(/["„“”‚‘’'«»]/g, '').replace(/\s+/g, ' ').trim();
export function fitI18n(lesson) {
  if (!lesson || !isObj(lesson.i18n)) return lesson;
  const out = {};
  for (const [code, e] of Object.entries(lesson.i18n)) {
    const all = trStrings(lesson, code), exact = new Set(all), by = new Map(all.map((s) => [loose(s), s])), map = {};
    for (const [k, t] of Object.entries(e.map || {})) if (exact.has(k)) map[k] = t;
    for (const [k, t] of Object.entries(e.map || {})) { const s = exact.has(k) ? '' : by.get(loose(k)); if (s && !Object.hasOwn(map, s)) map[s] = t; }
    if (Object.keys(map).length) out[code] = { name: e.name, map };
  }
  if (Object.keys(out).length) lesson.i18n = out; else delete lesson.i18n;
  return lesson;
}

// Für eine Folie am Gerät: nur Übersetzungen von Texten, die das Gerät ohnehin bekommt (nichts wird vorab verraten)
export function trFor(map, data) {
  const out = {};
  const walk = (v) => {
    if (typeof v === 'string') { if (Object.hasOwn(map, v) && typeof map[v] === 'string' && map[v]) out[v] = map[v]; }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(data);
  return out;
}
