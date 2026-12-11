// Aufgaben mit Selbstkontrolle (mc, truefalse, sort, order, match, short) und Arbeitsauftrag (task)
import { F, shuffled, fp, okInt, changedAny, changedSlot, timerOf, TIMER_FIELD, isPerm } from './common.js';
import { puzzleOf, puzzleWord, PUZZLE_MIN, PUZZLE_MAX } from '../puzzle.js';

// Multiple Choice: eine richtige Antwort (antippen = abgeben, Antwort ist die Nummer) oder mehrere richtige
// (auswählen und prüfen, Antwort ist die Liste der gewählten Nummern – richtig ist nur genau die richtige Auswahl).
export const mcRight = (s) => s.options.map((o, i) => (o.correct ? i : -1)).filter((i) => i >= 0);
export const mcMulti = (s) => mcRight(s).length > 1;
export const mcOk = (s, v) => { const r = mcRight(s); return Array.isArray(v) ? v.length === r.length && r.every((i) => v.includes(i)) : r.includes(v); };
export const mc = {
  type: 'mc', label: 'Multiple Choice', icon: 'vote', group: 'Aufgaben', selfCheck: true, live: true,
  desc: 'Frage mit 2–6 Antworten; eine oder mehrere sind richtig ("correct": true). Bei mehreren richtigen wählt die Klasse alle passenden aus und prüft dann. Sofort Rückmeldung; vorne gibt es eine Auswertung. Optional mit Diagramm daneben.',
  fields: [F.title, F.question, { key: 'options', kind: 'choices', label: 'Antworten', min: 2, max: 6, correct: 'any', itemMax: 140 },
    F.explanation, F.chart, F.source, F.notes],
  sample: { type: 'mc', title: 'Wasser-Quiz', question: 'Wie viel Prozent der Erde sind mit Wasser bedeckt?', options: [{ text: 'etwa 30 %', correct: false }, { text: 'etwa 70 %', correct: true }, { text: 'etwa 90 %', correct: false }], explanation: 'Rund 71 % der Erdoberfläche sind von Wasser bedeckt.' },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, options: s.options.map((o) => o.text), correct: s.options.findIndex((o) => o.correct), right: mcRight(s), multi: mcMulti(s), explanation: s.explanation, chart: s.chart, source: s.source, mine: ctx.mine ?? null }),
  accept(s, d) {
    if (!mcMulti(s)) return d && okInt(d.choice, 0, s.options.length - 1) ? d.choice : null;
    const c = d && Array.isArray(d.choices) && d.choices.length <= 24 && d.choices.every((i) => okInt(i, 0, s.options.length - 1)) ? [...new Set(d.choices)].sort((a, b) => a - b) : [];
    return c.length ? c : null;
  },
  aggregate(s, subs) {
    const v = Object.values(subs), counts = {};
    v.forEach((c) => (Array.isArray(c) ? c : [c]).forEach((i) => { counts[i] = (counts[i] || 0) + 1; }));
    return { counts, n: v.length, done: v.length, ok: v.filter((c) => mcOk(s, c)).length, total: v.length };
  },
  changes: changedAny,
  fingerprint: (s) => fp(s.options),
};

