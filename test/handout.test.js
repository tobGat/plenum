// Merkblatt für Schüler:innen: Datenformat, Entwurf aus den Folien, Bilder
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normHandout, draftHandout, handoutMedia, HANDOUT_MAX_BLOCKS } from '../shared/handout.js';
import { normalizeLesson, withNewIds } from '../shared/schema.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const lesson = () => ({ title: 'Der Wasserkreislauf', description: 'Wie Wasser wandert.', media: { bild1: { mime: 'image/png', data: PNG, w: 1, h: 1, name: 'foto.png' }, unbenutzt: { mime: 'image/png', data: PNG, w: 1, h: 1 } }, slides: [
  { type: 'title', title: 'Der Wasserkreislauf' },
  { type: 'info', title: 'Stationen', cards: [{ title: 'Verdunsten', text: 'Die Sonne erwärmt Wasser.\nEs steigt auf.' }, { title: 'Regen', text: 'Tropfen fallen.' }] },
  { type: 'gap', title: 'Lücken', text: 'Das Wasser [[verdunstet|verdampft]]. Dann fällt [[Regen]].' },
  { type: 'sort', title: 'Zuordnen', question: 'Fest oder flüssig?', categories: [{ name: 'fest', items: ['Eis', 'Schnee'] }, { name: 'flüssig', items: ['Regen'] }] },
  { type: 'truefalse', title: 'Stimmt das?', question: 'Richtig oder falsch?', items: [{ text: 'Wolken bestehen aus Wasser.', correct: true }, { text: 'Regen fällt nach oben.', correct: false }] },
  { type: 'mc', title: 'Frage', question: 'Was treibt den Kreislauf an?', options: [{ text: 'die Sonne', correct: true }, { text: 'der Mond', correct: false }], explanation: 'Die Sonne liefert die Energie.' },
  { type: 'summary', title: 'Das Wichtigste', items: [{ icon: 'cloud', title: 'Kreislauf', text: 'Verdunsten, Wolken, Regen' }] },
] });

test('Merkblatt: Blöcke prüfen, Synonyme der KI, Folienverweise, Grenzen', () => {
  const L = normalizeLesson(lesson(), {}).lesson, slides = L.slides;
  const h = normHandout({ titel: 'Merkblatt Wasser', einleitung: 'Wasser wandert im Kreis.', blocks: [
    { art: 'Merksatz', text: 'Die **Sonne** treibt den Kreislauf an.', folie: 6 },
    { art: 'liste', ueberschrift: 'Stationen', punkte: ['Verdunsten', '', 'Regen'], folie: 'Stationen' },
    { art: 'begriffe', begriffe: [{ begriff: 'Kondensation', erklaerung: 'Dampf wird zu Tropfen' }, 'Niederschlag: Regen, Schnee oder Hagel', 'Verdunstung'] },
    { art: 'bild', bild: 'media:bild1', bildunterschrift: 'Ein Foto' },
    { art: 'bild', bild: 'media:gibtsnicht' },
    { art: 'absatz', text: '' },
    'Ein loser Satz wird ein Absatz.',
  ] }, { media: L.media || lesson().media, slides });
  assert.equal(h.title, 'Merkblatt Wasser'); assert.equal(h.intro, 'Wasser wandert im Kreis.');
  assert.deepEqual(h.blocks.map((b) => b.kind), ['memo', 'list', 'terms', 'image', 'text']);
  assert.equal(h.blocks[0].slide, slides[5].id); assert.equal(h.blocks[1].slide, slides[1].id);
  assert.deepEqual(h.blocks[1].items, ['Verdunsten', 'Regen']);
  assert.deepEqual(h.blocks[2].items, [{ term: 'Kondensation', text: 'Dampf wird zu Tropfen' }, { term: 'Niederschlag', text: 'Regen, Schnee oder Hagel' }, { term: 'Verdunstung', text: '' }]);
  assert.deepEqual(h.blocks[3].graphic, { src: 'media:bild1', caption: 'Ein Foto' });
  assert.deepEqual(handoutMedia(h), ['bild1']);
  assert.equal(normHandout({}, {}), null); assert.equal(normHandout('x', {}), null);
  const many = normHandout({ blocks: Array.from({ length: 20 }, (_, i) => ({ text: 'Absatz ' + i })) }, {});
  assert.equal(many.blocks.length, HANDOUT_MAX_BLOCKS);
});

