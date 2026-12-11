// Merkblatt für Schüler:innen: das Wichtigste einer Lektion zum Einkleben ins Heft.
// Es gehört zur Lektion (lesson.handout) und besteht aus wenigen Blöcken. Ohne DOM – für Server, Editor und Druck.
//   { title, intro, blocks: [ { kind, heading, text, items, slide, graphic } ] }
//   kind: text (Absatz) | list (Stichpunkte) | memo (Merksatz) | terms (Begriffe: items = [{ term, text }]) | image (Bild)
//   slide: ID der Folie, zu der der Block gehört – ihr Bild oder Diagramm erscheint neben dem Block
//   graphic: { src: 'lib:…' | 'icon:…' | 'media:…', caption } – eigenes Bild des Blocks (bei „image“ das Bild selbst)
import { isObj, asArr, str } from './util.js';
import { LIBRARY_NAMES } from './graphics.js';
import { ICON_NAMES } from './palette.js';
import { gapAlts } from './types/content.js';
import { puzzleOf } from './puzzle.js';

export const HANDOUT_MAX_BLOCKS = 8, HANDOUT_MAX_ITEMS = 8;
export const HANDOUT_KINDS = [
  { value: 'text', label: 'Absatz', icon: 'file' }, { value: 'list', label: 'Stichpunkte', icon: 'list' }, { value: 'memo', label: 'Merksatz', icon: 'bulb' },
  { value: 'terms', label: 'Begriffe', icon: 'book' }, { value: 'image', label: 'Bild', icon: 'eye' },
];
const KIND_SYN = { absatz: 'text', text: 'text', paragraph: 'text', liste: 'list', list: 'list', stichpunkte: 'list', punkte: 'list', aufzaehlung: 'list', aufzählung: 'list',
  merksatz: 'memo', merke: 'memo', memo: 'memo', merkkasten: 'memo', begriffe: 'terms', terms: 'terms', glossar: 'terms', fachbegriffe: 'terms', bild: 'image', image: 'image', grafik: 'image', diagramm: 'image' };
const one = (v, max) => str(v).replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v, max) => str(v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

function graphicOf(g, media) {
  if (typeof g === 'string') g = { src: g };
  if (!isObj(g)) return null;
  let src = str(g.src ?? g.name ?? g.grafik).trim();
  if (LIBRARY_NAMES.includes(src.toLowerCase())) src = `lib:${src.toLowerCase()}`;
  const k = src.indexOf(':'), kind = src.slice(0, k), name = src.slice(k + 1);
  if (!((kind === 'lib' && LIBRARY_NAMES.includes(name)) || (kind === 'icon' && ICON_NAMES.includes(name)) || (kind === 'media' && media && media[name]))) return null;
  const out = { src: `${kind}:${name}` }, cap = one(g.caption ?? g.bildunterschrift, 140);
  if (cap) out.caption = cap;
  return out;
}
// Folienverweis einer KI-Antwort: Nummer (ab 1), ID oder Titel → ID der Folie
// byNumber: Folien in der Zählung der Antwort (übersprungene Folien = Lücke), damit Nummern nicht verrutschen
function slideRef(v, slides, byNumber) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' || /^\d{1,3}$/.test(String(v).trim())) { const s = (byNumber || slides)[+v - 1]; return s ? s.id : ''; }
  const t = String(v).trim(), low = t.toLowerCase();
  const s = slides.find((x) => x.id === t) || slides.find((x) => str(x.title).trim().toLowerCase() === low);
  return s ? s.id : '';
}

