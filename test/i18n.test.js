// Übersetzungshilfe: welche Texte übersetzt werden, Antwort des KI-Chats lesen, Übersetzungen in der Lektion, Auswahl je Folie
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trStrings, trPrompt, parseTrAnswer, normI18n, trStatus, lessonLangs, trFor, langCode, UI_STRINGS } from '../shared/i18n.js';
import { normalizeLesson } from '../shared/schema.js';

const make = (extra = {}) => normalizeLesson({ title: 'Wasser', slides: [
  { type: 'mc', title: 'Frage', question: 'Was ist **Wasser**?', options: [{ text: 'Ein Stoff', correct: true }, { text: 'Ein Tier' }], explanation: 'Wasser ist ein Stoff.', notes: 'geheim', source: 'Buch S. 3' },
  { type: 'gap', title: 'Lücken', tip: 'Lies genau.', text: 'Das [[Wasser]] fließt.', extra: ['Feuer'] },
  { type: 'short', title: 'Kurz', question: 'Wie heißt gefrorenes Wasser?', answers: ['Eis'] },
  { type: 'task', title: 'Auftrag', tasks: [{ label: 'a)', text: 'Zeichne einen Fluss.' }] },
], ...extra }, {}).lesson;

test('Übersetzt werden Aufgaben und Texte – Lösungswörter, Notizen und Quellen bleiben deutsch', () => {
  const s = trStrings(make());
  for (const t of ['Frage', 'Was ist **Wasser**?', 'Ein Stoff', 'Ein Tier', 'Wasser ist ein Stoff.', 'Lies genau.', 'Wie heißt gefrorenes Wasser?', 'Zeichne einen Fluss.', 'Prüfen']) assert.ok(s.includes(t), t);
  for (const t of ['geheim', 'Buch S. 3', 'Das [[Wasser]] fließt.', 'Feuer', 'Eis', 'a)']) assert.ok(!s.includes(t), t);
  assert.equal(new Set(s).size, s.length, 'jeder Text nur einmal');
  assert.ok(UI_STRINGS.every((u) => s.includes(u)));
});

test('Auftrag und Antwort: Nummern ordnen die Übersetzungen zu', () => {
  const L = make(), s = trStrings(L), p = trPrompt(L, 'Türkisch', s);
  assert.match(p, /ins Türkisch/); assert.match(p, /"1": "Frage"/);
  const full = Object.fromEntries(s.map((x, i) => [String(i + 1), `T${i}`]));
  let r = parseTrAnswer('Klar!\n```json\n' + JSON.stringify(full) + '\n```\nViel Erfolg', s);
  assert.equal(r.missing, 0); assert.equal(r.map['Was ist **Wasser**?'], 'T1');
  delete full['2']; full['3'] = '   '; full['4'] = s[3]; // vergessen, leer, unübersetzt zurückgegeben
  r = parseTrAnswer(JSON.stringify({ uebersetzungen: full }), s);
  assert.equal(r.missing, 3);
  assert.ok(parseTrAnswer('kein JSON', s).error); assert.ok(parseTrAnswer('{"1": "x"', s).error); assert.ok(parseTrAnswer('{"a":"b"}', s).error);
});

test('Übersetzungen bleiben in der Lektion; geänderte Texte gelten als fehlend', () => {
  const s = trStrings(make()), map = Object.fromEntries(s.map((x) => [x, `EN ${x}`]));
  const L = make({ i18n: { en: { name: 'Englisch', map }, 'Böse!': { map }, tr: { name: 'Türkisch', map: { Frage: 42, '': 'x' } } } });
  assert.deepEqual(Object.keys(L.i18n), ['en'], 'ungültige Kennungen und leere Sprachen fallen weg');
  assert.deepEqual(trStatus(L), [{ code: 'en', name: 'Englisch', total: s.length, done: s.length }]);
  L.slides[0].question = 'Was ist Wasser eigentlich?';
  assert.equal(trStatus(L)[0].done, s.length - 1);
  assert.deepEqual(lessonLangs(L), [{ code: 'en', name: 'Englisch', own: 'English' }]);
  assert.equal(normI18n(null), null); assert.equal(normI18n({ en: { map: {} } }), null);
  assert.equal(langCode('türkisch'), 'tr'); assert.equal(langCode('Spanisch'), 'x-spanisch');
});

test('Eine Folie bekommt nur Übersetzungen von Texten, die das Gerät ohnehin erhält', () => {
  const map = { Frage: 'Question', 'Ein Stoff': 'A substance', 'Wasser ist ein Stoff.': 'Water is a substance.' };
  assert.deepEqual(trFor(map, { title: 'Frage', options: [{ text: 'Ein Stoff' }, { text: 'Ein Tier' }], n: 3 }), { Frage: 'Question', 'Ein Stoff': 'A substance' });
  assert.deepEqual(trFor(map, [{ title: 'anders' }, ['Wasser ist ein Stoff.']]), { 'Wasser ist ein Stoff.': 'Water is a substance.' });
});