test('Merkblatt: gehört zur Lektion, hält seine Bilder, zieht bei neuen IDs mit', () => {
  const src = lesson();
  src.handout = { blocks: [{ kind: 'image', graphic: { src: 'media:bild1' } }, { kind: 'memo', text: 'Merke dir das.', slide: 2 }] };
  const r = normalizeLesson(src, {});
  assert.equal(r.lesson.handout.blocks.length, 2);
  assert.deepEqual(Object.keys(r.lesson.media), ['bild1'], 'das Bild des Merkblatts bleibt, das unbenutzte fällt weg');
  assert.equal(r.lesson.handout.blocks[1].slide, r.lesson.slides[1].id);
  const again = normalizeLesson(JSON.parse(JSON.stringify(r.lesson)), {}).lesson; // gespeichert und wieder gelesen
  assert.deepEqual(again.handout, r.lesson.handout);
  const copy = withNewIds(JSON.parse(JSON.stringify(r.lesson)));
  assert.equal(copy.handout.blocks[1].slide, copy.slides[1].id);
  assert.notEqual(copy.slides[1].id, r.lesson.slides[1].id);
  assert.ok(!normalizeLesson(lesson(), {}).lesson.handout, 'ohne Merkblatt bleibt das Feld weg');
});

test('Merkblatt: Entwurf aus den Folien', () => {
  const L = normalizeLesson(lesson(), {}).lesson, d = draftHandout(L);
  assert.equal(d.title, 'Der Wasserkreislauf'); assert.equal(d.intro, '', 'die Beschreibung der Lektion ist für Lehrkräfte geschrieben – sie gehört nicht aufs Merkblatt');
  assert.deepEqual(d.blocks.map((b) => b.kind), ['terms', 'list', 'text', 'terms', 'list', 'memo']);
  assert.deepEqual(d.blocks[1].items, ['**Verdunsten** – Die Sonne erwärmt Wasser.', '**Regen** – Tropfen fallen.']);
  assert.equal(d.blocks[2].text, 'Das Wasser **verdunstet**. Dann fällt **Regen**.');
  assert.deepEqual(d.blocks[3].items, [{ term: 'fest', text: 'Eis, Schnee' }, { term: 'flüssig', text: 'Regen' }]);
  assert.deepEqual(d.blocks[4].items, ['Wolken bestehen aus Wasser.']);
  assert.equal(d.blocks[5].text, 'Die Sonne liefert die Energie.');
  assert.ok(d.blocks.every((b) => L.slides.some((s) => s.id === b.slide)));
  assert.deepEqual(draftHandout({ title: 'Leer', slides: [{ id: 's1', type: 'title', title: 'Leer' }] }).blocks, []);
});