// Prüfen und aufräumen. Liefert das Merkblatt oder null (kein Inhalt). r.note(…) für Hinweise beim Import (optional).
export function normHandout(input, { media = {}, slides = [], byNumber = null, r = null } = {}) {
  let h = input;
  if (Array.isArray(h)) h = { blocks: h };
  if (!isObj(h)) return null;
  const note = (t) => { if (r && r.note) r.note(t); };
  const out = { title: one(h.title ?? h.titel ?? h.ueberschrift ?? h['überschrift'], 90), intro: para(h.intro ?? h.einleitung, 300), blocks: [] };
  const raw = asArr(h.blocks ?? h['blöcke'] ?? h.bloecke ?? h.abschnitte);
  for (const b0 of raw) {
    if (out.blocks.length >= HANDOUT_MAX_BLOCKS) { note(`Merkblatt: mehr als ${HANDOUT_MAX_BLOCKS} Blöcke – der Rest wurde weggelassen`); break; }
    const b = typeof b0 === 'string' ? { kind: 'text', text: b0 } : b0;
    if (!isObj(b)) continue;
    let kind = KIND_SYN[str(b.kind ?? b.art ?? b.type).toLowerCase()] || '';
    const items0 = asArr(b.items ?? b.punkte ?? b.begriffe ?? b.liste);
    if (!kind) kind = items0.length ? (items0.some(isObj) ? 'terms' : 'list') : 'text';
    const blk = { kind }, heading = one(b.heading ?? b.ueberschrift ?? b['überschrift'] ?? b.titel ?? b.title, 80);
    if (heading) blk.heading = heading;
    const slide = slideRef(b.slide ?? b.folie, slides, byNumber);
    if (slide) blk.slide = slide;
    const g = graphicOf(b.graphic ?? b.grafik ?? b.bild, media);
    if (g) blk.graphic = g;
    if (kind === 'text' || kind === 'memo') {
      blk.text = para(b.text ?? b.inhalt ?? b.merksatz, kind === 'memo' ? 320 : 600);
      if (!blk.text) continue;
    } else if (kind === 'list') {
      blk.items = items0.map((x) => one(isObj(x) ? [x.term ?? x.begriff ?? x.title, x.text ?? x.erklaerung ?? x['erklärung']].filter(Boolean).join(': ') : x, 200)).filter(Boolean).slice(0, HANDOUT_MAX_ITEMS);
      if (!blk.items.length) continue;
    } else if (kind === 'terms') {
      blk.items = items0.map((x) => {
        if (isObj(x)) return { term: one(x.term ?? x.begriff ?? x.title ?? x.wort, 50), text: one(x.text ?? x.erklaerung ?? x['erklärung'] ?? x.bedeutung, 200) };
        const m = /^(.{1,50}?)\s*[:–—-]\s+(.+)$/.exec(str(x)); // „Begriff: Erklärung“
        return m ? { term: one(m[1], 50), text: one(m[2], 200) } : { term: one(x, 50), text: '' };
      }).filter((x) => x.term).slice(0, HANDOUT_MAX_ITEMS);
      if (!blk.items.length) continue;
    } else if (kind === 'image') {
      const cap = one(b.caption ?? b.bildunterschrift ?? b.text, 140);
      if (cap && blk.graphic && !blk.graphic.caption) blk.graphic.caption = cap;
      else if (cap && !blk.graphic) blk.text = cap; // Unterschrift zum Bild der verknüpften Folie
      if (!blk.graphic && !blk.slide) { note('Merkblatt: Bild-Block ohne Bild – entfernt'); continue; }
    }
    out.blocks.push(blk);
  }
  if (!out.title && !out.intro && !out.blocks.length) return null;
  return out;
}
// IDs eigener Bilder, die das Merkblatt verwendet (damit sie beim Aufräumen der Lektion erhalten bleiben)
export const handoutMedia = (h) => (h && Array.isArray(h.blocks) ? h.blocks.map((b) => b.graphic && b.graphic.src.startsWith('media:') && b.graphic.src.slice(6)).filter(Boolean) : []);
export const hasHandout = (lesson) => !!(lesson && lesson.handout && Array.isArray(lesson.handout.blocks) && lesson.handout.blocks.length);