export const truefalse = {
  type: 'truefalse', label: 'Richtig / Falsch', icon: 'check', group: 'Aufgaben', selfCheck: true, live: true,
  desc: '2–8 Aussagen, die die Klasse als richtig oder falsch beurteilt (eigene Beschriftungen möglich, z. B. „fehlerlos“/„Fehler“). Je Aussage eine kurze Begründung.',
  fields: [F.title, F.question,
    { key: 'labels', kind: 'strlist', label: 'Beschriftung der zwei Knöpfe', max: 2, itemMax: 20, optional: true },
    { key: 'items', kind: 'objlist', label: 'Aussagen', min: 2, max: 8, fields: [
      { key: 'text', kind: 'textarea', label: 'Aussage', max: 220, required: true },
      { key: 'correct', kind: 'bool', label: 'Aussage stimmt', default: false },
      { key: 'explanation', kind: 'textarea', label: 'Begründung', max: 240, optional: true }] },
    F.chart, F.source, F.notes],
  sample: { type: 'truefalse', title: 'Stimmt das?', question: 'Richtig oder falsch?', items: [{ text: 'Wasser kocht auf Meereshöhe bei 100 °C.', correct: true, explanation: 'Bei normalem Luftdruck stimmt das.' }, { text: 'Eis ist schwerer als Wasser.', correct: false, explanation: 'Eis schwimmt, weil es leichter ist.' }] },
  repair(s) { if (s.labels && s.labels.length !== 2) delete s.labels; },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, labels: s.labels || ['Richtig', 'Falsch'], items: s.items, chart: s.chart, source: s.source, mine: ctx.mine ?? null }),
  accept(s, d) {
    if (!d || !Array.isArray(d.answers) || d.answers.length !== s.items.length) return null;
    return d.answers.every((a) => a === true || a === false || a === null) ? d.answers.slice() : null;
  },
  aggregate(s, subs) {
    const items = s.items.map(() => ({ right: 0, wrong: 0, n: 0 }));
    let students = 0, done = 0, ok = 0, total = 0;
    for (const a of Object.values(subs)) {
      let any = false;
      a.forEach((v, i) => { if (v === null) return; any = true; items[i].n++; v === s.items[i].correct ? items[i].right++ : items[i].wrong++; });
      if (any) students++;
      if (a.every((v) => v !== null)) { done++; total += a.length; ok += a.filter((v, i) => v === s.items[i].correct).length; }
    }
    return { items, students, done, ok, total };
  },
  changes: changedSlot,
  fingerprint: (s) => fp(s.items.map((i) => [i.text, i.correct])),
};

const flat = (s) => s.categories.flatMap((c, ci) => c.items.map((text) => ({ text, cat: ci })));

export const sort = {
  type: 'sort', label: 'Zuordnen', icon: 'puzzle', group: 'Aufgaben', selfCheck: true, live: true,
  desc: 'Begriffe 2–4 Kategorien zuordnen. Die Kategorien enthalten ihre richtigen Begriffe; die App mischt sie für die Klasse.',
  fields: [F.title, F.question,
    { key: 'categories', kind: 'objlist', label: 'Kategorien', min: 2, max: 4, fields: [
      { key: 'name', kind: 'text', label: 'Kategorie', max: 40, required: true },
      { key: 'items', kind: 'strlist', label: 'Begriffe dieser Kategorie', min: 1, max: 8, itemMax: 90 }] },
    F.source, F.notes],
  sample: { type: 'sort', title: 'Zuordnen', question: 'Fest, flüssig oder gasförmig?', categories: [{ name: 'fest', items: ['Eis', 'Schnee'] }, { name: 'flüssig', items: ['Regen'] }, { name: 'gasförmig', items: ['Wasserdampf'] }] },
  repair(s, r, p) { if (flat(s).length > 14) r.note(`${p}: viele Begriffe – eventuell schwer lesbar`); },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, categories: s.categories.map((c) => c.name),
    items: shuffled(flat(s).map((it, i) => ({ i, text: it.text, cat: it.cat })), (ctx.cid || '') + s.id), source: s.source, mine: ctx.mine ?? null }),
  accept(s, d) {
    const n = flat(s).length;
    if (!d || !Array.isArray(d.answers) || d.answers.length !== n) return null;
    return d.answers.every((a) => a === null || okInt(a, 0, s.categories.length - 1)) ? d.answers.slice() : null;
  },
  aggregate(s, subs) {
    const fl = flat(s), items = fl.map((it) => ({ c: {}, n: 0, cat: it.cat }));
    let students = 0, done = 0, ok = 0, total = 0;
    for (const a of Object.values(subs)) {
      let any = false;
      a.forEach((v, i) => { if (v === null) return; any = true; items[i].n++; items[i].c[v] = (items[i].c[v] || 0) + 1; });
      if (any) students++;
      if (a.every((v) => v !== null)) { done++; total += a.length; ok += a.filter((v, i) => v === fl[i].cat).length; }
    }
    return { items, students, done, ok, total };
  },
  changes: changedSlot,
  fingerprint: (s) => fp(s.categories),
};

