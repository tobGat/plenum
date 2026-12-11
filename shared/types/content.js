// Inhaltsfolien ohne Antworten der Klasse: Titel, Info, Lückentext, Labor, Zusammenfassung, Quellen
import { F, shuffled, fp, timerOf, TIMER_FIELD } from './common.js';
import { ICON_NAMES, COLOR_NAMES, COLORS } from '../palette.js';
import { isFlagged } from '../filter.js';

const iconSelect = { key: 'icon', kind: 'select', label: 'Icon', options: ICON_NAMES.map((v) => ({ value: v, label: v })), default: 'star' };

// Info-Karten: Symbol und Farbe sind freiwillig – ohne Angabe wählt Plenum ein zum Text passendes Symbol (cardIcon).
const cardIconSelect = { key: 'icon', kind: 'select', label: 'Symbol', options: [{ value: '', label: 'automatisch' }, ...ICON_NAMES.map((v) => ({ value: v, label: v }))], default: '' };
const cardColorSelect = { key: 'color', kind: 'select', label: 'Farbe', options: [{ value: '', label: 'wie der Abschnitt' }, ...COLOR_NAMES.map((v) => ({ value: v, label: COLORS[v].name }))], default: '' };
// Stichwörter (Wortanfänge, kleingeschrieben) → Symbol. Die Reihenfolge entscheidet: Besonderes vor Allgemeinem.
const ICON_RULES = [
  ['alert', 'achtung|vorsicht|gefahr|gefähr|warn|fehler|risiko|verbot|nicht vergessen|stolper'],
  ['bulb', 'merke|merksatz|regel|tipp|idee|wichtig|trick|eselsbrücke|was heißt das'],
  ['target', 'ziel|lernziel|darum geht|zweck|auftrag|aufgabe'],
  ['calc', 'rechn|formel|zahl|mathe|bruch|brüche|prozent|gleichung|summe|berechn|multipli|divi|addier|subtra'],
  ['flask', 'versuch|experiment|chemi|stoff|labor|reaktion|physik|energie|kraft|strom|elektr'],
  ['leaf', 'pflanz|natur|umwelt|baum|bäume|blatt|blätter|tier|ökolog|klima|wald|photosynth|biolog|zelle|lebensraum'],
  ['cloud', 'wetter|wolke|regen|niederschlag|wasser|verdunst|luft|atmosph'],
  ['music', 'musik|lied|rhythm|kompon|instrument|oper|melodie|klang|noten'],
  ['vote', 'wahl|wahlen|abstimm|demokrat|politik|parlament|partei|regierung'],
  ['scale', 'recht|gesetz|gerecht|vorteil|nachteil|pro und|contra|abwäg|fair|gericht'],
  ['globe', 'land|länder|welt|erde|europa|kontinent|geograf|österreich|international|sprache|stadt|städte|region|kultur'],
  ['clock', 'zeit|dauer|wann|jahr|datum|geschicht|früher|epoche|chronolog|uhr|verlauf|damals|heute|zukunft'],
  ['bars', 'diagramm|statistik|daten|säule|balken|tabelle|umfrage|messwert'],
  ['line', 'entwicklung|trend|wachstum|steig|sink|veränder|zunahme|abnahme'],
  ['pie', 'verteilung|anteil|kreisdiagramm|prozentsatz'],
  ['users', 'gruppe|team|gemeinsam|gesellschaft|familie|menschen|bevölkerung|partner|klasse|zusammenarbeit'],
  ['user', 'person|biograf|leben von|autor|erfinder|künstler|wer war|wer ist|steckbrief'],
  ['mic', 'präsent|vortrag|referat|rede|sprechen|aussprache|hören'],
  ['chat', 'diskut|meinung|gespräch|frage|dialog|kommunik|argument|interview|besprech'],
  ['pen', 'schreib|aufsatz|notier|formulier|stil|satz|sätze|rechtschreib|grammatik|text'],
  ['book', 'lesen|buch|bücher|literatur|quelle|definition|begriff|bedeutung|was ist|was sind|was bedeutet|fachwort|wortschatz'],
  ['search', 'untersuch|forsch|analys|beobacht|such|merkmal|erkenn|prüf|genauer'],
  ['link', 'zusammenhang|verbind|ursache|folge|wirkung|deshalb|netz|internet|web|verknüpf'],
  ['list', 'schritt|ablauf|reihenfolge|vorgehen|anleitung|so geht|struktur|überblick|zusammenfass|gliederung|aufbau'],
  ['puzzle', 'beispiel|teile|baustein|bestandteil|element|art|arten|typ|typen|form|formen'],
  ['heart', 'gesund|gefühl|herz|körper|wohl|emotion|ernähr|sport|bewegung'],
  ['trophy', 'erfolg|sieg|rekord|leistung|gewinn|meister'],
  ['eye', 'sehen|schau|bild|blick|wahrnehm|aussehen|farbe'],
  ['hash', 'nummer|code|zeichen|symbol|ziffer'],
  ['notebook', 'heft|notiz|übung|hausübung|wiederhol|lernen'],
  ['compass', 'orient|richtung|weg|plan|einstieg|start|beginn'],
  ['flag', 'ergebnis|fazit|abschluss|ende|ausblick'],
  ['spark', 'neu|besonder|überrasch|wusstest|spannend|rekord'],
].map(([icon, words]) => [icon, new RegExp(`(^|[^a-zäöüß])(${words})`, 'i')]);
// Passendes Symbol für eine Info-Karte: eigenes Symbol, sonst Stichwörter im Titel, dann im Text, sonst „info“
export function cardIcon(card) {
  if (card && ICON_NAMES.includes(card.icon)) return card.icon;
  for (const src of [card && card.title, card && card.text]) { const t = String(src || ''); if (!t) continue; for (const [icon, re] of ICON_RULES) if (re.test(t)) return icon; }
  return 'info';
}
// Farbe einer Info-Karte: eigene Farbe; mit „Karten farbig“ reihum ab der Abschnittsfarbe; sonst '' (Abschnittsfarbe)
const CARD_CYCLE = COLOR_NAMES.filter((c) => c !== 'slate');
export function cardColor(card, i, colors, sectionColor) {
  if (card && COLOR_NAMES.includes(card.color)) return card.color;
  if (!colors) return '';
  const at = Math.max(0, CARD_CYCLE.indexOf(sectionColor));
  return CARD_CYCLE[(at + i) % CARD_CYCLE.length];
}