// Erstentwurf ohne KI: aus Zusammenfassung, Info-Folien, gelösten Lückentexten, Zuordnungen und Richtig/Falsch.
// Er ist als Ausgangspunkt gedacht – die Lehrkraft kürzt und ordnet im Editor.
export function draftHandout(lesson) {
  const blocks = [], add = (b) => { if (blocks.length < HANDOUT_MAX_BLOCKS) blocks.push(b); };
  const slides = lesson.slides || [], first = (text) => str(text).split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
  const sum = slides.find((s) => s.type === 'summary' && (s.items || []).length);
  if (sum) add({ kind: 'terms', heading: sum.title || 'Das Wichtigste', slide: sum.id, items: sum.items.slice(0, HANDOUT_MAX_ITEMS).map((x) => ({ term: one(x.title, 50), text: one(x.text, 200) })) });
  slides.filter((s) => s.type === 'info' && (s.cards || []).length).slice(0, sum ? 2 : 3).forEach((s) => add({ kind: 'list', heading: s.title, slide: s.id, items: s.cards.slice(0, HANDOUT_MAX_ITEMS).map((c) => one(c.title && first(c.text) ? `**${c.title}** – ${first(c.text)}` : c.title || first(c.text), 200)).filter(Boolean) }));
  const gap = slides.find((s) => s.type === 'gap' && gapAlts(s.text).length);
  if (gap) add({ kind: 'text', heading: gap.title, slide: gap.id, text: para(str(gap.text).replace(/\[\[([^\]]+)\]\]/g, (m, a) => `**${a.split('|')[0].trim()}**`), 600) });
  const sort = slides.find((s) => s.type === 'sort' && (s.categories || []).length);
  if (sort) add({ kind: 'terms', heading: sort.question || sort.title, slide: sort.id, items: sort.categories.slice(0, HANDOUT_MAX_ITEMS).map((c) => ({ term: one(c.name, 50), text: one((c.items || []).map((i) => (typeof i === 'string' ? i : i.text)).join(', '), 200) })) });
  const tf = slides.find((s) => s.type === 'truefalse' && (s.items || []).some((i) => i.correct));
  if (tf) add({ kind: 'list', heading: 'Das stimmt', slide: tf.id, items: tf.items.filter((i) => i.correct).slice(0, HANDOUT_MAX_ITEMS).map((i) => one(i.text, 200)) });
  const mc = slides.find((s) => (s.type === 'mc' || s.type === 'quiz') && s.explanation);
  if (mc) add({ kind: 'memo', slide: mc.id, text: para(mc.explanation, 320) });
  return normHandout({ title: lesson.title, intro: '', blocks }, { media: lesson.media || {}, slides }) || { title: one(lesson.title, 90), intro: '', blocks: [] };
}

