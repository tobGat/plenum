// KI-Vorlage: Prompt für einen beliebigen Chatbot, der eine Plenum-Lektion als JSON erstellt oder überarbeitet.
// Plenum sendet selbst nichts ins Internet – die Lehrkraft kopiert den Prompt und fügt die Antwort wieder ein.
import { TYPES, TYPE_LIST } from './types/index.js';
import { describeField } from './fields.js';
import { COLOR_NAMES, ICON_NAMES } from './palette.js';
import { FORMAT, VERSION, MAX_SLIDES, THEMES, GRAPHIC_POS } from './schema.js';
import { LIBRARY } from './graphics.js';
import { i18nPromptBlock } from './i18n.js';

// Eine KI darf keine Video-Adressen erfinden: Mit Adresse gibt es Video-Folien nur für Links, die die Lehrkraft vorgibt.
// Plant die KI selbst ein Hör- oder Videobeispiel ein (z. B. ein Musikstück), setzt sie eine Video-Folie OHNE Adresse als Platzhalter.
export const DEFAULT_TYPES = TYPE_LIST.map((t) => t.type).filter((t) => t !== 'sources' && t !== 'video' && t !== 'web' && t !== 'label');

// Video-Links aus dem Formular: eine Adresse pro Zeile, dahinter optional eine Notiz („https://… – nur bis 3:20“)
export function parseVideos(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /(https?:\/\/\S+|(?:www\.)?(?:youtube\.com|youtu\.be)\/\S+)/i.exec(line);
    if (!m) continue;
    const url = (/^https?:/i.test(m[1]) ? m[1] : `https://${m[1]}`).replace(/[),.;]+$/, '');
    const note = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[1].length)).replace(/^[\s\-–—:·,;.)\d]+|[\s\-–—:·,;]+$/g, '').replace(/\s+/g, ' ').slice(0, 200);
    if (!out.some((v) => v.url === url)) out.push({ url, note });
    if (out.length >= 6) break;
  }
  return out;
}
const cleanVideos = (videos) => (Array.isArray(videos) ? videos.filter((v) => v && /^https?:\/\//i.test(v.url)).slice(0, 6) : []);
function videoBlock(videos, mode = 'create') {
  if (!videos.length) return '';
  return ['VIDEOS:', `${videos.length === 1 ? 'Dieses Video soll' : 'Diese Videos sollen'} in der Stunde vorkommen:`,
    ...videos.map((v, i) => `${i + 1}. ${v.url}${v.note ? ` – ${v.note}` : ''}`), '', 'So nutzt du die Videos:',
    ...[
      'Jedes dieser Videos bekommt genau eine Folie vom Typ "video". Schreibe die Adresse unverändert in das Feld "url". Erfinde keine Adressen; weitere Hör- oder Videobeispiele nur als Platzhalter ohne "url" (siehe REGELN).',
      'Rufe jedes Video bzw. sein Transkript ab, wenn du das kannst, und plane den Inhalt ein: 2–4 Beobachtungsaufträge auf der Video-Folie ("tasks"), direkt danach passende Folien zum Video (Verständnisfragen, Lückentext, Zuordnung oder Quizfragen).',
      'Soll nur ein Ausschnitt gezeigt werden, trage Beginn und Ende in "start" und "end" ein (Format 1:30).',
      'Kannst du ein Video nicht abrufen, erfinde nichts über seinen Inhalt. Formuliere dann allgemeine Beobachtungsaufträge zum Thema und schreibe in "notes" dieser Folie: „Inhalt des Videos nicht geprüft – Aufträge und Fragen bitte anpassen.“',
      ...(mode === 'revise' ? ['Füge die Video-Folien an einer sinnvollen Stelle ein und ändere sonst nur, was der Änderungswunsch verlangt.'] : []),
    ].map((r, i) => `${i + 1}. ${r}`)].join('\n');
}

// Eigenes Material (Arbeitsblätter, Unterlagen, Fotos …) hängt die Lehrkraft im KI-Chat selbst an; Plenum beschreibt nur, wie es zu nutzen ist.
// material: null/false = keines, sonst { desc: 'Arbeitsblatt „Brüche“, Aufgaben 2–4' } (Beschreibung optional)
export const NO_FILES_REPLY = 'Bitte die Dateien anhängen.';

function materialBlock(material, use = 'buch', mode = 'create') {
  if (!material) return '';
  const desc = String(material.desc || '').trim();
  const look = 'Sieh dir alle angehängten Dateien genau an (auch Bildunterschriften, Tabellen und Diagramme).';
  const own = 'Übernimm keine längeren Texte wörtlich, sondern fasse in eigenen Worten zusammen. Kurze Zitate von Aufgabenstellungen sind in Ordnung.';
  const nums = 'Zahlen aus abgebildeten Diagrammen oder Tabellen nur übernehmen, wenn sie eindeutig lesbar sind – mit Quelle, z. B. "Arbeitsblatt, S. 2". Sonst keine Zahlen erfinden.';
  const tasks = 'Aufgaben, die auf dem Arbeitsblatt oder im Material erledigt werden, bekommen eine eigene Folie vom Typ "task" mit Seite, Aufgabennummer, Sozialform und kurzem Auftrag (z. B. „Zuerst am Arbeitsblatt: Aufgabe 2 und 3“). Setze sie direkt vor die Folien, die darauf aufbauen; baut eine Aufgabe auf früheren auf, nenne diese mit.';
  const none = `Siehst du keine angehängten Dateien, antworte nur mit dem Satz „${NO_FILES_REPLY}“ und erstelle noch keine Lektion.`;
  const rules = mode === 'revise'
    ? [look, 'Nutze das Material für das, was der Änderungswunsch verlangt.', tasks, own, nums, none]
    : use === 'orient'
      ? [`${look} Übernimm daraus Thema, Fachbegriffe, Niveau und typische Beispiele.`, 'Erstelle eigene Erklärungen und Aufgaben: Die Stunde soll ohne das Material funktionieren, verweise nicht auf das Material.', own, nums, none]
      : [`${look} Thema, Fachbegriffe, Beispiele, Reihenfolge und Schwierigkeitsgrad der Stunde richten sich danach.`, tasks,
        'Ergänze passende interaktive Folien zum Material: Verständnisfragen (mc, truefalse, short), Zuordnungen, Paare (match), Reihenfolgen (order), Lückentexte, ein Rätsel mit den Fachbegriffen (puzzle), Umfragen zum Thema und ein kurzes Quiz.', own, nums, none];
  return ['MATERIAL:', `Ich hänge dir in diesem Chat Material an (Fotos, Scans, Screenshots oder PDF)${desc ? `: ${desc}` : '.'}`, '', 'So nutzt du das Material:', ...rules.map((r, i) => `${i + 1}. ${r}`)].join('\n');
}

// Die Lektion gehört zu einer Themenserie: Der Auftrag nennt alle Themen der Serie in Unterrichts-Reihenfolge (bei vorhandenen
// Lektionen samt ihrem Aufbau), damit sich die Stunden nicht überschneiden. ctx = seriesContext(…) aus shared/series.js.
export function seriesBlock(ctx, mode = 'create') {
  if (!ctx || !Array.isArray(ctx.topics) || !ctx.topics.length) return '';
  const one = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const lines = ctx.topics.flatMap((t) => {
    const tag = t.current ? 'DIESES THEMA' : t.alt ? `zur Wahl statt dieses Themas, ${t.lesson ? 'Lektion vorhanden' : 'geplant'} – nicht voraussetzen` : t.row < ctx.row ? (t.lesson ? 'davor, Lektion vorhanden' : 'davor, geplant') : (t.lesson ? 'danach, Lektion vorhanden' : 'danach, geplant');
    const head = `${t.current ? '→ ' : ''}${t.nr}. [${tag}] ${one(t.title, 90)}${t.note ? ` – ${one(t.note, 160)}` : ''}${t.scope ? ` | Inhalte: ${one(t.scope, 300)}` : ''}`;
    return t.outline && t.outline.length && !t.current ? [head, `     Aufbau der vorhandenen Lektion: ${t.outline.map((x, i) => `(${i + 1}) ${one(x, 160)}`).join(' ')}`] : [head];
  });
  const rules = mode === 'revise'
    ? ['Die Lektion bleibt bei ihrem Thema in der Serie. Ergänze nichts, was laut Liste in ein anderes Thema gehört.',
      'Verlangt der Änderungswunsch, Überschneidungen zu entfernen: Kürze oder entferne Folien, deren Inhalt ein anderes Thema der Serie behandelt. Was frühere Themen behandeln, darf als kurze Wiederholung zum Einstieg bleiben (höchstens eine Folie); was spätere Themen behandeln, entfällt bis auf einen Ausblick in einem Satz.',
      'Verwende dieselben Fachbegriffe und Schreibweisen wie die vorhandenen Lektionen der Serie.']
    : ['Behandle NUR die Inhalte dieses Themas. Die Stunde ist ein Teil der Serie, kein Überblick über das ganze Gebiet.',
      'Inhalte früherer Themen gelten als bekannt: höchstens eine kurze Wiederholung zum Einstieg (eine Folie, z. B. eine Frage oder Umfrage), aber nicht neu erklären.',
      'Inhalte späterer Themen nicht vorwegnehmen; ein Ausblick in einem Satz am Ende ist erlaubt.',
      'Verwende dieselben Fachbegriffe und Schreibweisen wie die vorhandenen Lektionen der Serie. Wiederhole deren Beispiele, Aufgaben und Quizfragen nicht.'];
  return ['THEMENSERIE:', `Diese Stunde ist Thema ${ctx.index} von ${ctx.total} der Themenserie „${one(ctx.title, 90)}“${ctx.description ? ` (${one(ctx.description, 400)})` : ''}. Die Themen in der Reihenfolge des Unterrichts:`,
    ...lines, '', 'So fügt sich die Stunde in die Serie:', ...rules.map((r, i) => `${i + 1}. ${r}`)].join('\n');
}

// Kurzbeschreibung eines Typs mit allen Feldern (id/section ergänzt die App)
export function typeDoc(t) {
  const lines = t.fields.map((f) => `    "${f.key}": ${describeField(f)}${f.required ? ' – Pflicht' : ''}`);
  return `- "${t.type}" – ${t.label}: ${t.desc}\n${lines.join('\n')}`;
}

const pickTypes = (types) => {
  const list = (types && types.length ? types : DEFAULT_TYPES).filter((t) => TYPES[t]);
  if (!list.includes('title')) list.unshift('title');
  if (list.includes('leaderboard') && !list.includes('quiz')) list.splice(list.indexOf('leaderboard'), 1);
  return list;
};

// Beispiel: die Muster-Folien der gewählten Typen (zeigen die Form, nicht den Inhalt)
export function exampleLesson(types, videos = []) {
  const list = pickTypes(types);
  // Mit vorgegebenen Videos steht im Beispiel gleich die richtige Adresse statt eines Platzhalters
  // … ohne vorgegebene Videos zeigt es einen Platzhalter (ohne Adresse, mit „search“)
  const slides = list.map((t, i) => ({ type: t, section: i < 2 ? 'Einstieg' : 'Erarbeitung', ...stripType(TYPES[t].sample), ...(t === 'video' ? (videos[0] ? { url: videos[0].url } : { url: undefined, search: 'Der Wasserkreislauf – Erklärfilm für Kinder' }) : {}) }));
  return {
    format: FORMAT, version: VERSION, title: 'Wasser im Alltag', subject: 'Biologie', grade: '6. Schulstufe', description: 'Die Klasse untersucht, wofür wir im Alltag Wasser verbrauchen. Danach können die Schüler:innen ihren Verbrauch einschätzen und Sparmöglichkeiten nennen.',
    sections: [{ name: 'Einstieg', color: 'indigo', icon: 'compass' }, { name: 'Erarbeitung', color: 'teal', icon: 'book' }],
    slides,
  };
}
const stripType = (s) => { const { type, ...rest } = s; return rest; };

// Umfang der Lektion: genaue Zahl, Bereich (von–bis) oder offen (die KI entscheidet nach Bedarf)
export function scopeOf({ count = 12, countMode = 'exact', countMin, countMax } = {}) {
  const lim = (v, d) => Math.max(3, Math.min(MAX_SLIDES, Math.round(+v) || d));
  if (countMode === 'open') return { mode: 'open', short: `so viele Folien, wie das Thema sinnvoll braucht (höchstens ${MAX_SLIDES})`, rule: `Wähle die Anzahl der Folien passend zum Thema und zu einer Unterrichtsstunde – höchstens ${MAX_SLIDES} Folien.` };
  if (countMode === 'range') {
    let a = lim(countMin, 8), b = lim(countMax, 15);
    if (a > b) [a, b] = [b, a];
    if (a !== b) return { mode: 'range', min: a, max: b, short: `mindestens ${a} und höchstens ${b} Folien`, rule: `Mindestens ${a} und höchstens ${b} Folien.` };
    count = a;
  }
  const n = lim(count, 12);
  return { mode: 'exact', n, short: `genau ${n} Folien`, rule: `Genau ${n} Folien.` };
}

const RULES = (scope) => [
  'Antworte mit genau EINEM JSON-Codeblock (```json … ```). Davor oder danach höchstens ein kurzer Satz.',
  'Gültiges JSON: doppelte Anführungszeichen für Schlüssel und Texte, keine Kommentare, kein Komma nach dem letzten Eintrag.',
  'Keine Auslassungen wie „…“, „usw.“ oder „weitere Folien“: schreibe jede Folie vollständig aus.',
  'Anführungszeichen innerhalb von Texten nur als „…“ (deutsche Anführungszeichen), niemals als ".',
  scope ? scope.rule : `Höchstens ${MAX_SLIDES} Folien.`,
  'Halte die angegebenen Längen ein (max. Zeichen bzw. Einträge). Kurze, klare Sätze, die man am Beamer gut lesen kann.',
  'Erfinde keine Zahlen, Statistiken, Zitate oder Quellen. Kennst du keine sicheren echten Daten, verwende plausible Beispielwerte und schreibe als Quelle genau "Beispieldaten (fiktiv)".',
  'Gliedere die Stunde in 2–5 Abschnitte („sections“) mit kurzen Namen. Jede Folie nennt in "section" den Namen ihres Abschnitts.',
  'Abwechslung: Inhaltsfolien, Aufgaben mit Selbstkontrolle und Live-Folien (Umfrage, Wortwolke, Skala, offene Antworten, Quiz) sinnvoll mischen. Schüler:innen werden geduzt.',
  'Lösungen stehen direkt in den Feldern ("correct": true/false, Kategorien mit ihren Begriffen, [[Lücken]]). Keine Nummern oder Indizes für Antworten verwenden.',
  'Hör- und Videobeispiele (z. B. ein Musikstück, ein Lied, ein Filmausschnitt): Planst du eines ein, bekommt es an dieser Stelle eine eigene Folie vom Typ "video" – nicht nur eine Erwähnung in einem Text, einer Aufgabe oder den Notizen. Ist dafür keine Adresse vorgegeben, lass "url" weg und nenne in "search" genau, was zu hören oder zu sehen sein soll (Werk und Komponist:in bzw. Interpret:in oder Titel des Films, z. B. „Kanon in D – Johann Pachelbel“); in "tasks" stehen die Hör- bzw. Beobachtungsaufträge. Erfinde niemals eine Adresse.',
];

// Merkblatt für Schüler:innen (zum Einkleben ins Heft) – Teil der Lektion, Feld "handout"
const HANDOUT_DOC = [
  'MERKBLATT FÜR DIE SCHÜLER:INNEN ("handout", gehört zur Lektion – neben "slides"):',
  '  "handout": { "title": Überschrift (max. 90 Zeichen), "intro": ein bis zwei Sätze (max. 300 Zeichen), "blocks": [ 3–6 Blöcke ] }',
  '  Block-Arten ("kind"):',
  '    { "kind": "memo", "text": Merksatz (max. 320 Zeichen) }  – der wichtigste Satz der Stunde, hervorgehoben',
  '    { "kind": "text", "heading": Überschrift, "text": kurzer Absatz (max. 600 Zeichen) }',
  '    { "kind": "list", "heading": Überschrift, "items": [ 2–8 Stichpunkte ] }',
  '    { "kind": "terms", "heading": Überschrift, "items": [ { "term": Begriff, "text": Erklärung } ] }  – Fachbegriffe',
  '  Jeder Block darf "slide" tragen: die Nummer der Folie (1 = erste Folie), zu der er gehört – ihr Bild oder Diagramm erscheint dann neben dem Block.',
  '  **Wort** setzt ein Wort fett.',
];
const HANDOUT_RULE = 'Schreibe zusätzlich das Merkblatt ("handout"): Es fasst das Wichtigste der Stunde für die Schüler:innen zusammen und wird ins Heft geklebt. In ihrer Sprache (du-Form, kurze Sätze), nur gesichertes Wissen der Stunde – keine Aufgaben, keine Fragen, keine Lösungswörter aus Lückentexten als Rätsel. Mindestens ein Merksatz ("memo"). So knapp, dass es auf eine A5-Seite passt: insgesamt höchstens 900 Zeichen.';

function formatBlock(list, handout = false) {
  return [
    'FORMAT DER ANTWORT:',
    `{ "format": "${FORMAT}", "version": ${VERSION}, "title": Text (max. 90 Zeichen), "subject": Text, "grade": Text,`,
    '  "description": Zusammenfassung für die Übersicht der Lehrkraft – PFLICHT: genau zwei kurze Sätze (zusammen höchstens 220 Zeichen). Worum geht es in der Stunde, und was können die Schüler:innen danach?',
    `  "theme": Design, einer von ${THEMES.map((t) => `"${t.value}" (${t.label})`).join(', ')},`,
    `  "sections": [ { "name": Text (max. 40 Zeichen), "color": einer von ${COLOR_NAMES.map((c) => `"${c}"`).join(', ')}, "icon": einer von ${ICON_NAMES.map((c) => `"${c}"`).join(', ')} } ],`,
    '  "slides": [ { "type": Folientyp, "section": Name des Abschnitts, "graphic": optional (siehe GRAFIKEN), …Felder des Folientyps… } ] }',
    '',
    'GRAFIKEN (optional und sparsam, z. B. auf Titel-, Info- und Arbeitsauftrags-Folien):',
    `  "graphic": { "src": "lib:NAME" oder "icon:NAME", "pos": ${GRAPHIC_POS.map((p) => `"${p.value}"`).join('|')}, "size": "s"|"m"|"l" }`,
    `  Illustrationen (NAME): ${LIBRARY.map((g) => `${g.name} (${g.label})`).join(', ')}`,
    '  Symbole (NAME): dieselben wie bei "icon" der Abschnitte. Auf der Titelfolie ersetzt eine Grafik das Titelbild.',
    '',
    'FOLIENTYPEN UND IHRE FELDER (nur diese Typen verwenden):',
    ...list.map((t) => typeDoc(TYPES[t])),
    ...(handout ? ['', ...HANDOUT_DOC] : []),
  ].join('\n');
}

const EXAMPLE_HANDOUT = { title: 'Wasser im Alltag', intro: 'Wasser brauchen wir jeden Tag – und es ist kostbar.', blocks: [{ kind: 'memo', text: 'Rund **70 %** der Erde sind mit Wasser bedeckt, aber nur ein kleiner Teil ist trinkbar.' }, { kind: 'list', heading: 'So sparst du Wasser', slide: 2, items: ['kurz duschen statt baden', 'Wasserhahn beim Zähneputzen zudrehen'] }] };

// Neue Lektion erstellen
// Die Video-Folie steht immer zur Verfügung: mit vorgegebener Adresse oder als Platzhalter für ein Hör-/Videobeispiel
const withVideo = (types) => [...(types && types.length ? types : DEFAULT_TYPES).filter((t) => t !== 'video'), 'video'];
export function buildPrompt({ topic = '', subject = '', grade = '', count = 12, countMode = 'exact', countMin, countMax, types = [], notes = '', material = null, materialUse = 'buch', videos = [], series = null, handout = true, langs = [] } = {}) {
  const vids = cleanVideos(videos);
  // Mit Arbeitsblatt-Material braucht es Arbeitsaufträge („Zuerst am Arbeitsblatt …“)
  const list = pickTypes(withVideo(material && materialUse !== 'orient' && types.length && !types.includes('task') ? [...types, 'task'] : types, vids)), scope = scopeOf({ count, countMode, countMin, countMax });
  const ex = exampleLesson(list, vids);
  if (handout) ex.handout = EXAMPLE_HANDOUT;
  return [
    'Du bist eine erfahrene Lehrkraft und bereitest eine interaktive Unterrichtsstunde für die App „Plenum“ vor. Die Lehrkraft zeigt die Folien am Beamer, die Klasse macht auf Handys mit (Abstimmungen, Quiz, Aufgaben).',
    '',
    `THEMA: ${topic.trim() || (material ? 'siehe angehängtes Material' : vids.length ? `siehe ${vids.length === 1 ? 'Video' : 'Videos'}` : '(bitte ergänzen)')}`,
    subject.trim() ? `FACH: ${subject.trim()}` : '',
    grade.trim() ? `ZIELGRUPPE / SCHULSTUFE: ${grade.trim()}` : '',
    `UMFANG: ${scope.short}`,
    notes.trim() ? `WÜNSCHE DER LEHRKRAFT: ${notes.trim()}` : '',
    seriesBlock(series),
    materialBlock(material, materialUse),
    videoBlock(vids),
    '',
    'REGELN:',
    ...[...RULES(scope), ...(handout ? [HANDOUT_RULE] : [])].map((r, i) => `${i + 1}. ${r}`),
    '',
    formatBlock(list, handout),
    i18nPromptBlock(langs),
    '',
    'BEISPIEL – zeigt nur die Form. Inhalt und Thema NICHT übernehmen:',
    '```json',
    JSON.stringify(ex),
    '```',
  ].filter((x) => x !== '').join('\n').replace(/\n(THEMENSERIE:|So fügt sich die Stunde in die Serie:|MATERIAL:|VIDEOS:|So nutzt du die Videos:|REGELN:|FORMAT DER ANTWORT:|FASSUNGEN IN WEITEREN SPRACHEN|BEISPIEL)/g, '\n\n$1');
}

// Bestehende Lektion überarbeiten: IDs bleiben erhalten, damit gespeicherte Stände passen und ein Vergleich möglich ist
export function buildRevisePrompt({ lesson, wish = '', types = [], material = null, videos = [], series = null, langs = [] } = {}) {
  const tr = i18nPromptBlock(langs);
  const used = [...new Set(lesson.slides.map((s) => s.type))], vids = cleanVideos(videos);
  const list = pickTypes([...new Set([...used, ...(types.length ? types : DEFAULT_TYPES), 'video'])]);
  const L = { ...lesson };
  delete L.createdAt; delete L.updatedAt; delete L.appVersion; delete L.media; delete L.card; delete L.i18n; // Übersetzungen bleiben ebenfalls in Plenum (sie hängen am deutschen Text); eingebettete Bilder und das Aussehen der Karte bleiben in Plenum
  if (L.handout && Array.isArray(L.handout.blocks)) L.handout = { ...L.handout, blocks: L.handout.blocks.map((b) => { const n = b.slide ? lesson.slides.findIndex((x) => x.id === b.slide) + 1 : 0; const { slide, ...rest } = b; return { ...rest, ...(n ? { slide: n } : {}) }; }) };
  return [
    'Du bist eine erfahrene Lehrkraft. Überarbeite die folgende Unterrichtsstunde für die App „Plenum“ (Folien am Beamer, die Klasse macht auf Handys mit).',
    '',
    `ÄNDERUNGSWUNSCH: ${wish.trim() || (material ? 'Ergänze die Lektion passend zum angehängten Material.' : vids.length ? `Baue ${vids.length === 1 ? 'das Video' : 'die Videos'} in die Lektion ein.` : tr ? 'Lass alle Folien unverändert und ergänze nur die Fassungen in weiteren Sprachen ("i18n").' : 'Verbessere Verständlichkeit und Abwechslung, ohne das Thema zu ändern.')}`,
    ...(series ? ['', seriesBlock(series, 'revise')] : []),
    ...(material ? ['', materialBlock(material, 'buch', 'revise')] : []),
    ...(vids.length ? ['', videoBlock(vids, 'revise')] : []),
    '',
    'REGELN:',
    ...[
      ...RULES(0),
      'Gib die VOLLSTÄNDIGE überarbeitete Lektion zurück, nicht nur die Änderungen.',
      'Das Merkblatt für die Schüler:innen ("handout") gehört zur Lektion: Übernimm es unverändert, außer der Änderungswunsch betrifft es oder der Inhalt der Stunde ändert sich so, dass es nicht mehr stimmt. Verlangt der Wunsch ein Merkblatt und es fehlt, schreibe es neu. In "handout" steht bei "slide" die Nummer der Folie (1 = erste Folie); "graphic"-Angaben der Blöcke unverändert übernehmen.',
      'Fehlt "description" oder passt sie nach der Überarbeitung nicht mehr, schreibe sie neu: genau zwei kurze Sätze für die Übersicht (worum geht es, was können die Schüler:innen danach).',
      'Behalte "id" der Lektion, der Abschnitte und aller Folien, die du übernimmst oder änderst. Neue Folien und Abschnitte bekommen KEINE "id". Entfernte Folien lässt du einfach weg.',
      ...(tr ? ['Die Fassungen in weiteren Sprachen stehen ausschließlich in "i18n" (siehe unten): Lege dafür KEINE zusätzlichen Folien an und schreibe keine Übersetzungen oder vereinfachten Texte in die Folien selbst. Die Fassungen gehören zu den Texten der überarbeiteten Lektion.'] : []),
      'Ändere nur, was der Änderungswunsch verlangt. Vorhandene Quellenangaben, "graphic"-Angaben (auch "media:…") und Video-Adressen ("url") unverändert übernehmen.',
    ].map((r, i) => `${i + 1}. ${r}`),
    '',
    formatBlock(list, true),
    ...(tr ? ['', tr] : []),
    '',
    'AKTUELLE LEKTION:',
    '```json',
    JSON.stringify(L),
    '```',
  ].join('\n').replace(/\n\n+/g, '\n\n');
}

// Vorlage als Datei: leere Lektion mit Anleitung und je einer Musterfolie pro Typ – für Chatbots mit Datei-Upload
export function templateJson({ types = [], count = 12, countMode = 'exact', countMin, countMax, topic = '', material = null, videos = [] } = {}) {
  const vids = cleanVideos(videos), ex = exampleLesson(withVideo(types, vids), vids);
  return {
    _anleitung: `Fülle diese Vorlage für eine Plenum-Unterrichtsstunde${topic ? ` zum Thema „${topic}“` : ''} aus – Umfang: ${scopeOf({ count, countMode, countMin, countMax }).short}. ` +
      (material ? `Richte dich nach den weiteren angehängten Dateien${material.desc ? ` (${String(material.desc).trim()})` : ''}; Aufgaben aus dem Material bekommen eine eigene Folie vom Typ "task". ` : '') +
      (vids.length ? `Baue ${vids.length === 1 ? 'dieses Video' : 'diese Videos'} als Folie vom Typ "video" ein (Adresse unverändert): ${vids.map((v) => v.url).join(', ')}. ` : '') +
      'Ersetze die Musterfolien durch eigene, verwende nur die vorkommenden Folientypen, halte das Format exakt ein und antworte mit einem einzigen JSON-Codeblock. ' +
      'Erfinde keine Zahlen oder Quellen – sonst als Quelle "Beispieldaten (fiktiv)". Anführungszeichen in Texten nur als „…“. Das Feld "_anleitung" weglassen.',
    ...ex,
    title: '', subject: '', grade: '', description: '',
  };
}