export const title = {
  type: 'title', label: 'Titelfolie', icon: 'flag', group: 'Inhalt', passive: true,
  desc: 'Einstieg mit großem Titel, Untertitel und Themen-Kacheln (je Kachel optional ein Abschnitt zum Hinspringen).',
  fields: [F.title,
    { key: 'kicker', kind: 'text', label: 'Kennzeile (z. B. Fach · Klasse)', max: 60, optional: true },
    { key: 'subtitle', kind: 'text', label: 'Untertitel', max: 140, optional: true },
    { key: 'topics', kind: 'objlist', label: 'Themen', max: 12, optional: true, fields: [
      { key: 'text', kind: 'text', label: 'Thema', max: 60, required: true },
      { key: 'section', kind: 'text', label: 'Abschnitt (Name)', max: 40, optional: true }] },
    { key: 'art', kind: 'select', label: 'Titelbild (wird durch eine Grafik ersetzt)', default: 'chart',
      options: [{ value: 'chart', label: 'Diagramm' }, { value: 'bubbles', label: 'Sprechblasen' }, { value: 'shapes', label: 'Formen' }, { value: 'waves', label: 'Wellen' }, { value: 'dots', label: 'Punkte' }, { value: 'none', label: 'Ohne' }] },
    { key: 'layout', kind: 'select', label: 'Aufbau', default: 'card',
      options: [{ value: 'card', label: 'Farbfläche' }, { value: 'split', label: 'Geteilt' }, { value: 'center', label: 'Zentriert' }] },
    F.notes],
  sample: { type: 'title', title: 'Wasser im Alltag', kicker: 'Biologie · 2. Klasse', subtitle: 'Wie viel Wasser brauchen wir?', topics: [{ text: 'Wasserkreislauf', section: 'Grundlagen' }, { text: 'Unser Verbrauch', section: 'Umfrage' }] },
  toStudent: (s) => ({ title: s.title, kicker: s.kicker, subtitle: s.subtitle, art: s.art, layout: s.layout, topics: (s.topics || []).map((t) => t.text) }),
};