// ---------- Reihenfolge, Paare verbinden, Kurzantwort ----------
// Mischen, ohne dass zufällig die richtige Reihenfolge herauskommt
export function mixed(arr, seed) {
  const a = shuffled(arr, seed);
  return arr.length > 1 && a.every((x, i) => x === arr[i]) ? [...a.slice(1), a[0]] : a;
}
// Antwort = Anordnung [Index …]; richtig ist jede Stelle i mit v[i] === i
function permAgg(n, subs) {
  const items = Array.from({ length: n }, () => ({ right: 0, n: 0 }));
  let students = 0, ok = 0, total = 0;
  for (const v of Object.values(subs)) {
    if (!isPerm(v, n)) continue;
    students++; total += n;
    v.forEach((x, i) => { items[i].n++; if (x === i) { items[i].right++; ok++; } });
  }
  return { items, students, done: students, ok, total };
}

export const order = {
  type: 'order', label: 'Reihenfolge', icon: 'list', group: 'Aufgaben', selfCheck: true, live: true,
  desc: '3–8 Einträge (Schritte, Ereignisse, Sätze) in die richtige Reihenfolge bringen. "items" steht in der RICHTIGEN Reihenfolge; die App mischt sie für die Klasse. Passt zu Abläufen, Versuchsschritten, Größenvergleichen. Mit "timeline": true erscheint die Aufgabe als Zeitstrahl (z. B. Geschichte); "dates" nennt dann je Eintrag die Beschriftung der Stelle (Jahreszahl, Epoche), in derselben Reihenfolge wie "items".',
  fields: [F.title, F.question,
    { key: 'items', kind: 'strlist', label: 'Einträge in der richtigen Reihenfolge', min: 3, max: 8, itemMax: 120 },
    { key: 'timeline', kind: 'bool', label: 'Als Zeitstrahl darstellen', default: false },
    { key: 'dates', kind: 'strlist', label: 'Zeitstrahl: Beschriftung je Stelle (z. B. Jahreszahlen – in derselben Reihenfolge wie die Einträge)', max: 8, itemMax: 24, optional: true },
    F.explanation, F.source, F.notes],
  sample: { type: 'order', title: 'Der Weg des Wassers', question: 'Bringe die Schritte in die richtige Reihenfolge.', items: ['Die Sonne erwärmt das Wasser.', 'Das Wasser verdunstet.', 'Es bilden sich Wolken.', 'Es regnet.'], explanation: 'Wärme lässt Wasser verdunsten; in der Höhe kühlt der Dampf ab und wird zu Tropfen.' },
  repair(s, r, p) { if (s.dates && s.dates.length !== s.items.length) { r.note(`${p}: Die Beschriftungen des Zeitstrahls passen nicht zur Anzahl der Einträge – entfernt`); delete s.dates; } if (!s.timeline) delete s.dates; },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, items: mixed(s.items.map((text, i) => ({ i, text })), (ctx.cid || '') + s.id), timeline: !!s.timeline, dates: s.dates || null, explanation: s.explanation, source: s.source, mine: ctx.mine ?? null }),
  accept: (s, d) => (d && isPerm(d.order, s.items.length) ? d.order.slice() : null),
  aggregate: (s, subs) => permAgg(s.items.length, subs),
  fingerprint: (s) => fp(s.items),
};

export const match = {
  type: 'match', label: 'Paare verbinden', icon: 'link', group: 'Aufgaben', selfCheck: true, live: true,
  desc: '3–8 Paare, die zusammengehören (Begriff – Erklärung, Vokabel – Übersetzung, Werk – Komponist, Rechnung – Ergebnis). Jedes "right" darf nur zu einem "left" passen; die App mischt die rechte Seite.',
  fields: [F.title, F.question,
    { key: 'pairs', kind: 'objlist', label: 'Paare', min: 3, max: 8, fields: [
      { key: 'left', kind: 'text', label: 'Links', max: 60, required: true },
      { key: 'right', kind: 'text', label: 'Rechts (gehört dazu)', max: 120, required: true }] },
    F.source, F.notes],
  sample: { type: 'match', title: 'Was gehört zusammen?', question: 'Verbinde jeden Begriff mit seiner Erklärung.', pairs: [{ left: 'Verdunstung', right: 'Wasser wird zu Dampf' }, { left: 'Kondensation', right: 'Dampf wird zu Tropfen' }, { left: 'Niederschlag', right: 'Regen, Schnee oder Hagel' }] },
  repair(s, r, p) { const seen = new Set(); for (const x of s.pairs) { const k = String(x.right).trim().toLowerCase(); if (seen.has(k)) r.note(`${p}: „${x.right}“ steht rechts mehrfach – die Paare sind dann nicht eindeutig`); seen.add(k); } },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, left: s.pairs.map((x) => x.left), right: mixed(s.pairs.map((x, i) => ({ i, text: x.right })), (ctx.cid || '') + s.id), source: s.source, mine: ctx.mine ?? null }),
  accept: (s, d) => (d && isPerm(d.answers, s.pairs.length) ? d.answers.slice() : null),
  aggregate: (s, subs) => permAgg(s.pairs.length, subs),
  fingerprint: (s) => fp(s.pairs),
};

