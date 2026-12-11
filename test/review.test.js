// Funde aus der Code-Durchsicht (Dezember 2026): Eingaben von Geräten dürfen nichts Globales verändern, Zahlen und Wortfilter
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES } from '../shared/types/index.js';
import { toNum } from '../shared/util.js';
import { isFlagged } from '../shared/filter.js';
import { trFor, langCode, parseTrAnswer } from '../shared/i18n.js';
import { puzzleWord } from '../shared/puzzle.js';
import { normalizeLesson } from '../shared/schema.js';

test('Kurzantwort „__proto__“ eines Geräts verändert Object.prototype nicht', () => {
  const s = { type: 'short', title: 'x', question: 'y', answers: ['Eis'] };
  const a = TYPES.short.aggregate(s, { a: '__proto__', b: 'constructor', c: 'Eis', d: '__proto__' }, {});
  assert.equal(({}).n, undefined); assert.equal(Object.n, undefined);
  assert.equal(a.ok, 1); assert.deepEqual(a.wrong.map((w) => w.n).sort(), [1, 2]);
});

test('Zahlen: „0,125“ ist eine Dezimalzahl, „1.234“ ein Tausender', () => {
  assert.deepEqual(['0,125', '0.125', '12,345', '1.234', '1.234,5', '1,234.5', '45 %'].map(toNum), [0.125, 0.125, 12.345, 1234, 1234.5, 1234.5, 45]);
});

test('Wortfilter: keine Fehlalarme bei Barsch, Mongolei, Kriegsopfer, „dick“', () => {
  for (const t of ['Das Buch ist dick', 'Radetzkymarsch', 'Barsch', 'Mongolei', 'Kriegsopfer']) assert.equal(isFlagged(t), false, t);
  for (const t of ['du Arschloch', 'du Opfer', 'Hurensohn']) assert.equal(isFlagged(t), true, t);
});

test('Übersetzungen: fremde Schlüssel, eigene Kennung je Sprache, Eigennamen zählen', () => {
  assert.deepEqual(trFor({ Frage: 'Soru' }, ['constructor', 'toString', 'Frage']), { Frage: 'Soru' });
  assert.notEqual(langCode('Portugiesisch (Brasilien)'), langCode('Portugiesisch (Portugal)'));
  assert.notEqual(langCode('中文'), langCode('Ελληνικά'));
  assert.equal(langCode('Spanisch'), 'x-spanisch');
  assert.equal(parseTrAnswer('{"1":"Mozart"}', ['Mozart']).missing, 0);
});

test('Rätsel: Akzente bleiben als Grundbuchstabe; drei Wörter überstehen ein zweites Einlesen', () => {
  assert.equal(puzzleWord('Café'), 'CAFE'); assert.equal(puzzleWord('Straße-Öl'), 'STRASSEÖL');
  const L = { title: 'R', slides: [{ type: 'puzzle', title: 'R', words: [{ word: 'Regen', clue: 'a' }, { word: 'Sonne', clue: 'b' }, { word: 'Wolke', clue: 'c' }] }] };
  const one = normalizeLesson(L, {}), two = normalizeLesson(one.lesson, {});
  assert.equal(one.lesson.slides.length, 1); assert.equal(two.lesson.slides.length, 1); assert.equal(two.errors.length, 0);
});

test('Merkblatt: Foliennummern zählen wie in der Antwort, auch wenn eine Folie übersprungen wird', () => {
  const r = normalizeLesson({ title: 'M', slides: [{ type: 'info', title: 'A', cards: [{ title: 'a', text: 'a' }] }, { type: 'mc', title: 'B' }, { type: 'info', title: 'C', cards: [{ title: 'c', text: 'c' }] }],
    handout: { title: 'M', blocks: [{ kind: 'memo', text: 'Merke', slide: 3 }] } }, {});
  const c = r.lesson.slides.find((s) => s.title === 'C');
  assert.ok(c); assert.equal(r.lesson.handout.blocks[0].slide, c.id);
});