export const info = {
  type: 'info', label: 'Info-Folie', icon: 'info', group: 'Inhalt', passive: true,
  desc: 'Erklärung in 1–6 Karten (Titel + Text; Zeilen werden zu Aufzählungspunkten, „1. …“ zu nummerierten Schritten). Karten mit dem Titel „Merke“, „Regel“ oder „Achtung“ werden hervorgehoben. Jede Karte bekommt automatisch ein passendes Symbol; „icon“ und „color“ je Karte nur angeben, wenn es etwas Bestimmtes sein soll. Mit colors=true haben die Karten unterschiedliche Farben. Optional ein Diagramm.',
  fields: [F.title,
    { key: 'cards', kind: 'objlist', label: 'Karten', min: 1, max: 6, fields: [
      { key: 'title', kind: 'text', label: 'Kartentitel', max: 60, required: true },
      { key: 'text', kind: 'textarea', label: 'Text', max: 420 }, cardIconSelect, cardColorSelect] },
    { key: 'colors', kind: 'bool', label: 'Karten farbig unterscheiden (jede Karte eine eigene Farbe)', default: false },
    F.chart, F.source, F.notes],
  sample: { type: 'info', title: 'Der Wasserkreislauf', cards: [{ title: 'Verdunsten', text: 'Die Sonne erwärmt Wasser.\nWasserdampf steigt auf.' }, { title: 'Merke', text: 'Wasser geht nicht verloren, es wechselt nur seinen Zustand.' }] },
  toStudent: (s) => ({ title: s.title, cards: s.cards, colors: !!s.colors, chart: s.chart, source: s.source }),
};

// ---------- Video ----------
// Zeitangabe „1:30“, „90“, „1m30s“ oder „1h2m3s“ → Sekunden (0 = keine)
export function parseTime(t) {
  const s = String(t ?? '').trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(':').reduce((n, x) => n * 60 + +x, 0);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(s);
  return m && (m[1] || m[2] || m[3]) ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}
export const fmtTime = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(sec / 60)}`) + `:${String(sec % 60).padStart(2, '0')}`;
// Adresse verstehen: YouTube (wird über youtube-nocookie eingebettet), direkte Videodatei oder sonstiger Link (nur „im Browser öffnen“)
export function videoInfo(url, start, end) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { return { kind: 'none', url: '', host: '' }; }
  if (!/^https?:$/.test(u.protocol)) return { kind: 'none', url: '', host: '' };
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (/^(youtube\.com|youtube-nocookie\.com|music\.youtube\.com)$/.test(host)) id = u.pathname === '/watch' ? u.searchParams.get('v') || '' : (/^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname) || [])[1] || '';
  const from = parseTime(start) || parseTime(u.searchParams.get('t') || u.searchParams.get('start')), to = parseTime(end);
  if (/^[\w-]{6,20}$/.test(id)) {
    const q = new URLSearchParams({ rel: '0', modestbranding: '1' });
    if (from) q.set('start', String(from));
    if (to > from) q.set('end', String(to));
    return { kind: 'youtube', id, url: u.href, host: 'YouTube', from, to, embed: `https://www.youtube-nocookie.com/embed/${id}?${q}`, watch: `https://www.youtube.com/watch?v=${id}${from ? `&t=${from}s` : ''}` };
  }
  if (/\.(mp4|webm|ogv|ogg|m4v|mov)$/i.test(u.pathname)) return { kind: 'file', url: u.href, host, from, to, src: `${u.href.split('#')[0]}${from || to > from ? `#t=${from}${to > from ? `,${to}` : ''}` : ''}`, watch: u.href };
  return { kind: 'link', url: u.href, host, from, to, watch: u.href };
}