// Arbeitsblatt: die Aufgaben der Lektion zum Bearbeiten mit Stift – Lückentext (mit Wortkasten), Zuordnen, Richtig/Falsch,
// Multiple Choice und Quizfragen zum Ankreuzen, offene Fragen mit Schreiblinien. Es entsteht aus den Folien (nicht bearbeitbar);
// die Darstellung zeigt es leer oder – als Lösungsblatt – ausgefüllt. Blöcke: wgap | wsort | wtf | wmc | wopen | worder | wmatch | wshort | wpuzzle, mit laufender Nummer „nr“.
export function worksheetOf(lesson) {
  const blocks = [], de = (a, b) => String(a).localeCompare(String(b), 'de', { sensitivity: 'base' });
  // alphabetisch „mischen“ (auf jedem Ausdruck gleich); ergibt das zufällig die Lösung, rückt alles um eins weiter
  const mixedAz = (arr, key) => { const a = [...arr].sort((x, y) => de(key(x), key(y))); return arr.length > 1 && a.every((x, i) => x === arr[i]) ? [...a.slice(1), a[0]] : a; };
  for (const [at, s] of (lesson.slides || []).entries()) {
    const before = blocks.length;
    if (s.type === 'gap' && gapAlts(s.text).length) blocks.push({ kind: 'wgap', heading: s.title, tip: one(s.tip, 240), text: str(s.text), bank: [...gapAlts(s.text).map((a) => a[0]), ...(s.extra || [])].sort(de) });
    else if (s.type === 'sort' && (s.categories || []).length) blocks.push({ kind: 'wsort', heading: s.question || s.title, cats: s.categories.map((c) => ({ name: c.name, items: (c.items || []).map((i) => (typeof i === 'string' ? i : str(i && i.text))) })) });
    else if (s.type === 'truefalse' && (s.items || []).length) blocks.push({ kind: 'wtf', heading: s.question || s.title, labels: (s.labels && s.labels.length === 2 ? s.labels : ['Richtig', 'Falsch']), items: s.items.map((i) => ({ text: i.text, correct: !!i.correct })) });
    else if ((s.type === 'mc' || s.type === 'quiz') && (s.options || []).length) blocks.push({ kind: 'wmc', heading: s.question || s.title, options: s.options.map((o) => ({ text: o.text, correct: !!o.correct })) });
    else if (s.type === 'order' && (s.items || []).length) blocks.push({ kind: 'worder', heading: s.question || s.title, items: mixedAz(s.items.map((text, i) => ({ text, pos: i + 1 })), (x) => x.text) });
    else if (s.type === 'match' && (s.pairs || []).length) blocks.push({ kind: 'wmatch', heading: s.question || s.title, left: s.pairs.map((x) => x.left), right: mixedAz(s.pairs.map((x, i) => ({ text: x.right, i })), (x) => x.text) });
    else if (s.type === 'label' && (s.labels || []).length && s.graphic && s.graphic.src) blocks.push({ kind: 'wlabel', heading: s.question || s.title, image: s.graphic.src, pins: s.labels.map((l) => ({ x: l.x, y: l.y, text: l.text })), bank: s.labels.map((l) => l.text).sort(de) });
    else if (s.type === 'short' && (s.answers || []).length) blocks.push({ kind: 'wshort', heading: s.question || s.title, tip: one(s.hint, 160), answer: s.answers[0] });
    else if (s.type === 'puzzle' && (s.words || []).length) { const pz = puzzleOf(s); if ((pz.cw ? pz.cw.entries : pz.ws.placed).length) blocks.push({ kind: 'wpuzzle', heading: s.question || (pz.ws ? 'Finde die Wörter im Buchstabenfeld.' : 'Löse das Kreuzworträtsel.'), hide: !!s.hide, pz }); }
    else if (s.type === 'open' && (s.question || s.title)) blocks.push({ kind: 'wopen', heading: s.question || s.title });
    if (blocks.length > before) blocks[blocks.length - 1].at = at; // Stelle in der Lektion (für das Merkblatt mit Übungen)
  }
  blocks.forEach((b, i) => { b.nr = i + 1; });
  return { title: one(lesson.title, 90), intro: '', blocks, worksheet: true };
}