// ---------- Bild beschriften ----------
// Das Bild ist die Grafik der Folie (graphic); darauf liegen nummerierte Punkte. Antwort wie bei „Paare verbinden“:
// answers[Punkt] = Nummer des gewählten Begriffs; richtig ist answers[i] === i.
export const label = {
  type: 'label', label: 'Bild beschriften', icon: 'pin', group: 'Aufgaben', selfCheck: true, live: true, ownGraphic: true,
  desc: 'Ein Bild (Abbildung, Karte, Skizze, Foto) mit 2–12 nummerierten Punkten; die Klasse ordnet jedem Punkt den richtigen Begriff zu. "labels": die Begriffe ({"text": …}). Bild und Position der Punkte legt die Lehrkraft im Editor fest – die Folie ist bis dahin ein Platzhalter. Nur verwenden, wenn die Lehrkraft ein passendes Bild hat oder sucht.',
  fields: [F.title, F.question,
    { key: 'labels', kind: 'pins', label: 'Begriffe und ihre Punkte im Bild', min: 2, max: 12, itemMax: 40 },
    F.source, F.notes],
  sample: { type: 'label', title: 'Der Wasserkreislauf im Bild', question: 'Ordne die Begriffe den Punkten im Bild zu.', labels: [{ text: 'Verdunstung', x: 30, y: 62 }, { text: 'Wolken', x: 55, y: 20 }, { text: 'Niederschlag', x: 78, y: 45 }] },
  fresh: { title: 'Bild beschriften', question: 'Ordne die Begriffe den Punkten im Bild zu.', labels: [{ text: 'Begriff 1', x: 35, y: 45 }, { text: 'Begriff 2', x: 65, y: 55 }] },
  todo: (s) => (!s.graphic || !s.graphic.src ? 'Bild fehlt' : ''),
  repair(s, r, p) { if (!s.graphic || !s.graphic.src) r.note(`${p}: Platzhalter für „Bild beschriften“ – bitte im Editor ein Bild wählen und die Punkte setzen`); },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, pins: s.labels.map((l) => ({ x: l.x, y: l.y })), words: mixed(s.labels.map((l, i) => ({ i, text: l.text })), (ctx.cid || '') + s.id), source: s.source, mine: ctx.mine ?? null }),
  accept: (s, d) => (d && isPerm(d.answers, s.labels.length) ? d.answers.slice() : null),
  aggregate: (s, subs) => permAgg(s.labels.length, subs),
  fingerprint: (s) => fp(s.labels.map((l) => l.text)),
};

// Kurzantwort vergleichen: Groß-/Kleinschreibung, Leerzeichen, Schlusspunkt und Komma/Punkt in Zahlen sind egal
const shortNorm = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/(\d),(\d)/g, '$1.$2').replace(/[.!?]+$/, '').trim();
export const shortOk = (s, text) => { const t = shortNorm(text); return !!t && (s.answers || []).some((a) => shortNorm(a) === t); };
export const short = {
  type: 'short', label: 'Kurzantwort', icon: 'target', group: 'Aufgaben', selfCheck: true, live: true,
  desc: 'Frage mit einer eindeutigen kurzen Antwort (ein Wort, eine Zahl, ein Rechenergebnis), die die Klasse eintippt. "answers": alle gültigen Schreibweisen, die erste ist die Musterlösung (z. B. ["71 %", "71", "71 Prozent"]). Groß-/Kleinschreibung ist egal. Nicht für Sätze oder Meinungen.',
  fields: [F.title, F.question,
    { key: 'answers', kind: 'strlist', label: 'Gültige Antworten (die erste ist die Musterlösung)', min: 1, max: 5, itemMax: 60 },
    F.hint, F.explanation, F.chart, F.source, F.notes],
  sample: { type: 'short', title: 'Kurz gefragt', question: 'Bei wie viel Grad Celsius kocht Wasser auf Meereshöhe?', answers: ['100', '100 °C', '100 Grad'], explanation: 'Bei normalem Luftdruck siedet Wasser bei 100 °C.' },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, hint: s.hint, answers: s.answers, explanation: s.explanation, chart: s.chart, source: s.source, mine: ctx.mine ?? null }),
  accept(s, d) { const t = d && typeof d.text === 'string' ? d.text.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; return t || null; },
  aggregate(s, subs) {
    const v = Object.values(subs).filter((x) => typeof x === 'string'), wrong = new Map(); // Map: die Texte kommen von Geräten („__proto__“ darf kein Schlüssel eines Objekts werden)
    let ok = 0;
    for (const t of v) { if (shortOk(s, t)) ok++; else { const k = shortNorm(t), e = wrong.get(k) || { text: t, n: 0 }; e.n++; wrong.set(k, e); } }
    return { n: v.length, students: v.length, done: v.length, ok, total: v.length, wrong: [...wrong.values()].sort((a, b) => b.n - a.n).slice(0, 6) };
  },
  fingerprint: (s) => fp(s.answers),
};