export const video = {
  type: 'video', label: 'Video', icon: 'play', group: 'Inhalt',
  desc: 'Video oder Hörbeispiel am Beamer mit Beobachtungs- bzw. Höraufträgen für die Klasse. „url“ ist die Adresse (YouTube-Link oder direkte Adresse einer Videodatei) – genau so übernehmen, wie sie vorgegeben wurde, niemals eine Adresse erfinden oder verändern. Ist keine Adresse vorgegeben, bleibt „url“ weg und „search“ nennt, was zu hören oder zu sehen sein soll (Platzhalter – die Lehrkraft trägt die Adresse später ein). Die Geräte der Klasse zeigen nur die Aufträge, nicht das Video.',
  fields: [F.title,
    { key: 'url', kind: 'text', label: 'Adresse des Videos (z. B. YouTube-Link)', max: 400, optional: true },
    { key: 'search', kind: 'text', label: 'Platzhalter ohne Adresse: Was soll zu hören oder zu sehen sein? (z. B. „Kanon in D – Johann Pachelbel“)', max: 120, optional: true },
    { key: 'start', kind: 'text', label: 'Beginn (z. B. 1:30)', max: 10, optional: true },
    { key: 'end', kind: 'text', label: 'Ende (z. B. 4:05)', max: 10, optional: true },
    { key: 'intro', kind: 'textarea', label: 'Worum geht es? (kurz)', max: 300, optional: true },
    { key: 'tasks', kind: 'strlist', label: 'Beobachtungsaufträge (während des Videos)', max: 6, itemMax: 200, optional: true },
    F.discussion, F.source, F.notes],
  sample: { type: 'video', title: 'Video: Der Weg des Wassers', url: 'https://www.youtube.com/watch?v=VIDEO_ID', intro: 'Ein kurzer Film über den Wasserkreislauf.', tasks: ['Welche drei Stationen durchläuft das Wasser?', 'Was treibt den Kreislauf an?'] },
  fresh: { title: 'Video', url: '', intro: '', tasks: ['Worum geht es in dem Video?'] }, // neue Folie im Editor: ohne Beispiel-Adresse
  // Was fehlt noch, damit die Folie im Unterricht funktioniert? (Platzhalter ohne Adresse)
  todo: (s) => (!String(s.url || '').trim() || /VIDEO_ID/.test(s.url) ? `Adresse des Videos fehlt${s.search ? ` („${s.search}“)` : ''}` : ''),
  repair(s, r, p) {
    if (s.url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s.url)) s.url = 'https://' + s.url.replace(/^\/+/, '');
    // Ohne Adresse ist die Folie ein Platzhalter: Sie zeigt, was zu hören oder zu sehen sein soll, bis die Lehrkraft eine Adresse einträgt
    if (!s.url) { if (!s.search) s.search = String(s.title || '').replace(/^(video|hörbeispiel|musik|film)\s*[:–-]\s*/i, '').slice(0, 120); r.note(`${p}: Platzhalter für ein Video oder Hörbeispiel („${s.search || s.title}“) – bitte im Editor eine Adresse eintragen`); return; }
    const v = videoInfo(s.url);
    if (v.kind === 'none') r.error(`${p}: Die Adresse des Videos ist ungültig (sie muss mit https:// beginnen)`);
    else if (v.kind === 'youtube' && v.id === 'VIDEO_ID') r.note(`${p}: Platzhalter statt einer echten Video-Adresse – bitte im Editor die richtige Adresse eintragen`);
    else if (v.kind === 'link') r.note(`${p}: Dieses Video lässt sich nicht einbetten – die Folie bietet „Im Browser öffnen“ an`);
    for (const k of ['start', 'end']) if (s[k]) { const n = parseTime(s[k]); if (n) s[k] = fmtTime(n); else { r.note(`${p}: Zeitangabe „${s[k]}“ nicht verstanden und entfernt`); delete s[k]; } }
  },
  toStudent: (s) => ({ title: s.title, intro: s.intro, tasks: s.tasks || [], discussion: s.discussion }),
};

