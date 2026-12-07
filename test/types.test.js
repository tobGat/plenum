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

test('Diagramm-Labor: Geräte geben ein eingestelltes Diagramm mit Schlagzeile ab', async () => {
  const { labSettings } = await import('../shared/types/content.js');
  const chart = { type: 'bar', labels: ['2021', '2022', '2023', '2024'], series: [{ name: 'B', values: [410, 432, 425, 447] }] };
  const { lesson: L, errors } = lesson([{ type: 'lab', title: 'Labor', chart, task: 'Auftrag' }, { type: 'lab', title: 'vorne', chart, devices: false }]);
  assert.deepEqual(errors, []);
  const [s, front] = L.slides, T = TYPES.lab;
  assert.equal(s.devices, true, 'ohne Angabe stellt die Klasse selbst ein');
  // Einstellungen werden auf die Daten begrenzt, Unsinn abgelehnt
  assert.equal(labSettings(s, null), null);
  assert.equal(labSettings(s, 'x'), null);
  assert.deepEqual(labSettings(s, {}), { ymin: 0, ymax: 0, from: 0, to: 3, off: {}, kind: 'bar', color: 'std', shape: 'normal' });
  assert.deepEqual(labSettings(s, { ymin: -5, ymax: '9', from: 7, to: 99, off: { 0: true, 3: true, 9: true }, kind: 'pie', color: 'blau', shape: 'tall' }), { ymin: 0, ymax: 0, from: 2, to: 3, off: { 3: true }, kind: 'bar', color: 'std', shape: 'tall' });
  // Gerät: bekommt die Daten nur, wenn die Klasse selbst einstellt
  assert.ok(T.toStudent(s, {}).chart && T.toStudent(s, {}).devices);
  assert.equal(T.toStudent(front, {}).chart, undefined);
  let n = 0; const ctx = (prev) => ({ prev, now: 1000 + n, newId: () => `a${++n}` });
  assert.equal(T.accept(front, { L: {}, head: 'x' }, ctx()), null, 'Folie nur am Beamer nimmt nichts an');
  assert.equal(T.accept(s, { head: 'x' }, ctx()), null);
  const [v1] = T.accept(s, { L: { ymin: 400, color: 'red' }, head: '  Zahlen   explodieren!  ' + 'x'.repeat(200) }, ctx());
  assert.equal(v1.head.length, 80); assert.ok(v1.head.startsWith('Zahlen explodieren!')); assert.equal(v1.L.color, 'red');
  const [v2] = T.accept(s, { L: { color: 'green' }, head: 'ruhig' }, ctx([v1]));
  assert.equal(v2.id, v1.id, 'erneutes Abgeben ersetzt die eigene Abgabe'); assert.equal(v2.at, v1.at);
  assert.equal(T.changes([v1], [v2]), true); assert.equal(T.changes([v2], [{ ...v2 }]), false);
  assert.equal(T.accept(s, { slot: 1, L: {}, head: 'zu viel' }, ctx([v2])).length, 1, 'nur ein Diagramm pro Kind: der Platz bleibt derselbe');
  assert.equal(T.changes(v1, [v2]), true, 'ältere Stände (einzelne Abgabe) werden verstanden');
  // Auswertung: anonym, nummeriert; auffällige Schlagzeilen warten, ausgeblendete fehlen
  const [other] = T.accept(s, { L: {}, head: 'So ein Scheiß' }, ctx());
  const subs = { cidGeheim1: [v2], cidGeheim2: other };
  let a = T.aggregate(s, subs, { meta: {} });
  assert.ok(!JSON.stringify(a).includes('cidGeheim'), 'keine Geräte-Kennung in der Auswertung');
  assert.deepEqual(a.items.map((x) => [x.no, x.visible, x.flagged]), [[1, true, false], [2, false, true]]);
  a = T.aggregate(s, subs, { meta: { approved: [other.id], hidden: [v2.id] } });
  assert.deepEqual(a.items.map((x) => x.visible), [false, true]);
  assert.equal(a.done, 2);
  // Mehrere Diagramme pro Kind: je Platz eine Abgabe, ein weiteres abgeben ist keine Änderung
  const { lesson: L2 } = lesson([{ type: 'lab', title: 'zwei', chart, count: 2 }, { type: 'lab', title: 'viele', chart, count: 99 }]);
  const two = L2.slides[0];
  assert.equal(L2.slides[1].count, 4, 'höchstens vier Diagramme');
  const p1 = T.accept(two, { slot: 0, L: { color: 'red' }, head: 'dramatisch' }, ctx());
  assert.deepEqual([p1.length, !!p1[0], p1[1]], [2, true, null]);
  assert.deepEqual(T.toStudent(two, { mine: p1 }).mine.map((x) => x && x.head), ['dramatisch', null]);
  assert.equal(T.toStudent(two, {}).mine, null); assert.equal(T.toStudent(two, {}).count, 2);
  const p2 = T.accept(two, { slot: 1, L: { color: 'green' }, head: 'beruhigend' }, ctx(p1));
  assert.equal(p2[0].id, p1[0].id); assert.notEqual(p2[1].id, p2[0].id);
  assert.equal(T.changes(p1, p2), false, 'zweites Diagramm abgeben zählt nicht als Änderung');
  assert.equal(T.changes(p2, T.accept(two, { slot: 1, L: { color: 'red' }, head: 'beruhigend' }, ctx(p2))), true);
  a = T.aggregate(two, { c1: p2, c2: p1 }, { meta: {} });
  assert.deepEqual([a.items.length, a.students, a.done, a.count], [3, 2, 1, 2]);
});