// ---------- Rätsel: Kreuzworträtsel oder Wortsuche ----------
// Wörter, die im Gitter liegen (Index in s.words) – nur sie zählen
export const puzzleActive = (s) => { const p = puzzleOf(s); return (p.cw ? p.cw.entries : p.ws.placed).map((e) => e.i).sort((a, b) => a - b); };
export const puzzle = {
  type: 'puzzle', label: 'Rätsel', icon: 'hash', group: 'Aufgaben', selfCheck: true, live: true,
  desc: 'Kreuzworträtsel ("variant": "crossword") oder Wortsuche ("variant": "wordsearch") aus 4–12 Fachbegriffen der Stunde – gut zur Wiederholung am Ende. "word": genau EIN Wort mit 2–14 Buchstaben, ohne Leerzeichen und Bindestrich. "clue": kurze Umschreibung, die das Wort nicht nennt (beim Kreuzworträtsel Pflicht). Das Gitter baut Plenum selbst; für ein Kreuzworträtsel Wörter wählen, die Buchstaben gemeinsam haben.',
  fields: [F.title, F.questionOpt,
    { key: 'variant', kind: 'select', label: 'Art', options: [{ value: 'crossword', label: 'Kreuzworträtsel' }, { value: 'wordsearch', label: 'Wortsuche' }], default: 'crossword' },
    { key: 'words', kind: 'objlist', label: 'Wörter', min: 3, max: 12, fields: [
      { key: 'word', kind: 'text', label: 'Wort (ein Wort, 2–14 Buchstaben)', max: 24, required: true },
      { key: 'clue', kind: 'text', label: 'Hinweis (Umschreibung)', max: 120, optional: true }] },
    { key: 'hide', kind: 'bool', label: 'Wortsuche: nur die Hinweise zeigen, nicht die Wörter (schwerer)', default: false },
    F.source, F.notes],
  sample: { type: 'puzzle', title: 'Rätsel zum Schluss', variant: 'crossword', words: [{ word: 'Verdunstung', clue: 'Wasser wird zu unsichtbarem Dampf' }, { word: 'Wolke', clue: 'Viele kleine Tropfen am Himmel' }, { word: 'Regen', clue: 'Fällt in Tropfen vom Himmel' }, { word: 'Sonne', clue: 'Sie liefert die Wärme für den Kreislauf' }, { word: 'Quelle', clue: 'Hier tritt Grundwasser aus dem Boden' }] },
  repair(s, r, p) {
    const seen = new Set();
    s.words = s.words.filter((x) => {
      const w = puzzleWord(x.word);
      if (w.length < PUZZLE_MIN || w.length > PUZZLE_MAX) { r.note(`${p}: „${x.word}“ passt nicht ins Rätsel (ein Wort mit ${PUZZLE_MIN}–${PUZZLE_MAX} Buchstaben) – entfernt`); return false; }
      if (seen.has(w)) { r.note(`${p}: „${x.word}“ steht doppelt im Rätsel – einmal entfernt`); return false; }
      seen.add(w); return true;
    });
    if (s.variant === 'crossword') {
      const none = s.words.filter((x) => !String(x.clue || '').trim());
      if (none.length) r.error(`${p}: Kreuzworträtsel – Hinweis fehlt bei ${none.map((x) => `„${x.word}“`).join(', ')}`);
      // Wörter ohne gemeinsamen Buchstaben lassen sich nicht einfügen: entfernen, bis das Gitter aufgeht
      for (let k = 0; k < 6; k++) {
        const skip = puzzleOf(s).cw.skipped;
        if (!skip.length) break;
        r.note(`${p}: ${skip.map((i) => `„${s.words[i].word}“`).join(', ')} ließ sich nicht ins Kreuzworträtsel einfügen (kein gemeinsamer Buchstabe) – entfernt`);
        s.words = s.words.filter((_, i) => !skip.includes(i));
      }
    } else if (s.hide && s.words.some((x) => !String(x.clue || '').trim())) { s.hide = false; r.note(`${p}: Wortsuche – nicht jedes Wort hat einen Hinweis, deshalb werden die Wörter gezeigt`); }
    if (s.words.length < 3) r.error(`${p}: Rätsel braucht mindestens drei passende Wörter`);
  },
  toStudent: (s, ctx) => ({ title: s.title, question: s.question, variant: s.variant, hide: !!s.hide, pz: puzzleOf(s), source: s.source, mine: ctx.mine ?? null }),
  // Antwort: je Wort das gefundene Wort (in Großbuchstaben) oder null
  accept(s, d) {
    if (!d || !Array.isArray(d.answers) || d.answers.length !== s.words.length) return null;
    return d.answers.map((a) => (typeof a === 'string' ? puzzleWord(a).slice(0, PUZZLE_MAX) || null : null));
  },
  aggregate(s, subs) {
    const act = puzzleActive(s), words = s.words.map((x) => puzzleWord(x.word)), items = s.words.map(() => ({ right: 0, n: 0 }));
    let students = 0, done = 0, ok = 0, total = 0;
    for (const v of Object.values(subs)) {
      if (!Array.isArray(v)) continue;
      const got = act.filter((i) => v[i] === words[i]);
      if (!got.length) continue;
      students++; total += act.length; ok += got.length;
      act.forEach((i) => { items[i].n++; if (v[i] === words[i]) items[i].right++; });
      if (got.length === act.length) done++;
    }
    return { items, students, done, ok, total };
  },
  fingerprint: (s) => fp(s.variant, s.words.map((x) => x.word)),
};

