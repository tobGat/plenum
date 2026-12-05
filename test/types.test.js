// Regeln der neueren Folien: mehrere richtige Antworten, Zeitstrahl, Rangfolge, Fragen der Klasse, Bild beschriften, Timer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, resolveType, SELF_TYPES, CHECK_TYPES } from '../shared/types/index.js';
import { timerOf } from '../shared/types/common.js';
import { normalizeLesson } from '../shared/schema.js';
import { DEFAULT_TYPES } from '../shared/prompt.js';

const lesson = (slides) => normalizeLesson({ title: 'T', slides }, {});

test('Multiple Choice: eine oder mehrere richtige Antworten', () => {
  const { lesson: L, errors } = lesson([
    { type: 'mc', title: 'eine', question: 'F?', options: [{ text: 'a', correct: true }, { text: 'b' }, { text: 'c' }] },
    { type: 'mc', title: 'zwei', question: 'F?', options: [{ text: 'a', correct: true }, { text: 'b' }, { text: 'c', correct: true }] },
    { type: 'mc', title: 'keine', question: 'F?', options: [{ text: 'a' }, { text: 'b' }] }]);
  assert.equal(L.slides.length, 2, 'ohne richtige Antwort fällt die Folie weg');
  assert.ok(errors.length >= 1);
  const [one, two] = L.slides;
  assert.deepEqual([TYPES.mc.toStudent(one, {}).multi, TYPES.mc.toStudent(two, {}).multi], [false, true]);
  assert.equal(TYPES.mc.accept(one, { choice: 1 }), 1);
  assert.equal(TYPES.mc.accept(one, { choices: [0] }), null, 'bei einer richtigen Antwort keine Mehrfachauswahl');
  assert.equal(TYPES.mc.accept(two, { choice: 0 }), null);
  assert.deepEqual(TYPES.mc.accept(two, { choices: [2, 0, 2] }), [0, 2], 'sortiert, ohne Doppelte');
  assert.equal(TYPES.mc.accept(two, { choices: [0, 7] }), null);
  assert.equal(TYPES.mc.accept(two, { choices: [] }), null);
  const a = TYPES.mc.aggregate(two, { x: [0, 2], y: [0], z: [0, 1, 2] });
  assert.deepEqual([a.n, a.ok], [3, 1], 'richtig ist nur die vollständige Auswahl');
});

test('Reihenfolge als Zeitstrahl: Beschriftungen müssen zur Anzahl passen', () => {
  assert.equal(resolveType('Zeitstrahl'), 'order');
  const { lesson: L } = lesson([
    { type: 'order', title: 'Z', question: 'Ordne.', timeline: true, items: ['a', 'b', 'c'], dates: ['1900', '1950', '2000'] },
    { type: 'order', title: 'Z2', question: 'Ordne.', timeline: true, items: ['a', 'b', 'c'], dates: ['1900'] }]);
  const d = TYPES.order.toStudent(L.slides[0], { cid: 'x' });
  assert.deepEqual([d.timeline, d.dates], [true, ['1900', '1950', '2000']]);
  assert.ok(!L.slides[1].dates, 'unpassende Beschriftungen werden entfernt');
  assert.equal(TYPES.order.toStudent(L.slides[1], { cid: 'x' }).timeline, true);
});

test('Rangfolge: Punkte je Platz, gemeinsame Reihung', () => {
  assert.deepEqual(['Rangfolge', 'priorisieren'].map(resolveType), ['rank', 'rank']);
  const { lesson: L } = lesson([{ type: 'rank', title: 'R', question: 'Was zuerst?', options: ['a', 'b', 'c'] }]);
  const s = L.slides[0];
  assert.deepEqual(TYPES.rank.toStudent(s, { cid: 'q' }).options.map((o) => o.i).sort(), [0, 1, 2]);
  assert.equal(TYPES.rank.accept(s, { order: [0, 0, 1] }), null);
  assert.equal(TYPES.rank.accept(s, { order: [0, 1] }), null);
  assert.deepEqual(TYPES.rank.accept(s, { order: [2, 0, 1] }), [2, 0, 1]);
  const a = TYPES.rank.aggregate(s, { x: [2, 0, 1], y: [2, 1, 0], z: [0, 2, 1], kaputt: 5 });
  assert.equal(a.students, 3);
  assert.deepEqual(a.order.map((o) => [o.i, o.points, o.first]), [[2, 8, 2], [0, 6, 1], [1, 4, 0]]);
  assert.ok(!SELF_TYPES.includes('rank') && !CHECK_TYPES.includes('rank'), 'eine Abstimmung, keine Aufgabe');
});

