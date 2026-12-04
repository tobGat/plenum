// Themenserien: Format prüfen und reparieren
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeriesPrompt, seriesFromPlan } from '../shared/seriesplan.js';
import { parseSeriesPlan } from '../server/aiimport.js';
import { normalizeSeries, newSeries, seriesWithNewIds, orderedCards, nextLessons, rowsOf, rowLabel, seriesContext } from '../shared/series.js';

test('normalizeSeries: doppelte Zellen, doppelte Lektionen und unsinnige Pfeile fallen weg', () => {
  const S = normalizeSeries({ title: '  Wasser  ', cards: [
    { id: 'a', col: 0, row: 0, lesson: 'L1', title: 'Eins' }, { id: 'b', col: 1, row: 0, title: 'Frei', note: 'Notiz', color: 'teal', icon: 'flag' },
    { id: 'c', col: 1, row: 0, title: 'gleiche Zelle' }, { id: 'd', col: 2, row: 0, lesson: 'L1', title: 'gleiche Lektion' },
    { id: 'a', col: 3, row: 1, title: 'doppelte ID' }, { id: 'e', col: -1, row: 0, title: 'außerhalb' }, { id: 'f', col: 2, row: 2, title: 'x', color: 'pink', icon: 'nix' }],
  links: [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 'a' }, { from: 'a', to: 'zzz' }, { from: 'b', to: 'f' }] });
  assert.equal(S.title, 'Wasser'); assert.equal(S.format, 'plenum-serie');
  // Ältere Datei (freie Matrix): Die Karten kommen in die Reihenfolge ihrer Pfeile, eine Stelle je Karte
  assert.equal(S.layout, 'rows');
  assert.deepEqual(S.cards.map((c) => [c.title, c.col, c.row]), [['Eins', 0, 0], ['Frei', 0, 1], ['x', 0, 2], ['doppelte ID', 0, 3]]);
  assert.deepEqual(S.cards[1], { id: 'b', col: 0, row: 1, title: 'Frei', note: 'Notiz', color: 'teal', icon: 'flag' });
  assert.notEqual(S.cards[3].id, 'a', 'doppelte ID wird ersetzt');
  assert.deepEqual(S.cards[2], { id: 'f', col: 0, row: 2, title: 'x' });
  assert.deepEqual(S.links, [{ from: 'a', to: 'b' }, { from: 'b', to: 'f' }, { from: 'f', to: S.cards[3].id }], 'Verbindungen folgen der Abfolge');
  assert.equal(normalizeSeries('x'), null); assert.equal(normalizeSeries({ format: 'plenum-lektion' }), null); assert.equal(normalizeSeries({ version: 99 }), null);
  assert.equal(normalizeSeries({ cards: Array.from({ length: 300 }, (_, i) => ({ col: i % 60, row: Math.floor(i / 60), title: 't' })) }).cards.length, 200);
});

test('Neue IDs behalten Verbindungen und schreiben Lektionen um; ältere Serien folgen ihren Pfeilen', () => {
  const S = normalizeSeries({ cards: [{ id: 'a', col: 2, row: 0, lesson: 'L1', title: 'A' }, { id: 'b', col: 0, row: 0, title: 'B' }, { id: 'c', col: 1, row: 0, title: 'C' }], links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] });
  const C = seriesWithNewIds(S, { L1: 'L9' });
  assert.notEqual(C.id, S.id); assert.equal(C.cards[0].lesson, 'L9'); assert.equal(C.links.length, 2);
  assert.equal(C.links[0].from, C.cards[0].id); assert.equal(C.links[0].to, C.cards[1].id);
  assert.deepEqual(orderedCards(S).map((c) => c.title), ['A', 'B', 'C']);
  const loop = normalizeSeries({ cards: S.cards, links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }] });
  assert.equal(orderedCards(loop).length, 3, 'ein Kreis bricht die Reihenfolge nicht');
  assert.equal(newSeries().cards.length, 0);
});