// ---------- Website ----------
// Adresse einer Website verstehen: { url, host, show (kurz, ohne https://) } oder null
export function webInfo(url) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  const host = u.hostname.replace(/^www\./, ''), rest = `${u.pathname.replace(/\/$/, '')}${u.search}`;
  return { url: u.href, host, show: `${host}${rest.length > 44 ? `${rest.slice(0, 42)}…` : rest}` };
}

export const web = {
  type: 'web', label: 'Website', icon: 'link', group: 'Aufgaben',
  desc: 'Die Klasse arbeitet auf einer Website (z. B. Scratch, GeoGebra, ein Online-Wörterbuch): Die Geräte zeigen den Arbeitsauftrag und einen Knopf, der die Seite in einem neuen Tab öffnet. „url“ ist die Adresse – genau so übernehmen, wie sie vorgegeben wurde, niemals eine Adresse erfinden. Ist keine Adresse vorgegeben, bleibt „url“ weg (Platzhalter – die Lehrkraft trägt sie später ein). „intro“ ist der Arbeitsauftrag, „tasks“ sind die Schritte.',
  fields: [F.title,
    { key: 'url', kind: 'text', label: 'Adresse der Website (z. B. https://scratch.mit.edu/projects/editor)', max: 400, optional: true },
    { key: 'label', kind: 'text', label: 'Beschriftung des Knopfs (leer: „… öffnen“)', max: 40, optional: true },
    { key: 'intro', kind: 'textarea', label: 'Arbeitsauftrag', max: 400, optional: true },
    { key: 'tasks', kind: 'strlist', label: 'Schritte (optional)', max: 8, itemMax: 200, optional: true },
    { key: 'embed', kind: 'bool', label: 'Website direkt in der Folie anzeigen (klappt nur, wenn die Website das Einbetten erlaubt – der Knopf bleibt als Ausweg)', default: false },
    TIMER_FIELD, F.discussion, F.notes],
  sample: { type: 'web', title: 'Programmieren mit Scratch', url: 'https://scratch.mit.edu/projects/editor', label: 'Scratch öffnen', intro: 'Öffne Scratch und baue dein erstes Programm.', tasks: ['Lass die Katze 10 Schritte gehen.', 'Füge einen Klang hinzu.'] },
  fresh: { title: 'Website', url: '', label: '', intro: 'Öffne die Website und bearbeite den Auftrag.', tasks: [] }, // neue Folie im Editor: ohne Beispiel-Adresse
  todo: (s) => (!String(s.url || '').trim() ? 'Adresse der Website fehlt' : ''),
  repair(s, r, p) {
    if (s.url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s.url)) s.url = 'https://' + s.url.replace(/^\/+/, '');
    if (!s.url) { r.note(`${p}: Platzhalter für eine Website – bitte im Editor die Adresse eintragen`); return; }
    const w = webInfo(s.url);
    if (!w) r.error(`${p}: Die Adresse der Website ist ungültig (sie muss mit https:// beginnen)`); else s.url = w.url;
  },
  // Die Geräte der Klasse bekommen die Adresse – nur bei diesem Folientyp öffnen sie etwas aus dem Internet
  toStudent(s, ctx) { const w = webInfo(s.url); return { title: s.title, url: w ? w.url : '', host: w ? w.host : '', label: s.label, intro: s.intro, tasks: s.tasks || [], embed: !!s.embed && !!w, discussion: s.discussion, timer: timerOf(ctx) || undefined }; },
  aggregate: (s, subs, ctx) => ({ timer: timerOf(ctx) }),
};

// Lücken eines Textes: je Lücke die Liste der gültigen Lösungen ([[Fahrrad|Rad]] → ['Fahrrad', 'Rad'])
export const gapAlts = (text) => [...String(text || '').matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].split('|').map((x) => x.trim()).filter(Boolean)).filter((x) => x.length);

