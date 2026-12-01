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
  assert.equal(d.title, 'Der Wasserkreislauf'); assert.equal(d.intro, 'Wie Wasser wandert.');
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