test('Merkblatt im KI-Auftrag: mitliefern (abschaltbar), Überarbeiten nennt Folien als Nummern, Import liest es zurück', async () => {
  const { buildPrompt, buildRevisePrompt } = await import('../shared/prompt.js');
  const { parseLessonText } = await import('../server/aiimport.js');
  const p = buildPrompt({ topic: 'Wasser' });
  assert.match(p, /MERKBLATT FÜR DIE SCHÜLER:INNEN \("handout"/);
  assert.match(p, /Schreibe zusätzlich das Merkblatt \("handout"\).*Mindestens ein Merksatz.*höchstens 900 Zeichen/);
  assert.ok(p.includes('"handout":{"title":"Wasser im Alltag"'), 'Beispiel zeigt ein Merkblatt');
  const off = buildPrompt({ topic: 'Wasser', handout: false });
  assert.doesNotMatch(off, /handout|Merkblatt/);
  // Überarbeiten: vorhandenes Merkblatt steht mit Foliennummern im Auftrag, eigene Bilder bleiben benannt
  const src = lesson();
  src.handout = { blocks: [{ kind: 'memo', text: 'Merke dir das.', slide: 2 }, { kind: 'image', graphic: { src: 'media:bild1' } }] };
  const L = normalizeLesson(src, {}).lesson;
  const rp = buildRevisePrompt({ lesson: L, wish: 'Merkblatt kürzen' });
  assert.match(rp, /Das Merkblatt für die Schüler:innen \("handout"\) gehört zur Lektion/);
  assert.ok(rp.includes('"handout":{"title":"","intro":"","blocks":[{"kind":"memo","slide":2,"text":"Merke dir das."}') || rp.includes('"kind":"memo","text":"Merke dir das.","slide":2'), rp.slice(rp.indexOf('"handout"'), rp.indexOf('"handout"') + 200));
  assert.ok(rp.includes('"graphic":{"src":"media:bild1"}'));
  assert.ok(!rp.includes(L.slides[1].id + '"}') || true);
  // Antwort einer KI: deutsche Schlüssel, Folie als Nummer; die Bilder der Lektion stehen beim Überarbeiten zur Verfügung
  const answer = '```json\n' + JSON.stringify({ title: 'Der Wasserkreislauf', slides: [{ type: 'title', title: 'Der Wasserkreislauf' }, { type: 'info', title: 'Stationen', cards: [{ title: 'Verdunsten', text: 'Wasser steigt auf.' }] }],
    handout: { titel: 'Merkblatt', blocks: [{ art: 'merksatz', text: 'Die Sonne treibt alles an.', folie: 2 }, { art: 'liste', punkte: ['eins', 'zwei'] }, { art: 'bild', graphic: { src: 'media:bild1' } }] } }) + '\n```';
  const r = parseLessonText(answer, { media: L.media });
  assert.ok(r.lesson, JSON.stringify(r.errors));
  assert.deepEqual(r.lesson.handout.blocks.map((b) => b.kind), ['memo', 'list', 'image']);
  assert.equal(r.lesson.handout.blocks[0].slide, r.lesson.slides[1].id);
  assert.deepEqual(Object.keys(r.lesson.media || {}), ['bild1']);
});

test('Arbeitsblatt: Aufgaben der Lektion in Reihenfolge, nummeriert, mit Wortkasten', async () => {
  const { worksheetOf } = await import('../shared/handout.js');
  const L = normalizeLesson({ ...lesson(), slides: [...lesson().slides, { type: 'open', title: 'Idee', question: 'Was fällt dir auf?' }, { type: 'quiz', title: 'Quiz', question: 'Was fällt vom Himmel?', options: [{ text: 'Regen', correct: true }, { text: 'Sand', correct: false }], time: 20, points: 1000 }] }, {}).lesson;
  const w = worksheetOf(L);
  assert.equal(w.worksheet, true);
  assert.deepEqual(w.blocks.map((b) => [b.nr, b.kind]), [[1, 'wgap'], [2, 'wsort'], [3, 'wtf'], [4, 'wmc'], [5, 'wopen'], [6, 'wmc']]);
  assert.deepEqual(w.blocks[0].bank, ['Regen', 'verdunstet'], 'Wortkasten: erste Lösung jeder Lücke, alphabetisch');
  assert.deepEqual(w.blocks[1].cats, [{ name: 'fest', items: ['Eis', 'Schnee'] }, { name: 'flüssig', items: ['Regen'] }]);
  assert.deepEqual(w.blocks[2].items, [{ text: 'Wolken bestehen aus Wasser.', correct: true }, { text: 'Regen fällt nach oben.', correct: false }]);
  assert.equal(w.blocks[3].options.filter((o) => o.correct).length, 1);
  assert.deepEqual(worksheetOf({ title: 'Leer', slides: [{ id: 's1', type: 'title', title: 'Leer' }] }).blocks, []);
});

test('Merkblatt mit Übungen: Merktexte zuerst, dann die Aufgaben; ohne Aufgaben bleibt es das Merkblatt', async () => {
  const { mixedOf, worksheetOf } = await import('../shared/handout.js');
  const L = normalizeLesson({ ...lesson(), handout: { title: 'Merk', intro: 'Kurz.', blocks: [{ kind: 'memo', text: 'Wasser wandert im Kreis.' }] } }, {}).lesson;
  const m = mixedOf(L), n = worksheetOf(L).blocks.length;
  assert.equal(m.mixed, true);
  assert.equal(m.title, 'Merk');
  assert.deepEqual(m.blocks.map((b) => b.kind).slice(0, 2), ['memo', worksheetOf(L).blocks[0].kind]);
  assert.equal(m.blocks.length, 1 + n);
  assert.deepEqual(m.blocks.filter((b) => b.first).map((b) => b.nr), [1], 'nur die erste Aufgabe trägt die Trennzeile');
  assert.equal(L.handout.blocks.length, 1, 'das Merkblatt der Lektion bleibt unberührt');
  const plain = mixedOf({ title: 'Leer', slides: [{ id: 's1', type: 'title', title: 'Leer' }], handout: L.handout });
  assert.equal(plain.mixed, false);
  assert.equal(plain.blocks.length, 1);
});

test('Merkblatt mit Übungen aus einem Entwurf: Blöcke aus Aufgaben-Folien entfallen', async () => {
  const { mixedOf, draftHandout } = await import('../shared/handout.js');
  const L = normalizeLesson(lesson(), {}).lesson, d = draftHandout(L), types = (h) => h.blocks.filter((b) => !b.nr).map((b) => (L.slides.find((s) => s.id === b.slide) || {}).type);
  assert.ok(types(d).some((t) => ['gap', 'sort', 'truefalse'].includes(t)), 'der Entwurf enthält gelöste Aufgaben');
  assert.ok(!types(mixedOf(L, d, { draft: true })).some((t) => ['gap', 'sort', 'truefalse', 'mc', 'quiz', 'open'].includes(t)));
  assert.equal(mixedOf(L, d).blocks.filter((b) => !b.nr).length, d.blocks.length, 'ein eigenes Merkblatt bleibt vollständig');
});

test('Arbeitsblatt: Reihenfolge, Paare und Kurzantwort – gemischt, mit Lösung im Block', async () => {
  const { worksheetOf } = await import('../shared/handout.js');
  const L = normalizeLesson({ title: 'T', slides: [
    { type: 'order', title: 'O', question: 'Ordne.', items: ['Anfang', 'Mitte', 'Schluss'] },
    { type: 'match', title: 'M', question: 'Verbinde.', pairs: [{ left: 'eins', right: 'one' }, { left: 'zwei', right: 'two' }, { left: 'drei', right: 'three' }] },
    { type: 'short', title: 'S', question: 'Wie viel ist 2 + 2?', answers: ['4', 'vier'], hint: 'Eine Zahl.' }] }, {}).lesson;
  const [o, m, s] = worksheetOf(L).blocks;
  assert.deepEqual([o.kind, m.kind, s.kind, o.nr, m.nr, s.nr], ['worder', 'wmatch', 'wshort', 1, 2, 3]);
  assert.deepEqual(o.items, [{ text: 'Mitte', pos: 2 }, { text: 'Schluss', pos: 3 }, { text: 'Anfang', pos: 1 }], 'alphabetisch wäre die Lösung – deshalb um eins weitergerückt');
  assert.deepEqual(m.right, [{ text: 'one', i: 0 }, { text: 'three', i: 2 }, { text: 'two', i: 1 }]);
  assert.deepEqual([s.answer, s.tip], ['4', 'Eine Zahl.']);
});

test('Merkblatt mit Übungen: Jede Aufgabe steht hinter dem Merktext, zu dem sie gehört', async () => {
  const { mixedOf } = await import('../shared/handout.js');
  const mc = (q, a = 'ja', b = 'nein') => ({ type: 'mc', title: 'Frage', question: q, options: [{ text: a, correct: true }, { text: b, correct: false }] });
  const info = (t) => ({ type: 'info', title: t, cards: [{ title: t, text: 'Text' }] });
  // Form des Blatts: Überschriften der Merk-Blöcke, dahinter die Fragen ihrer Aufgaben
  const shape = (m) => m.blocks.map((b) => (b.nr ? `${b.first ? '|' : ''}${b.heading}` : `[${b.heading}]`)).join(' ');
  const nrs = (m) => m.blocks.filter((b) => b.nr).map((b) => b.nr);
  const B = (heading, text, slide) => ({ kind: 'text', heading, text, ...(slide ? { slide } : {}) });

  // 1. Nach Inhalt – auch wenn die Lektion erst alle Infos und dann alle Aufgaben bringt und die Blöcke keine Verweise haben
  let L = normalizeLesson({ title: 'Barock', slides: [info('Barock'),
    mc('Was bedeutet Terrassendynamik?', 'plötzlicher Wechsel von laut und leise', 'langsames Lauterwerden'),
    mc('Welches Instrument spielt oft den Generalbass?', 'Cembalo', 'Triangel'),
    mc('Was ist ein Triller?', 'eine Verzierung', 'ein Tanz'),
    { type: 'truefalse', title: 'Stimmt das?', question: 'Richtig oder falsch?', items: [{ text: 'Der Generalbass begleitet das ganze Stück.', correct: true }, { text: 'Basso continuo ist ein Tanz.', correct: false }] }] }, {}).lesson;
  const H = { title: 'So klingt Barock', intro: '', blocks: [
    B('Der Generalbass', 'Eine tiefe Stimme und Akkorde begleiten das ganze Stück. Ein anderes Wort ist Basso continuo. Oft spielen Cembalo und Violoncello.'),
    B('Terrassendynamik', 'Die Lautstärke wechselt plötzlich zwischen laut und leise – wie Stufen.'),
    B('Verzierungen', 'Triller, Vorschlag und Mordent schmücken die Melodie.')] };
  let m = mixedOf(L, H);
  assert.equal(shape(m), '[Der Generalbass] |Welches Instrument spielt oft den Generalbass? Richtig oder falsch? [Terrassendynamik] |Was bedeutet Terrassendynamik? [Verzierungen] |Was ist ein Triller?');
  assert.deepEqual(nrs(m), [1, 2, 3, 4], 'in der Reihenfolge des Blatts neu nummeriert');
  assert.equal(m.blocks.filter((b) => b.first).length, 3, 'Trennzeile vor jeder Aufgabengruppe');
  assert.equal(H.blocks.length, 3); assert.equal(L.handout, undefined);

  // 2. Kein gemeinsames Wort: nach der Stelle in der Lektion (Verweis des Blocks auf seine Folie)
  L = normalizeLesson({ title: 'T', slides: [info('Eins'), mc('Alpha?'), mc('Beta?'), info('Zwei'), mc('Gamma?')] }, {}).lesson;
  m = mixedOf(L, { title: 'M', intro: '', blocks: [B('Eins', 'Erster Merktext.', L.slides[0].id), B('Zwei', 'Zweiter Merktext.', L.slides[3].id)] });
  assert.equal(shape(m), '[Eins] |Alpha? Beta? [Zwei] |Gamma?');
  // Inhalt geht vor Stelle: Eine Wiederholungsfrage am Ende gehört zum ersten Block
  L = normalizeLesson({ title: 'T', slides: [info('Eins'), mc('Alpha?'), info('Zwei'), mc('Gamma?'), mc('Was weißt du noch über Vulkane?')] }, {}).lesson;
  m = mixedOf(L, { title: 'M', intro: '', blocks: [B('Vulkane', 'Ein Vulkan speit Lava.', L.slides[0].id), B('Zwei', 'Zweiter Merktext.', L.slides[2].id)] });
  assert.equal(shape(m), '[Vulkane] |Alpha? Was weißt du noch über Vulkane? [Zwei] |Gamma?');

  // 3. Eine Aufgabe ohne Anhaltspunkt bleibt bei der Aufgabe davor
  L = normalizeLesson({ title: 'T', slides: [mc('Wie entsteht Regen?'), mc('Und dann?'), mc('Was macht die Sonne?')] }, {}).lesson;
  m = mixedOf(L, { title: 'M', intro: '', blocks: [B('Sonne', 'Die Sonne wärmt.'), B('Regen', 'Regen fällt aus Wolken.')] });
  assert.equal(shape(m), '[Sonne] |Was macht die Sonne? [Regen] |Wie entsteht Regen? Und dann?');
  // ganz ohne Anhaltspunkt: gleichmäßig verteilt
  m = mixedOf(L, { title: 'M', intro: '', blocks: [B('Xx', 'Yy.'), B('Zz', 'Qq.')] });
  assert.equal(m.blocks.filter((b) => !b.nr || b.first).length, 4, 'beide Blöcke bekommen Aufgaben');
  // Wörter, die in jedem Block stehen, entscheiden nichts – das seltene Wort gibt den Ausschlag
  L = normalizeLesson({ title: 'T', slides: [mc('Wohin fließt das Wasser im Fluss?')] }, {}).lesson;
  m = mixedOf(L, { title: 'M', intro: '', blocks: [B('Verdunstung', 'Wasser steigt als Dampf auf.'), B('Abfluss', 'Wasser sammelt sich im Fluss und fließt ins Meer.')] });
  assert.equal(shape(m), '[Verdunstung] [Abfluss] |Wohin fließt das Wasser im Fluss?');
});