export const gap = {
  type: 'gap', label: 'Lückentext', icon: 'pen', group: 'Aufgaben', selfCheck: true,
  desc: 'Text mit Lücken in doppelten eckigen Klammern: „Die [[Sonne]] erwärmt das Wasser.“ Alternativen mit senkrechtem Strich: [[Fahrrad|Rad]]. Die Klasse zieht die Wörter aus einem Wortkasten in die Lücken und prüft selbst; der Wortkasten entsteht automatisch aus den Lösungen (gemischt). „extra“ sind zusätzliche falsche Wörter im Wortkasten. Die Lösungswörter deshalb NICHT im Tipp nennen.',
  fields: [F.title, { key: 'tip', kind: 'text', label: 'Tipp (optional)', max: 240, optional: true },
    { key: 'text', kind: 'textarea', label: 'Text mit [[Lücken]]', max: 1400, required: true },
    { key: 'extra', kind: 'strlist', label: 'Zusätzliche falsche Wörter im Wortkasten (optional)', max: 6, itemMax: 40, optional: true },
    F.chart, F.source, F.notes],
  sample: { type: 'gap', title: 'Lücken füllen', tip: 'Lies zuerst den ganzen Text.', text: 'Das Wasser [[verdunstet]]. Es bilden sich [[Wolken]]. Dann fällt [[Regen|Niederschlag]].', extra: ['Schnee'] },
  repair(s, r, p) {
    // leere Lücken ([[ ]]) entfernen: Sie hätten keine Lösung und brächten die Zählung der Lücken durcheinander
    if (/\[\[[\s|]*\]\]/.test(s.text)) { s.text = s.text.replace(/\[\[[\s|]*\]\]/g, '').replace(/ {2,}/g, ' '); r.note(`${p}: leere Lücke entfernt`); }
    if (!gapAlts(s.text).length) r.error(`${p}: Lückentext ohne [[Lücken]]`);
    if (gapAlts(s.text).length > 14) r.note(`${p}: sehr viele Lücken – eventuell unübersichtlich`);
  },
  // Wortkasten: erste Lösung jeder Lücke plus falsche Wörter, je Gerät anders gemischt
  toStudent: (s, ctx) => ({ title: s.title, tip: s.tip, text: s.text, chart: s.chart, source: s.source, mine: ctx.mine ?? null,
    bank: shuffled([...gapAlts(s.text).map((a) => a[0]), ...(s.extra || [])].map((text, id) => ({ id, text })), (ctx.cid || '') + s.id) }),
  // Antwort: je Lücke das eingesetzte Wort (nur geprüfte, richtige Wörter bleiben stehen) oder null
  accept(s, d) {
    const n = gapAlts(s.text).length;
    if (!d || !Array.isArray(d.answers) || d.answers.length !== n) return null;
    return d.answers.map((a) => (typeof a === 'string' ? a.slice(0, 80) : null));
  },
  aggregate(s, subs) {
    const alts = gapAlts(s.text), gaps = alts.map(() => ({ ok: 0 }));
    let students = 0, done = 0;
    for (const a of Object.values(subs)) {
      if (!Array.isArray(a)) continue;
      students++;
      let ok = 0;
      alts.forEach((al, i) => { if (al.includes(a[i])) { gaps[i].ok++; ok++; } });
      if (ok === alts.length) done++;
    }
    return { gaps, students, done };
  },
  fingerprint: (s) => fp(s.text, s.extra),
};