test('Abfolge mit Themen zur Wahl: Stellen, Nummern, Verbindungen – und was als Nächstes kommt', () => {
  const S = normalizeSeries({ layout: 'rows', cards: [{ id: 'a', col: 0, row: 0, lesson: 'L1', title: 'A' }, { id: 'p', col: 0, row: 1, title: 'Schularbeit' },
    { id: 'b', col: 0, row: 2, lesson: 'L2', title: 'B' }, { id: 'c', col: 1, row: 2, lesson: 'L3', title: 'C' }, { id: 'x', col: 5, row: 2, title: 'Dritter an der Stelle' },
    { id: 'g', col: 0, row: 7, lesson: 'L4', title: 'gelöscht' }, { id: 'd', col: 0, row: 9, lesson: 'L5', title: 'D' }], links: [{ from: 'd', to: 'a' }] });
  // höchstens zwei je Stelle, Lücken schließen sich, gespeicherte Pfeile zählen nicht mehr
  assert.deepEqual(rowsOf(S.cards).map((r) => r.map((c) => c.id).join('+')), ['a', 'p', 'b+c', 'x', 'g', 'd']);
  assert.deepEqual(S.cards.map((c) => rowLabel(c, S.cards)), ['1', '2', '3a', '3b', '4', '5', '6']);
  assert.deepEqual(S.links.map((l) => l.from + l.to), ['ap', 'pb', 'pc', 'bx', 'cx', 'xg', 'gd']);
  assert.deepEqual(normalizeSeries(S).cards, S.cards, 'einmal umgestellt bleibt die Serie, wie sie ist');
  assert.deepEqual(orderedCards(S).map((c) => c.id), ['a', 'p', 'b', 'c', 'x', 'g', 'd']);
  // nach A: beide Wege (der Platzhalter dazwischen wird übersprungen); nach einem Weg geht es mit der nächsten Stelle weiter
  assert.deepEqual(nextLessons(S, 'L1'), [{ lesson: 'L2', title: 'B', skipped: ['Schularbeit'] }, { lesson: 'L3', title: 'C', skipped: ['Schularbeit'] }]);
  assert.deepEqual(nextLessons(S, 'L2', (id) => id !== 'L4'), [{ lesson: 'L5', title: 'D', skipped: ['Dritter an der Stelle', 'gelöscht'] }]);
  assert.deepEqual(nextLessons(S, 'L3').map((n) => n.lesson), ['L4']);
  assert.deepEqual(nextLessons(S, 'L5'), [], 'nach dem letzten Thema kommt nichts');
  assert.deepEqual(nextLessons(S, 'gibt-es-nicht'), []);
  // Kontext für den KI-Auftrag: das andere Thema derselben Stelle steht zur Wahl
  const ctx = seriesContext(S, { cardId: 'b' });
  assert.deepEqual([ctx.index, ctx.row, ctx.total], ['3a', 3, 6]);
  assert.deepEqual(ctx.topics.map((t) => [t.nr, t.current, t.alt]), [['1', false, false], ['2', false, false], ['3a', true, false], ['3b', false, true], ['4', false, false], ['5', false, false], ['6', false, false]]);
});

test('Ältere Serien (freie Matrix mit Pfeilen) werden zur Abfolge; Verzweigungen werden Themen zur Wahl', () => {
  const old = normalizeSeries({ cards: [{ id: 'A', col: 0, row: 0, title: 'A' }, { id: 'B', col: 1, row: 0, title: 'B' }, { id: 'C', col: 1, row: 1, title: 'C' }, { id: 'D', col: 2, row: 0, title: 'D' }, { id: 'E', col: 7, row: 5, title: 'allein' }],
    links: [{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }, { from: 'B', to: 'D' }, { from: 'C', to: 'D' }] });
  assert.deepEqual(rowsOf(old.cards).map((r) => r.map((c) => c.id).join('+')), ['A', 'B+C', 'D', 'E'], 'B und C standen parallel; die unverbundene Karte kommt ans Ende');
  assert.deepEqual(old.links.map((l) => l.from + l.to), ['AB', 'AC', 'BD', 'CD', 'DE']);
  // ohne Pfeile: zeilenweise – nebeneinander liegende Karten sind KEINE Themen zur Wahl
  const flat = normalizeSeries({ cards: [{ id: 'A', col: 0, row: 0, title: 'A' }, { id: 'B', col: 1, row: 0, title: 'B' }, { id: 'C', col: 0, row: 1, title: 'C' }] });
  assert.deepEqual(flat.cards.map((c) => [c.id, c.col, c.row]), [['A', 0, 0], ['B', 0, 1], ['C', 0, 2]]);
  // drei Geschwister: zwei zur Wahl, das dritte danach – nichts geht verloren; ein Kreis bricht nichts
  const three = normalizeSeries({ cards: ['A', 'B', 'C', 'D'].map((id, i) => ({ id, col: i, row: 0, title: id })), links: [{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }, { from: 'A', to: 'D' }] });
  assert.deepEqual(rowsOf(three.cards).map((r) => r.map((c) => c.id).join('+')), ['A', 'B+C', 'D']);
  const loop = normalizeSeries({ cards: ['A', 'B', 'C'].map((id, i) => ({ id, col: i, row: 0, title: id })), links: [{ from: 'A', to: 'B' }, { from: 'B', to: 'C' }, { from: 'C', to: 'A' }] });
  assert.equal(loop.cards.length, 3); assert.equal(loop.links.length, 2);
});