test('Fragen der Klasse: Grenze je Gerät, Freigabe, Unterstützen – ohne Namen', () => {
  assert.deepEqual(['Fragen der Klasse', 'Q&A'].map(resolveType).slice(0, 1), ['ask']);
  const { lesson: L } = lesson([{ type: 'ask', title: 'F', question: 'Fragen?', maxAnswers: 2 }]);
  const s = L.slides[0];
  let n = 0;
  const ctx = (prev) => ({ prev, now: 1000 + n, newId: () => `q${++n}` });
  let a = TYPES.ask.accept(s, { text: '  Warum   ist das so? ' }, ctx(undefined));
  assert.deepEqual(a.q.map((x) => x.text), ['Warum ist das so?']);
  a = TYPES.ask.accept(s, { text: 'Zweite Frage' }, ctx(a));
  assert.equal(TYPES.ask.accept(s, { text: 'Dritte Frage' }, ctx(a)), null, 'höchstens zwei Fragen');
  assert.equal(TYPES.ask.accept(s, { text: '   ' }, ctx(undefined)), null);
  assert.equal(TYPES.ask.accept(s, { up: 'q1' }, ctx(a)), null, 'die eigene Frage lässt sich nicht unterstützen');
  let b = TYPES.ask.accept(s, { up: 'q2' }, ctx(undefined));
  assert.deepEqual(b, { q: [], up: ['q2'] });
  const subs = { A: a, B: b, kaputt: ['x'] };
  // ohne Freigabe sieht niemand etwas
  let agg = TYPES.ask.aggregate(s, subs, { meta: {} });
  assert.deepEqual([agg.items.length, agg.items.filter((x) => x.visible).length, agg.students], [2, 0, 1]);
  assert.deepEqual(TYPES.ask.toStudent(s, { mine: b, agg }).list, []);
  // nach der Freigabe: meistunterstützte zuerst, eigene Fragen gekennzeichnet
  agg = TYPES.ask.aggregate(s, subs, { meta: { approved: ['q1', 'q2'] } });
  assert.deepEqual(agg.items.map((x) => [x.id, x.votes, x.visible]), [['q2', 1, true], ['q1', 0, true]]);
  const forB = TYPES.ask.toStudent(s, { mine: b, agg }), forA = TYPES.ask.toStudent(s, { mine: a, agg });
  assert.deepEqual(forB.list.map((x) => [x.id, x.up, x.own]), [['q2', true, false], ['q1', false, false]]);
  assert.ok(forA.list.every((x) => x.own) && forA.own.every((x) => x.shown));
  assert.ok(!JSON.stringify(forB).includes('"A"'), 'keine Kennung anderer Geräte');
  // Unterstützung zurücknehmen
  b = TYPES.ask.accept(s, { up: 'q2' }, ctx(b));
  assert.deepEqual(b.up, []);
});

test('Bild beschriften: Punkte in Prozent, Platzhalter ohne Bild, nicht im KI-Standard', () => {
  assert.deepEqual(['Bild beschriften', 'hotspot'].map(resolveType), ['label', 'label']);
  const { lesson: L } = lesson([
    { type: 'label', title: 'B', question: 'Ordne zu.', graphic: { src: 'lib:mikroskop' }, labels: [{ text: 'Okular', x: 40, y: 15 }, { text: 'Fuß', x: 500, y: -3 }, 'Objektiv'] },
    { type: 'label', title: 'ohne Bild', question: 'Ordne zu.', labels: [{ text: 'A' }, { text: 'B' }] },
    { type: 'label', title: 'zu wenig', question: 'Ordne zu.', labels: [{ text: 'A' }] }]);
  assert.equal(L.slides.length, 2);
  const [s, hold] = L.slides;
  assert.deepEqual(s.labels.map((l) => l.text), ['Okular', 'Fuß', 'Objektiv']);
  assert.deepEqual([s.labels[1].x, s.labels[1].y], [98, 2], 'Punkte bleiben im Bild');
  assert.ok(s.labels.every((l) => l.x >= 2 && l.x <= 98 && l.y >= 2 && l.y <= 98));
  assert.equal(TYPES.label.todo(s), '');
  assert.equal(TYPES.label.todo(hold), 'Bild fehlt');
  const d = TYPES.label.toStudent(s, { cid: 'k' });
  assert.equal(d.pins.length, 3);
  assert.ok(d.pins.every((p) => !('text' in p)), 'die Punkte verraten den Begriff nicht');
  assert.deepEqual(d.words.map((w) => w.i).sort(), [0, 1, 2]);
  assert.equal(TYPES.label.accept(s, { answers: [0, 0, 1] }), null);
  assert.deepEqual(TYPES.label.accept(s, { answers: [0, 2, 1] }), [0, 2, 1]);
  assert.deepEqual(TYPES.label.aggregate(s, { x: [0, 1, 2], y: [0, 2, 1] }).items.map((i) => i.right), [2, 1, 1]);
  assert.ok(SELF_TYPES.includes('label') && CHECK_TYPES.includes('label'));
  assert.ok(!DEFAULT_TYPES.includes('label'), 'die KI plant sie nur auf Wunsch ein');
});

test('Timer: Restzeit für Auftrag und Website, läuft nach zehn Minuten Überzeit aus', () => {
  const now = 1_000_000;
  assert.equal(timerOf({ meta: {}, now }), null);
  assert.deepEqual(timerOf({ meta: { timer: { endsAt: now + 90_000, total: 300_000 } }, now }), { left: 90_000, total: 300_000 });
  assert.deepEqual(timerOf({ meta: { timer: { endsAt: now - 5000, total: 300_000 } }, now }), { left: 0, total: 300_000 });
  assert.equal(timerOf({ meta: { timer: { endsAt: now - 11 * 60000, total: 300_000 } }, now }), null);
  const { lesson: L } = lesson([{ type: 'task', title: 'A', pages: 'Heft', tasks: [{ label: 'A1', text: 'Lies.' }], minutes: 500 }]);
  assert.equal(L.slides[0].minutes, 90, 'höchstens 90 Minuten');
  const ctx = { meta: { timer: { endsAt: now + 60_000, total: 60_000 } }, now };
  assert.equal(TYPES.task.toStudent(L.slides[0], ctx).timer.left, 60_000);
  assert.equal(TYPES.task.aggregate(L.slides[0], {}, ctx).timer.left, 60_000);
});