// Diagramm-Labor: Einstellung eines Diagramms prüfen und auf die Daten der Folie begrenzen (sonst null).
// ymin/ymax (0 = automatisch), from/to (gezeigter Bereich, mindestens zwei Werte), off (weggelassene Werte), kind, color, shape
export function labSettings(s, d) {
  const n = s && s.chart && Array.isArray(s.chart.labels) ? s.chart.labels.length : 0;
  if (!d || typeof d !== 'object' || Array.isArray(d) || n < 2) return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, 1e12) : 0);
  const to = Math.max(1, Math.min(n - 1, Number.isInteger(d.to) ? d.to : n - 1)), from = Math.max(0, Math.min(to - 1, Number.isInteger(d.from) ? d.from : 0));
  const off = {};
  if (d.off && typeof d.off === 'object') for (let i = from; i <= to; i++) if (d.off[i]) off[i] = true;
  return { ymin: num(d.ymin), ymax: num(d.ymax), from, to, off, kind: d.kind === 'line' ? 'line' : 'bar', color: ['red', 'green'].includes(d.color) ? d.color : 'std', shape: ['flat', 'tall'].includes(d.shape) ? d.shape : 'normal' };
}
export const LAB_HEAD_MAX = 80;
// Abgaben eines Geräts als Liste je Platz (ältere Stände: eine einzelne Abgabe)
export const labList = (v) => (Array.isArray(v) ? v : v && v.L ? [v] : []);
export const labCount = (s) => Math.max(1, Math.min(4, Math.round(+s.count) || 1));

export const lab = {
  type: 'lab', label: 'Diagramm-Labor', icon: 'eye', group: 'Live', live: true,
  desc: 'Diagramm zum Verstellen (Beginn und Ende der y-Achse, gezeigter Zeitraum, einzelne Werte weglassen, Säulen oder Linie, Farbe, gestreckt oder gestaucht): zeigt, wie Darstellungen beeinflussen. Die Kinder stellen das Diagramm am eigenen Gerät ein, geben ihm eine Schlagzeile und geben es ab; die Abgaben erscheinen vorne anonym als Galerie. „count“ ist die Zahl der Diagramme pro Kind (1–4): verlangt der Auftrag mehrere Fassungen (z. B. einmal dramatisch, einmal beruhigend), entsprechend 2. „task“ ist der Auftrag dazu (z. B. „Stelle das Diagramm so ein, dass der Anstieg dramatisch wirkt, und erfinde eine passende Schlagzeile.“). Braucht ein Diagramm mit einer Reihe.',
  fields: [F.title, { ...F.chart, optional: false, label: 'Daten (eine Reihe)' },
    { key: 'task', kind: 'textarea', label: 'Auftrag', max: 300, optional: true },
    { key: 'count', kind: 'int', label: 'Diagramme pro Kind (z. B. 2 für „einmal dramatisch, einmal beruhigend“)', min: 1, max: 4, default: 1 },
    { key: 'devices', kind: 'bool', label: 'Die Klasse stellt das Diagramm am eigenen Gerät ein und gibt es ab (aus: nur am Beamer)', default: true },
    F.source, F.notes],
  sample: { type: 'lab', title: 'Manipulations-Labor', chart: { type: 'bar', title: 'Besucherzahlen', labels: ['2021', '2022', '2023', '2024'], series: [{ name: 'Besuche', values: [410, 432, 425, 447] }], source: 'Beispieldaten (fiktiv)' }, task: 'Stelle das Diagramm so ein, dass der Anstieg dramatisch wirkt – und erfinde eine passende Schlagzeile.', devices: true },
  repair(s, r, p) { if (!s.chart) r.error(`${p}: Labor braucht ein Diagramm`); else if (!Array.isArray(s.chart.labels) || s.chart.labels.length < 2) r.error(`${p}: Labor braucht ein Diagramm mit mindestens zwei Werten`); else { s.chart.type = 'bar'; s.chart.series = s.chart.series.slice(0, 1); } },
  // Die Geräte bekommen die Daten des Diagramms nur, wenn die Klasse selbst einstellt
  toStudent(s, ctx) {
    if (s.devices === false || !s.chart) return { title: s.title, task: s.task };
    const n = labCount(s), list = labList(ctx.mine), mine = Array.from({ length: n }, (_, i) => (list[i] ? { L: list[i].L, head: list[i].head } : null));
    return { title: s.title, task: s.task, devices: true, chart: s.chart, source: s.source, count: n, mine: mine.some(Boolean) ? mine : null };
  },
  // Abgaben je Gerät: Liste mit einem Platz je verlangtem Diagramm – { id, L (Einstellung), head (Schlagzeile), at } oder null.
  // Ohne Namen; erneutes Abgeben auf demselben Platz (d.slot) ersetzt die eigene Abgabe.
  accept(s, d, ctx) {
    if (s.devices === false) return null;
    const L = labSettings(s, d && d.L);
    if (!L) return null;
    const n = labCount(s), prev = labList(ctx.prev), slot = Number.isInteger(d.slot) && d.slot >= 0 && d.slot < n ? d.slot : 0, old = prev[slot];
    const list = Array.from({ length: n }, (_, i) => prev[i] || null);
    list[slot] = { id: (old && old.id) || ctx.newId(), L, head: (typeof d.head === 'string' ? d.head : '').replace(/\s+/g, ' ').trim().slice(0, LAB_HEAD_MAX), at: (old && old.at) || ctx.now };
    return list;
  },
  // Vorne: alle Abgaben in der Reihenfolge des ersten Abgebens. Beanstandete Schlagzeilen warten auf die Freigabe.
  aggregate(s, subs, ctx = {}) {
    const meta = ctx.meta || {}, n = labCount(s), lists = Object.values(subs).map((v) => labList(v).filter((x) => x && x.L && typeof x.id === 'string')).filter((l) => l.length);
    const items = lists.flat().map((v) => {
      const flagged = !!v.head && isFlagged(v.head, ctx.extraWords), hidden = !!meta.hidden?.includes(v.id);
      return { id: v.id, L: v.L, head: v.head || '', at: v.at, flagged, hidden, visible: !hidden && (!flagged || !!meta.approved?.includes(v.id)) };
    }).sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
    items.forEach((x, i) => { x.no = i + 1; });
    return { items, count: n, students: lists.length, done: lists.filter((l) => l.length >= n).length };
  },
  // Änderung: ein schon abgegebenes Diagramm wurde ersetzt (ein weiteres abgeben zählt nicht)
  changes: (prev, v) => labList(prev).some((p, i) => p && v[i] && JSON.stringify([p.L, p.head]) !== JSON.stringify([v[i].L, v[i].head])),
  fingerprint: (s) => fp('lab', s.chart && s.chart.labels, s.chart && s.chart.series),
};