test('Themenserie mit KI planen: Prompt und Abfolge aus der Antwort', () => {
  const p = buildSeriesPrompt({ topic: 'Bruchrechnen', subject: 'Mathematik', grade: '6. Schulstufe', count: 6, notes: 'mit Wiederholung' });
  assert.match(p, /Thema der Serie: Bruchrechnen/); assert.match(p, /genau 6 Themen/); assert.match(p, /KEINE Unterrichtsinhalte/); assert.match(p, /"themen"/); assert.match(p, /mit Wiederholung/);
  assert.match(p, /ohne Verzweigungen/); assert.ok(!/"nach"/.test(p), 'der Auftrag fragt nicht nach Vorgängern');
  // sechs Themen → sechs Stellen untereinander, fünf Verbindungen, nur Platzhalter
  const chain = seriesFromPlan({ titel: 'Brüche', themen: ['A', 'B', 'C', 'D', 'E', 'F'].map((t, i) => ({ nr: i + 1, titel: t, notiz: 'n' + t })) }, { subject: 'Mathematik' });
  assert.equal(chain.errors.length, 0);
  assert.equal(chain.series.title, 'Brüche'); assert.equal(chain.series.subject, 'Mathematik');
  assert.deepEqual(chain.series.cards.map((c) => [c.title, c.col, c.row]), ['A', 'B', 'C', 'D', 'E', 'F'].map((t, i) => [t, 0, i]));
  assert.equal(chain.series.links.length, 5); assert.ok(chain.series.cards.every((c) => !c.lesson && c.note));
  // Angaben zu Vorgängern (auch Verzweigungen und Kreise) werden nicht beachtet: Es bleibt die Reihenfolge der Antwort
  const br = seriesFromPlan({ themen: [{ nr: 1, titel: 'A', nach: [2] }, { nr: 2, titel: 'B', nach: [1] }, { nr: 3, titel: 'C', nach: [1] }, { nr: 4, titel: 'D', nach: [2, 3] }] });
  assert.deepEqual(br.series.cards.map((c) => [c.title, c.col, c.row]), [['A', 0, 0], ['B', 0, 1], ['C', 0, 2], ['D', 0, 3]]);
  assert.equal(br.series.links.length, 3);
  assert.equal(seriesFromPlan({ foo: 1 }).series, null);
  // Antwort mit Text und Codeblock
  const r = parseSeriesPlan('Gerne!\n```json\n{"titel":"Zellen","themen":[{"nr":1,"titel":"Aufbau","nach":[]},{"nr":2,"titel":"Teilung","nach":[1]}]}\n```\nViel Erfolg!');
  assert.equal(r.series.title, 'Zellen'); assert.deepEqual(r.order.map((c) => c.title), ['Aufbau', 'Teilung']);
  assert.equal(parseSeriesPlan('kein JSON').series, null);
});

test('Themenserie mit KI planen: vorhandene Lektionen einbinden', () => {
  const lessons = [{ id: 'La', title: 'Bruchrechnen', subject: 'Mathematik', grade: '6. Schulstufe', desc: 'Addieren und Kürzen' }, { id: 'Lb', title: 'Prozente' }];
  const p = buildSeriesPrompt({ topic: 'Rationale Zahlen', count: 5, lessons });
  assert.match(p, /VORHANDENE LEKTIONEN/); assert.match(p, /L1: Bruchrechnen \(Mathematik, 6\. Schulstufe\) – Addieren und Kürzen/); assert.match(p, /L2: Prozente/);
  assert.match(p, /genau 5 Themen \(einschließlich der 2 vorhandenen Lektionen\)/); assert.match(p, /"lektion": "L1"/);
  assert.match(buildSeriesPrompt({ topic: 'x', count: 2, lessons: [...lessons, { id: 'Lc', title: 'C' }] }), /genau 3 Themen/, 'mindestens so viele Themen wie Lektionen');
  const keyed = [{ key: 'L1', id: 'La', title: 'Bruchrechnen' }, { key: 'L2', id: 'Lb', title: 'Prozente' }];
  // Kürzel, gleicher Titel ohne Kürzel, unbekanntes Kürzel
  const r = seriesFromPlan({ themen: [{ titel: 'Einstieg' }, { titel: 'Brüche', lektion: 'l1' }, { titel: 'Prozente' }, { titel: 'Test', lektion: 'L9' }] }, { linear: true, lessons: keyed });
  assert.deepEqual(r.series.cards.map((c) => [c.title, c.lesson || '']), [['Einstieg', ''], ['Bruchrechnen', 'La'], ['Prozente', 'Lb'], ['Test', '']]);
  assert.equal(r.series.links.length, 3); assert.ok(r.notes.some((n) => /L9/.test(n)));
  // nicht eingeordnete Lektion wird angehängt; doppelt genannte nur einmal
  const m = seriesFromPlan({ themen: [{ titel: 'A', lektion: 'L1' }, { titel: 'B', lektion: 'L1' }] }, { linear: true, lessons: keyed });
  assert.deepEqual(m.series.cards.map((c) => c.lesson || ''), ['La', '', 'Lb']); assert.ok(m.notes.some((n) => /nicht eingeordnet/.test(n)));
});