// Merkblatt mit Übungen: Merktexte und Aufgaben der Lektion (unausgefüllt) wechseln einander ab – zum Informieren und Wiederholen.
// Jede Aufgabe steht hinter dem Merk-Block, zu dem sie inhaltlich gehört:
//   1. nach gemeinsamen Wörtern (Begriffe aus Frage, Antworten und Lösungen kommen im Block vor; seltene Wörter zählen mehr),
//   2. sonst nach der Stelle in der Lektion (Verweis „slide“ des Blocks: die Aufgabe folgt auf seine Folie),
//   3. sonst beim Block der Aufgabe davor – und ganz ohne Anhaltspunkt gleichmäßig verteilt.
// Die Aufgaben sind in der Reihenfolge des Blatts neu nummeriert; die erste jeder Gruppe trägt „first“ (davor die Trennzeile „Übungen“).
// Ohne Aufgaben bleibt es das Merkblatt.
// draft: Das Merkblatt ist ein Entwurf aus den Folien – Blöcke, die aus Aufgaben-Folien stammen, entfallen (sie würden die Lösungen verraten).
const TASK_TYPES = ['gap', 'sort', 'truefalse', 'mc', 'quiz', 'open', 'order', 'match', 'short', 'puzzle', 'label'];
const STOP = new Set('aber alle allem allen aller alles also andere anderen auch beim bist dann dass dein deine deinem deinen deiner denn dies diese diesem diesen dieser dieses doch dort durch eine einem einen einer eines etwas euch eure fast ganz gibt habe haben hast hier immer jede jedem jeden jeder jedes jetzt kann kein keine keinem keinen keiner mehr meist mich nach nicht noch oder ohne sehr sein seine seinem seinen seiner sich sind soll über unter viel viele vom wann warum was weil welche welchem welchen welcher welches wenn wer werden wie wieder wird wird wurde wurden zum zur zwei zwischen richtig falsch frage aufgabe ordne finde löse bringe verbinde kreuze wähle passt gehört folgende folgenden richtige richtigen stimmt'.split(' '));
// Wörter eines Textes: klein, ohne Füllwörter, grob auf den Wortstamm gekürzt
const stems = (text) => new Set(String(text || '').toLowerCase().replace(/\[\[|\]\]|\*\*/g, ' ').split(/[^a-zäöüß]+/).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.slice(0, 6)));
const flatText = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map(flatText).join(' ') : typeof v === 'object' ? Object.entries(v).filter(([k]) => !['kind', 'slide', 'graphic', 'pz', 'nr', 'at'].includes(k)).map(([, x]) => flatText(x)).join(' ') : '');
const taskText = (t) => `${flatText(t)} ${t.pz ? t.pz.words.map((w) => `${w.word} ${w.clue}`).join(' ') : ''}`;
export function mixedOf(lesson, handout = lesson.handout, { draft = false } = {}) {
  let h = handout || { title: one(lesson.title, 90), intro: '', blocks: [] };
  const slides = lesson.slides || [], tasks = worksheetOf(lesson).blocks;
  if (draft && tasks.length) h = { ...h, blocks: (h.blocks || []).filter((b) => { const s = b.slide && slides.find((x) => x.id === b.slide); return !(s && TASK_TYPES.includes(s.type)); }) };
  const info = h.blocks || [], n = tasks.length, m = info.length;
  const groups = info.map(() => []); // groups[j]: Aufgaben hinter Merk-Block j
  if (m && n) {
    // Stelle der Blöcke in der Lektion (nie rückwärts; ohne Verweis wie der Block davor)
    const ref = info.map((b) => (b.slide ? slides.findIndex((x) => x.id === b.slide) : -1)), hasRef = ref.some((p) => p >= 0);
    let last = -1;
    const pos = ref.map((p) => { if (p > last) last = p; return last; });
    const byPos = (t) => { let j = 0; for (let k = 0; k < m; k++) if (pos[k] <= t.at) j = k; return j; };
    // Wörter der Blöcke; ein Wort, das in vielen Blöcken steht, sagt wenig
    const words = info.map((b) => stems(`${flatText(b)} ${b.slide && slides[ref[info.indexOf(b)]] ? slides[ref[info.indexOf(b)]].title : ''}`)), df = new Map();
    words.forEach((set) => set.forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
    const pick = tasks.map((t) => {
      const tw = stems(taskText(t));
      let best = -1, bs = 0;
      words.forEach((set, j) => { let sc = 0; tw.forEach((w) => { if (set.has(w)) sc += 1 / df.get(w); }); if (hasRef && sc > 0 && byPos(t) === j) sc += 0.25; if (sc > bs + 1e-9) { bs = sc; best = j; } });
      return best;
    });
    const anyWord = pick.some((j) => j >= 0);
    tasks.forEach((t, i) => {
      let j = pick[i];
      if (j < 0) j = hasRef ? byPos(t) : anyWord ? (i > 0 ? pick[i - 1] : pick.find((x) => x >= 0)) : Math.min(m - 1, Math.floor((i * m) / n));
      pick[i] = j; groups[j].push(t);
    });
  }
  let nr = 0;
  const num = (list) => list.map((t, k) => ({ ...t, nr: ++nr, ...(k === 0 ? { first: true } : {}) }));
  const blocks = m ? info.flatMap((b, j) => [b, ...num(groups[j])]) : num(tasks);
  return { title: h.title, intro: h.intro, blocks, mixed: n > 0 };
}