export const task = {
  type: 'task', label: 'Arbeitsauftrag', icon: 'notebook', group: 'Aufgaben', live: true,
  desc: 'Auftrag, der außerhalb der App erledigt wird (z. B. im Buch oder Heft): bis zu 4 Teilaufträge mit Kennung, Seite, Sozialform. Die Klasse tippt „Ich bin fertig“, vorne sieht man, wie viele fertig sind.',
  fields: [F.title, { key: 'pages', kind: 'text', label: 'Material / Seiten (z. B. „Buch S. 41–42“)', max: 40, optional: true },
    { key: 'tasks', kind: 'objlist', label: 'Teilaufträge', min: 1, max: 4, fields: [
      { key: 'label', kind: 'text', label: 'Kennung (z. B. Ü2)', max: 12, optional: true },
      { key: 'page', kind: 'text', label: 'Seite', max: 20, optional: true },
      { key: 'form', kind: 'text', label: 'Sozialform (allein, zu zweit, in der Gruppe, ins Heft …)', max: 40, optional: true },
      { key: 'text', kind: 'textarea', label: 'Auftrag (Zeilen mit „a) …“ werden Schritte)', max: 500, required: true }] },
    { key: 'note', kind: 'textarea', label: 'Hinweis', max: 240, optional: true }, TIMER_FIELD, F.notes],
  sample: { type: 'task', title: 'Zuerst im Heft', pages: 'Heft', tasks: [{ label: 'A1', form: 'allein, dann zu zweit', text: 'a) Notiere drei Orte, an denen du Wasser verbrauchst.\nb) Vergleicht zu zweit.' }] },
  toStudent: (s, ctx) => ({ title: s.title, pages: s.pages, tasks: s.tasks, note: s.note, timer: timerOf(ctx), mine: ctx.mine ?? null }),
  accept: (s, d) => (d && d.done === true ? true : null),
  aggregate: (s, subs, ctx) => ({ done: Object.keys(subs).length, timer: timerOf(ctx) }),
  fingerprint: () => 'task',
};