export const summary = {
  type: 'summary', label: 'Zusammenfassung', icon: 'list', group: 'Inhalt', passive: true,
  desc: 'Überblick in bis zu 12 Kacheln (Icon, Titel, kurzer Text, optional Abschnitt für die Farbe).',
  fields: [F.title, { key: 'items', kind: 'objlist', label: 'Kacheln', min: 1, max: 12, fields: [iconSelect,
    { key: 'title', kind: 'text', label: 'Titel', max: 40, required: true },
    { key: 'text', kind: 'text', label: 'Text', max: 120 },
    { key: 'section', kind: 'text', label: 'Abschnitt (Name)', max: 40, optional: true }] }, F.notes],
  sample: { type: 'summary', title: 'Das Wichtigste', items: [{ icon: 'cloud', title: 'Kreislauf', text: 'Verdunsten, Wolken, Regen' }] },
  toStudent: (s) => ({ title: s.title, items: s.items }),
};

export const sources = {
  type: 'sources', label: 'Quellen', icon: 'globe', group: 'Inhalt', passive: true,
  desc: 'Liste der verwendeten Quellen (Titel und Link).',
  fields: [F.title, { key: 'intro', kind: 'textarea', label: 'Einleitung', max: 300, optional: true },
    { key: 'items', kind: 'objlist', label: 'Quellen', min: 1, max: 20, fields: [
      { key: 'title', kind: 'text', label: 'Titel', max: 200, required: true },
      { key: 'url', kind: 'text', label: 'Link', max: 400, optional: true }] }, F.notes],
  sample: { type: 'sources', title: 'Quellen', items: [{ title: 'Statistik Austria: Wasserverbrauch', url: 'https://www.statistik.at' }] },
  repair(s) { (s.items || []).forEach((q) => { if (q.url && !/^https?:\/\//i.test(q.url)) q.url = 'https://' + q.url.replace(/^\/+/, ''); }); },
  toStudent: (s) => ({ title: s.title, intro: s.intro, items: s.items }),
};
