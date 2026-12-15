// Server-Tests: node --test test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { io as ioc } from 'socket.io-client';
import { startServer } from '../server/index.js';
import { TYPE_LIST } from '../shared/types/index.js';
import { QUIZ_READY_MS } from '../shared/types/quiz.js';

const TOKEN = 'testtoken123';
let S, base, dir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (p, opt = {}) => fetch(`${base}/api/host${p}`, { ...opt, headers: { cookie: `plenum_host=${TOKEN}`, 'content-type': 'application/json', ...(opt.headers || {}) } });
const conn = (host) => new Promise((r) => { const s = ioc(base, { transports: ['websocket'], forceNew: true, extraHeaders: host ? { cookie: `plenum_host=${TOKEN}` } : {} }); s.on('connect', () => r(s)); });
const emit = (s, ev, ...a) => new Promise((r) => s.emit(ev, ...a, r));
const once = (s, ev, ms = 3000) => new Promise((r) => { const t = setTimeout(() => r('TIMEOUT'), ms); s.once(ev, (d) => { clearTimeout(t); r(d); }); });
const sockets = [];
async function student(cid) { const s = await conn(false); sockets.push(s); const r = await emit(s, 'join', { cid, proto: 1 }); return { s, r }; }

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plenum-test-'));
  S = await startServer({ port: 3180, host: '127.0.0.1', token: TOKEN, lessonsDir: path.join(dir, 'lektionen'), dataDir: path.join(dir, 'daten'), samplesDir: path.join(dir, 'keine'), appVersion: 'test', log: { error() {} } });
  base = `http://127.0.0.1:${S.port}`;
});
after(() => { sockets.forEach((s) => s.close()); S.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Lehrkraft-Bereich nur mit Token, Host und Origin', async () => {
  assert.equal((await fetch(`${base}/api/host/lessons`)).status, 403);
  assert.equal((await api('/lessons')).status, 200);
  assert.equal((await api('/lessons', { headers: { origin: 'http://boese.example' } })).status, 403);
  const h = await fetch(`${base}/`); assert.match(h.headers.get('content-security-policy'), /script-src 'self'/);
  const fake = await conn(false);
  const r = await Promise.race([emit(fake, 'host:state'), wait(400).then(() => 'TIMEOUT')]);
  assert.equal(r, 'TIMEOUT', 'ohne Token wird host:state nicht beantwortet');
  fake.close();
});

let lessonId;
test('Lektionen anlegen, speichern, duplizieren, exportieren, löschen', async () => {
  const lesson = { title: 'Alle Typen', sections: [{ name: 'A' }, { name: 'B' }], slides: TYPE_LIST.map((t, i) => ({ ...t.sample, section: i < 8 ? 'A' : 'B' })) };
  let r = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson }) })).json();
  assert.equal(r.slides.length, TYPE_LIST.length); lessonId = r.id;
  r.title = 'Alle Typen (geändert)';
  const put = await (await api(`/lessons/${lessonId}`, { method: 'PUT', body: JSON.stringify(r) })).json();
  assert.equal(put.lesson.title, 'Alle Typen (geändert)');
  const list = await (await api('/lessons')).json();
  assert.equal(list.length, 1);
  // Farbe und Grafik der Karte: ungültige Werte fallen weg, das Änderungsdatum bleibt, Speichern und Duplizieren behalten sie
  const card = await (await api(`/lessons/${lessonId}/card`, { method: 'PUT', body: JSON.stringify({ color: 'teal', graphic: 'lib:buch', x: 1 }) })).json();
  assert.deepEqual(card.card, { color: 'teal', graphic: 'lib:buch', imgv: '', pos: null });
  const meta = (await (await api('/lessons')).json())[0];
  assert.deepEqual(meta.card, { color: 'teal', graphic: 'lib:buch', imgv: '', pos: null }); assert.equal(meta.updatedAt, put.lesson.updatedAt);
  assert.deepEqual((await (await api(`/lessons/${lessonId}`)).json()).card, { color: 'teal', graphic: 'lib:buch' });
  assert.deepEqual((await (await api(`/lessons/${lessonId}/card`, { method: 'PUT', body: JSON.stringify({ color: 'pink', graphic: 'media:x' }) })).json()).card, null);
  // eigenes Bild: Liste ohne Bilddaten, Auslieferung über /cardimage, Farbe ändern behält das Bild, eine Grafik ersetzt es
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const withImg = await (await api(`/lessons/${lessonId}/card`, { method: 'PUT', body: JSON.stringify({ color: 'blue', image: { mime: 'image/png', data: png, w: 1, h: 1 }, pos: { x: 80, y: 50 } }) })).json();
  assert.ok(withImg.card.imgv); assert.deepEqual(withImg.card.pos, { x: 80, y: 50 }); assert.ok(!JSON.stringify(withImg).includes(png));
  assert.ok(!JSON.stringify(await (await api('/lessons')).json()).includes(png));
  const im = await api(`/lessons/${lessonId}/cardimage`);
  assert.equal(im.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/api/host/lessons/${lessonId}/cardimage`)).status, 403);
  assert.equal((await (await api(`/lessons/${lessonId}/card`, { method: 'PUT', body: JSON.stringify({ color: 'rose', pos: { x: 80, y: 50 } }) })).json()).card.imgv, withImg.card.imgv, 'Farbe ändern behält das Bild');
  assert.equal((await (await api(`/lessons/${lessonId}`)).json()).card.image.data, png, 'das Bild steht in der Lektionsdatei');
  await api(`/lessons/${lessonId}/card`, { method: 'PUT', body: JSON.stringify({ graphic: 'icon:leaf' }) });
  assert.equal((await api(`/lessons/${lessonId}/cardimage`)).status, 404, 'eine Grafik ersetzt das Bild');
  assert.equal((await api('/lessons/gibt-es-nicht/card', { method: 'PUT', body: '{}' })).status, 404);
  const dup = await (await api(`/lessons/${lessonId}/duplicate`, { method: 'POST' })).json();
  assert.deepEqual(dup.card, { graphic: 'icon:leaf' });
  assert.notEqual(dup.id, lessonId); assert.notEqual(dup.slides[0].id, r.slides[0].id);
  const ex = await api(`/lessons/${lessonId}/export`); assert.match(ex.headers.get('content-disposition'), /\.plenum/);
  assert.equal((await (await api(`/lessons/${dup.id}`, { method: 'DELETE' })).json()).ok, true);
  assert.equal(fs.readdirSync(path.join(dir, 'lektionen')).filter((f) => f.endsWith('.plenum')).length, 1);
});

test('Import aus Chatbot-Antwort: Codeblock, Kommas, Anführungszeichen, Abbruch', async () => {
  const txt = 'Hier ist deine Lektion:\n```json\n{ "title": “Wasser”, "slides": [ {"type":"multiple_choice","title":"Q","question":"Wie „nass“ ist Wasser?","options":[{"text":"sehr","correct":true},{"text":"gar nicht","correct":false},],}, {"type":"umfrage","title":"P","options":["a","b"]}, {"type":"info","title":"abgeschn';
  const r = await (await api('/import/parse', { method: 'POST', body: JSON.stringify({ text: txt }) })).json();
  assert.ok(r.lesson, JSON.stringify(r.errors));
  assert.equal(r.lesson.slides.length, 2);
  assert.equal(r.lesson.slides[0].type, 'mc');
  assert.equal(r.lesson.slides[0].question, 'Wie „nass“ ist Wasser?');
  assert.ok(r.repairs.some((x) => /abgeschnitten/.test(x)));
  const bad = await (await api('/import/parse', { method: 'POST', body: JSON.stringify({ text: 'kein json hier' }) })).json();
  assert.equal(bad.lesson, null);
});

let host, L;
test('Präsentieren, Beitritt ohne Code, nur aktuelle Folie an die Klasse', async () => {
  host = await conn(true); sockets.push(host);
  const w = await student('waiting1');
  assert.equal(w.r.wait, true);
  const startEv = once(w.s, 'start');
  const st = await emit(host, 'host:present', { lessonId });
  assert.equal(st.presenting, true); L = st.lesson;
  assert.notEqual(await startEv, 'TIMEOUT');
  const a = await student('studentAAA');
  assert.equal(a.r.ok, true);
  assert.equal(a.r.slide.type, 'title');
  assert.ok(!JSON.stringify(a.r).includes('"correct":true'), 'keine Lösungen der anderen Folien');
});

const goto = async (type) => { const s = L.slides.find((x) => x.type === type); host.emit('host:slide', s.id); await wait(80); return s; };

test('Multiple Choice: Antwort zählt, Auswertung kommt bei der Lehrkraft an', async () => {
  const s = await goto('mc');
  const { s: st } = await student('studentBBB');
  const aggEv = once(host, 'agg');
  const r = await emit(st, 'submit', { slideId: s.id, data: { choice: 1 } });
  assert.equal(r.ok, true);
  const agg = await aggEv;
  assert.equal(agg.data.n, 1); assert.equal(agg.data.ok, 1);
  assert.equal((await emit(st, 'submit', { slideId: s.id, data: { choice: 99 } })).ok, false);
});

test('Split-Umfrage: Gruppen abwechselnd, jede sieht ihre Frage', async () => {
  const s = L.slides.find((x) => x.type === 'poll');
  s.splitA = 'Neutral?'; s.splitB = 'Suggestiv?';
  await api(`/lessons/${lessonId}`, { method: 'PUT', body: JSON.stringify(L) });
  const ap = await emit(host, 'host:applyLesson', lessonId); L = ap.lesson;
  host.emit('host:slide', s.id); await wait(80);
  const qs = [];
  for (let i = 0; i < 4; i++) {
    const { s: so, r } = await student(`split${i}xyz`);
    qs.push(r.slide.data.question);
    await emit(so, 'submit', { slideId: s.id, data: { choices: [0] } });
  }
  assert.equal(qs.filter((q) => q === 'Neutral?').length, 2, qs.join('|'));
  const st = await emit(host, 'host:state');
  assert.equal(st.aggs[s.id].A.n + st.aggs[s.id].B.n, 4);
});

test('Quiz: Server-Uhr, erste Antwort zählt, Lösung erst bei Auflösung, Rangliste', async () => {
  const s = await goto('quiz');
  s.time = 5;
  const { s: q1 } = await student('quizzer1');
  const { s: q2 } = await student('quizzer2');
  assert.equal((await emit(q1, 'submit', { slideId: s.id, data: { choice: 0 } })).ok, false, 'vor dem Start keine Antwort');
  host.emit('host:quiz', { slideId: s.id, action: 'start' });
  const ready = await once(q1, 'slide');
  assert.equal(ready.data.phase, 'ready');
  const running = await once(q1, 'slide', QUIZ_READY_MS + 1500);
  assert.equal(running.data.phase, 'running');
  assert.equal(running.data.correct, undefined, 'keine Lösung während des Laufs');
  assert.equal((await emit(q1, 'submit', { slideId: s.id, data: { choice: 0 } })).ok, true);
  assert.equal((await emit(q1, 'submit', { slideId: s.id, data: { choice: 1 } })).ok, false, 'nur die erste Antwort');
  await emit(q2, 'submit', { slideId: s.id, data: { choice: 1 } });
  host.emit('host:quiz', { slideId: s.id, action: 'stop' });
  await wait(100);
  const rev = once(q1, 'slide');
  host.emit('host:quiz', { slideId: s.id, action: 'reveal' });
  const r = await rev;
  assert.equal(r.data.phase, 'revealed'); assert.equal(r.data.correct, 0); assert.ok(r.data.points > 500);
  const lb = L.slides.find((x) => x.type === 'leaderboard');
  const st = await emit(host, 'host:state');
  assert.equal(st.aggs[lb.id].ranking[0].rank, 1);
  assert.equal(st.aggs[lb.id].ranking[0].nick, 'Gast', 'ohne gewählten Spitznamen steht „Gast“ in der Rangliste – keine automatischen Namen');
  assert.equal((await emit(q1, 'nick', 'Arschloch')).ok, false, 'Filter');
  assert.equal((await emit(q1, 'nick', 'M')).ok, false, 'zu kurz');
  assert.equal((await emit(q1, 'nick', 'Max')).ok, true, 'Kinder wählen ihren Spitznamen selbst');
  assert.equal((await emit(q2, 'nick', 'max')).ok, false, 'jeder Name nur einmal');
  assert.equal((await emit(q1, 'nick', null)).ok, false, 'nur die Lehrkraft kann einen Namen entfernen');
  // neues Gerät in einer Lektion mit Quiz: muss einen Spitznamen wählen; die Lehrkraft kann ihn entfernen
  const { s: q3, r: j3 } = await student('nickAAAxyz');
  assert.equal(j3.nick, ''); assert.equal(j3.needNick, true);
  assert.equal((await emit(q3, 'nick', 'Luna')).nick, 'Luna');
  const gone = once(q3, 'nick');
  host.emit('host:nick', { cid: 'nickAAAxyz', name: null });
  assert.equal(await gone, '', 'nach dem Entfernen wird das Kind erneut gefragt');
  q3.disconnect();
  // Auswertung je Spitzname: Aufgaben und Quiz mit richtig/falsch; Umfragen, Wortwolke, offene Antworten kommen nicht vor
  const rp = await emit(host, 'host:report');
  assert.equal(rp.ok, true); assert.equal(rp.mode, 'devices');
  const mine = rp.rows.filter((x) => x.child === 'Max');
  assert.ok(mine.some((x) => x.kind === 'Quizfrage' && x.right === true && x.task === s.question), 'Quizantwort von Max steht in der Auswertung');
  assert.ok(rp.rows.some((x) => x.kind === 'Multiple Choice' && /^Gast \d+$/.test(x.child)), 'Antworten ohne Spitznamen stehen unter „Gast n“');
  assert.ok(!rp.rows.some((x) => ['Umfrage', 'Skala', 'Wortwolke', 'Offene Antworten'].includes(x.kind)), 'Meinungen und Freitexte sind keinem Spitznamen zugeordnet');
  assert.ok(rp.students.includes('Max'));
  const noHost = await conn(false); sockets.push(noHost);
  assert.equal(await Promise.race([emit(noHost, 'host:report'), wait(300).then(() => 'TIMEOUT')]), 'TIMEOUT', 'nur die Lehrkraft bekommt die Auswertung');
});

test('Wortwolke und offene Antworten: Filter hält zurück, Freigabe zeigt', async () => {
  const w = await goto('wordcloud');
  const { s: so } = await student('cloudy1');
  await emit(so, 'submit', { slideId: w.id, data: { words: ['Meer', 'meer', 'Scheiße'] } });
  let st = await emit(host, 'host:state');
  const words = st.aggs[w.id].words;
  assert.equal(words.length, 2, 'doppelte zusammengefasst');
  assert.equal(words.find((x) => x.key === 'scheiße').visible, false);
  host.emit('host:moderate', { slideId: w.id, action: 'hide', key: 'meer' }); await wait(50);
  st = await emit(host, 'host:state');
  assert.equal(st.aggs[w.id].words.find((x) => x.key === 'meer').visible, false);
  const o = await goto('open');
  const r1 = await emit(so, 'submit', { slideId: o.id, data: { text: 'Duschen statt baden' } });
  assert.equal(r1.ok, true);
  st = await emit(host, 'host:state');
  const item = st.aggs[o.id].items[0];
  assert.equal(item.visible, false, 'erst nach Freigabe');
  host.emit('host:moderate', { slideId: o.id, action: 'show', key: item.id }); await wait(50);
  st = await emit(host, 'host:state');
  assert.equal(st.aggs[o.id].items[0].visible, true);
});

test('Anwesenheit: Lehrkraft erfährt nur die Anzahl der Geräte, die Plenum verlassen haben', async () => {
  const { s: so } = await student('awayAAAxyz');
  await wait(80);
  assert.equal((await emit(host, 'host:state')).away, 0);
  let ev = once(host, 'away'); so.emit('away', true);
  assert.equal(await ev, 1);
  const st = await emit(host, 'host:state');
  assert.equal(st.away, 1);
  assert.ok(!JSON.stringify(st.away).includes('awayAAAxyz'));
  so.emit('away', 'ja'); await wait(80); // nur true zählt als „weg“
  assert.equal((await emit(host, 'host:state')).away, 0);
  ev = once(host, 'away'); so.emit('away', true); assert.equal(await ev, 1);
  ev = once(host, 'away'); so.disconnect(); // getrenntes Gerät zählt nicht mehr mit
  assert.equal(await ev, 0);
  const fake = await conn(false); sockets.push(fake); // ohne Beitritt keine Meldung
  fake.emit('away', true); await wait(80);
  assert.equal((await emit(host, 'host:state')).away, 0);
});

test('Sperre gegen ständiges Umstimmen: zwei Änderungen je Aufgabe, dann bleibt die letzte Antwort', async () => {
  const p = await goto('poll');
  const { s: so } = await student('flipAAAxyz');
  const vote = (i) => emit(so, 'submit', { slideId: p.id, data: { choices: [i] } });
  let r = await vote(0);
  assert.deepEqual(r.lock, { left: 2, max: 2, locked: false });
  assert.equal((await vote(0)).lock.left, 2, 'dieselbe Antwort zählt nicht als Änderung');
  assert.equal((await vote(1)).lock.left, 1);
  const ev = once(host, 'locked');
  r = await vote(0);
  assert.equal(r.ok, true); assert.equal(r.lock.locked, true);
  assert.deepEqual(await ev, { slideId: p.id, n: 1 });
  const back = once(so, 'slide');
  r = await vote(1);
  assert.equal(r.ok, false); assert.equal(r.locked, true);
  const pay = await back;
  assert.deepEqual(pay.data.mine, [0], 'die gezählte Antwort bleibt'); assert.equal(pay.lock.locked, true);
  let st = await emit(host, 'host:state');
  assert.equal(st.locked, 1); assert.ok(!JSON.stringify(st.locked).includes('flipAAAxyz'));
  // Skala: weitere Aussagen ausfüllen zählt nicht, Überschreiben schon; nächste Aufgabe ist wieder frei
  const sc = await goto('scale');
  assert.equal((await emit(host, 'host:state')).locked, 0);
  const rate = (values) => emit(so, 'submit', { slideId: sc.id, data: { values } });
  const n = sc.statements.length, vals = (a, b) => [a, b, ...Array(n - 2).fill(null)];
  assert.equal((await rate(vals(1, null))).lock.left, 2);
  assert.equal((await rate(vals(1, 2))).lock.left, 2);
  assert.equal((await rate(vals(2, 2))).lock.left, 1);
  assert.equal((await rate(vals(3, 2))).lock.locked, true);
  assert.equal((await rate(vals(1, 2))).ok, false);
  // Zurücksetzen hebt die Sperre auf
  await goto('poll');
  host.emit('host:reset', p.id); await wait(80);
  assert.deepEqual((await vote(1)).lock, { left: 2, max: 2, locked: false });
  // Einstellung: keine Änderung erlaubt bzw. unbegrenzt
  assert.equal((await (await api('/settings', { method: 'PUT', body: JSON.stringify({ maxChanges: 0 }) })).json()).maxChanges, 0);
  assert.equal((await vote(0)).ok, false);
  assert.equal((await (await api('/settings', { method: 'PUT', body: JSON.stringify({ maxChanges: 7 }) })).json()).maxChanges, 0, 'ungültiger Wert wird ignoriert');
  await api('/settings', { method: 'PUT', body: JSON.stringify({ maxChanges: -1 }) });
  for (const i of [0, 1, 0, 1, 0]) { r = await vote(i); assert.equal(r.ok, true); assert.equal(r.lock, null); }
  await api('/settings', { method: 'PUT', body: JSON.stringify({ maxChanges: 2 }) });
  host.emit('host:reset', p.id); await wait(80);
  so.disconnect();
});

test('Stände: speichern, laden, geänderte Folien erkennen', async () => {
  const mcSlide = L.slides.find((x) => x.type === 'mc');
  const r = await emit(host, 'host:saveAs', 'Klasse 4a');
  assert.equal(r.ok, true); assert.equal(r.slot.id, 'klasse-4a');
  const list = await emit(host, 'host:states');
  assert.ok(list.some((x) => x.id === 'klasse-4a'));
  await emit(host, 'host:clearRoom');
  assert.equal(Object.keys((await emit(host, 'host:state')).aggs[mcSlide.id].counts).length, 0);
  // Lektion ändern: andere Antworten → Fingerabdruck anders
  mcSlide.options[0].text = 'ganz neue Antwort';
  await api(`/lessons/${lessonId}`, { method: 'PUT', body: JSON.stringify(L) });
  await emit(host, 'host:present', { lessonId });
  const ld = await emit(host, 'host:loadState', 'klasse-4a');
  assert.equal(ld.ok, true);
  assert.ok(ld.changed.includes(mcSlide.id), 'geänderte Folie markiert');
  assert.equal(ld.slot.name, 'Klasse 4a');
});

test('Ergebnisse für den PDF-Export: laufende Präsentation und gespeicherter Stand, nur für die Lehrkraft', async () => {
  const s = L.slides.find((x) => x.type === 'mc');
  const live = await (await api(`/lessons/${lessonId}/results/_live`)).json();
  assert.equal(live.live, true);
  assert.ok(live.aggs[s.id] && live.aggs[s.id].n >= 1, 'laufende Präsentation liefert die Auswertung');
  const saved = await emit(host, 'host:saveAs', 'PDF Test');
  assert.equal(saved.ok, true);
  const r = await (await api(`/lessons/${lessonId}/results/${saved.slot.id}`)).json();
  assert.equal(r.name, 'PDF Test');
  assert.equal(r.aggs[s.id].n, live.aggs[s.id].n, 'Stand liefert dieselben Zählwerte');
  assert.ok(r.online >= 1 && typeof r.savedAt === 'string');
  for (const q of L.slides.filter((x) => x.type === 'quiz')) if (r.aggs[q.id]) assert.equal(r.aggs[q.id].phase, 'revealed', 'Quizfragen gelten im Stand als aufgelöst');
  assert.ok(!L.slides.some((x) => x.type === 'leaderboard' && r.aggs[x.id]), 'keine Rangliste aus einem Stand');
  assert.ok(!JSON.stringify(r).includes('studentBBB'), 'keine Gerätekennungen in den Ergebnissen');
  assert.equal((await api(`/lessons/${lessonId}/results/gibt-es-nicht`)).status, 404);
  assert.equal((await fetch(`${base}/api/host/lessons/${lessonId}/results/_live`)).status, 403);
  assert.equal((await fetch(`${base}/print?lesson=${lessonId}`)).status, 403);
});

test('Folien ohne Aufgabe: standardmäßig nur vorne, auf Wunsch auch auf den Geräten', async () => {
  const info = await goto('info');
  const a = await student('hiddenAAA');
  assert.equal(a.r.slide.hidden, true);
  assert.deepEqual(a.r.slide.data, { title: info.title }, 'kein Inhalt der Info-Folie am Gerät');
  await goto('mc');
  const mcP = await emit(a.s, 'join', { cid: 'hiddenAAA', proto: 1 });
  assert.equal(mcP.slide.hidden, false); assert.ok(mcP.slide.data.options, 'Aufgaben erscheinen wie bisher');
  // Im freien Modus (nicht „Alle folgen“) lesen die Geräte selbstständig → Inhalt sichtbar
  await goto('info'); host.emit('host:sync', false); await wait(80);
  assert.equal((await emit(a.s, 'join', { cid: 'hiddenAAA', proto: 1 })).slide.hidden, false);
  await emit(host, 'host:stop');
  L.studentSlides = true;
  const put = await (await api(`/lessons/${lessonId}`, { method: 'PUT', body: JSON.stringify(L) })).json();
  assert.equal(put.lesson.studentSlides, true);
  const st = await emit(host, 'host:present', { lessonId }); L = st.lesson;
  await goto('info');
  const b = await emit(a.s, 'join', { cid: 'hiddenAAA', proto: 1 });
  assert.equal(b.slide.hidden, false); assert.ok(b.slide.data.cards, 'Info-Folie mit Inhalt');
});

test('Stände löschen: einzeln und alle, nicht während der Präsentation', async () => {
  await emit(host, 'host:saveAs', 'Klasse 3b');
  assert.equal((await api(`/states/${lessonId}/klasse-3b`, { method: 'DELETE' })).status, 409);
  await emit(host, 'host:stop');
  let list = await (await api(`/states/${lessonId}`)).json();
  assert.ok(list.length >= 2, 'mehrere Stände vorhanden');
  assert.equal((await api(`/states/${lessonId}/..%2Fx`, { method: 'DELETE' })).status, 400);
  list = await (await api(`/states/${lessonId}/klasse-3b`, { method: 'DELETE' })).json();
  assert.ok(!list.some((x) => x.id === 'klasse-3b') && list.length >= 1);
  list = await (await api(`/states/${lessonId}/_all`, { method: 'DELETE' })).json();
  assert.deepEqual(list, []);
  assert.equal((await (await api('/lessons')).json()).find((x) => x.id === lessonId).lastState, null);
});

test('Themenserien: anlegen, speichern, duplizieren, exportieren, importieren, löschen', async () => {
  assert.equal((await fetch(`${base}/api/host/series`)).status, 403);
  const lessons = await (await api('/lessons')).json();
  const lid = lessons[0].id;
  let S = await (await api('/series', { method: 'POST', body: '{}' })).json();
  assert.equal(S.format, 'plenum-serie'); assert.equal(S.cards.length, 0);
  S.title = 'Wasser-Reihe';
  S.cards = [{ id: 'k1', col: 0, row: 0, lesson: lid, title: lessons[0].title }, { id: 'k2', col: 0, row: 1, title: 'Schularbeit', color: 'rose' }, { id: 'k3', col: 0, row: 1, title: 'belegt' }];
  S.links = [{ from: 'k1', to: 'k2' }, { from: 'k2', to: 'k1' }];
  S = await (await api(`/series/${S.id}`, { method: 'PUT', body: JSON.stringify(S) })).json();
  assert.equal(S.cards.length, 2); assert.equal(S.links.length, 1);
  assert.equal((await api('/series/falsch', { method: 'PUT', body: JSON.stringify(S) })).status, 400);
  const list = await (await api('/series')).json();
  assert.equal(list.length, 1); assert.equal(list[0].title, 'Wasser-Reihe'); assert.equal(list[0].cards.length, 2);
  assert.equal(fs.readdirSync(path.join(dir, 'lektionen')).filter((f) => f.endsWith('.plenumserie')).length, 1);
  const dup = await (await api(`/series/${S.id}/duplicate`, { method: 'POST' })).json();
  assert.notEqual(dup.id, S.id); assert.equal(dup.cards[0].lesson, lid); assert.equal(dup.links.length, 1);
  // Export enthält die Lektion; Import legt sie als Kopie an und schreibt den Verweis um
  const ex = await api(`/series/${S.id}/export`);
  assert.match(ex.headers.get('content-disposition'), /.plenumserie/);
  const file = await ex.text();
  assert.equal(JSON.parse(file).lessons.length, 1);
  const parsed = await (await api('/import/parse', { method: 'POST', body: JSON.stringify({ text: file }) })).json();
  assert.equal(parsed.single, true); assert.equal(parsed.series.length, 1); assert.equal(parsed.bundle.length, 1);
  const before = (await (await api('/lessons')).json()).length;
  const done = await (await api('/import/commit', { method: 'POST', body: JSON.stringify({ lessons: parsed.bundle.map((x) => x.lesson), series: parsed.series }) })).json();
  assert.equal(done.series.length, 1); assert.notEqual(done.series[0].id, S.id);
  const after = await (await api('/lessons')).json();
  assert.equal(after.length, before + 1);
  assert.notEqual(done.series[0].cards[0].lesson, lid);
  assert.ok(after.some((l) => l.id === done.series[0].cards[0].lesson));
  // Sicherung enthält die Serien
  const backup = await (await api('/backup')).json();
  assert.equal(backup.series.length, 3);
  for (const x of [dup, done.series[0]]) assert.equal((await (await api(`/series/${x.id}`, { method: 'DELETE' })).json()).ok, true);
  await api(`/lessons/${done.series[0].cards[0].lesson}`, { method: 'DELETE' });
  assert.equal((await api(`/series/${dup.id}`)).status, 404);
  assert.equal((await (await api('/series')).json()).length, 1);
});

test('Tafelmodus: Klassenlisten bleiben lokal, Geräte können nicht beitreten, Handzeichen, Tafel-Antworten, Teams', async () => {
  // Klassenlisten: nur mit Token, nicht in Sicherung oder Fehlerbericht
  assert.equal((await fetch(`${base}/api/host/classes`)).status, 403);
  const K = await (await api('/classes', { method: 'PUT', body: JSON.stringify({ name: ' 4a ', students: ['Zeynep', ' Maximilian ', 'Zeynep', '', 'Jonas<b>'] }) })).json();
  assert.equal(K.name, '4a'); assert.deepEqual(K.students, ['Zeynep', 'Maximilian', 'Jonasb']);
  await api('/classes', { method: 'PUT', body: JSON.stringify({ ...K, students: [...K.students, 'Ayşe'] }) });
  const list = await (await api('/classes')).json();
  assert.equal(list.length, 1); assert.equal(list[0].students.length, 4);
  assert.ok(fs.existsSync(path.join(dir, 'daten', 'klassen.json')));
  assert.ok(!fs.readdirSync(path.join(dir, 'lektionen')).some((f) => /klassen/i.test(f)), 'Klassenliste liegt nicht im Lektionsordner');
  for (const p of ['/backup', '/log', '/lessons', '/series']) assert.ok(!(await (await api(p)).text()).includes('Zeynep'), `${p} enthält keine Namen`);

  // Präsentation an der Tafel mit zwei Teams
  const st = await emit(host, 'host:present', { lessonId, board: { teams: ['Team Blau', 'Team Rot', 'Team Blau', ''] } });
  assert.deepEqual(st.board, { teams: ['Team Blau', 'Team Rot'], turn: 0 }); assert.equal(st.online, 0);
  L = st.lesson;
  const { r: jr } = await student('boardAAAxyz');
  assert.equal(jr.ok, false); assert.equal(jr.board, true, 'Geräte können im Tafelmodus nicht beitreten');
  assert.equal((await emit(host, 'host:state')).online, 0);

  // Handzeichen bei der Umfrage
  const poll = await goto('poll');
  const counts = poll.splitA ? { a: [3, 1], b: [0, 2] } : [3, 1];
  assert.equal((await emit(host, 'host:boardCounts', { slideId: poll.id, counts })).ok, true);
  let agg = (await emit(host, 'host:state')).aggs[poll.id];
  assert.equal(agg.n, poll.splitA ? 6 : 4); assert.equal(agg.counts[0], 3);
  if (poll.splitA) { assert.equal(agg.A.n, 4); assert.equal(agg.B.counts[1], 2); }
  await emit(host, 'host:boardCounts', { slideId: poll.id, counts: poll.splitA ? { a: [1, 0], b: [0, 0] } : [1, 0] }); // Zählung ersetzt, nicht addiert
  assert.equal((await emit(host, 'host:state')).aggs[poll.id].n, 1);
  // Skala: je Aussage unabhängig gezählt
  const sc = await goto('scale');
  const rows = sc.statements.map((_, i) => Array.from({ length: sc.steps }, (_, k) => (i === 0 ? (k === 0 ? 2 : k === sc.steps - 1 ? 2 : 0) : k === 1 ? 3 : 0)));
  await emit(host, 'host:boardCounts', { slideId: sc.id, counts: rows });
  agg = (await emit(host, 'host:state')).aggs[sc.id];
  assert.equal(agg.items[0].n, 4); assert.equal(agg.items[0].mean, (2 * 1 + 2 * sc.steps) / 4);
  if (sc.statements.length > 1) { assert.equal(agg.items[1].n, 3); assert.equal(agg.items[1].mean, 2); }
  // Wortwolke: jede Eingabe eine Stimme
  const wc = await goto('wordcloud');
  host.emit('host:reset', wc.id); await wait(60);
  for (const w of ['Meer', 'Regen', 'meer']) assert.equal((await emit(host, 'host:boardAdd', { slideId: wc.id, data: { words: [w] } })).ok, true);
  agg = (await emit(host, 'host:state')).aggs[wc.id];
  assert.equal(agg.students, 3); assert.equal(agg.words.find((x) => x.key === 'meer').n, 2);
  assert.equal((await emit(host, 'host:boardAdd', { slideId: poll.id, data: { words: ['x'] } })).ok, false);
  // Offene Antworten mit Freigabe: an der Tafel getippt erscheinen sie sofort, Filterwörter bleiben zurückgehalten
  const op = await goto('open');
  host.emit('host:reset', op.id); await wait(60);
  await emit(host, 'host:boardAdd', { slideId: op.id, data: { text: 'Duschen statt baden' } });
  await emit(host, 'host:boardAdd', { slideId: op.id, data: { text: 'So eine Scheiße' } });
  agg = (await emit(host, 'host:state')).aggs[op.id];
  assert.equal(op.approval, true); assert.deepEqual(agg.items.map((x) => x.visible).sort(), [false, true], 'nur der Eintrag ohne Filterwort ist sofort sichtbar');
  // Aufgabe an der Tafel: gleiche Prüfung wie am Gerät
  const mc = await goto('mc');
  host.emit('host:reset', mc.id); await wait(60);
  assert.equal((await emit(host, 'host:boardAnswer', { slideId: mc.id, data: { choice: 99 } })).ok, false);
  const ba = await emit(host, 'host:boardAnswer', { slideId: mc.id, data: { choice: 0 } });
  assert.equal(ba.ok, true); assert.equal(ba.mine, 0);
  // Quiz: Punkte gehen ans Team, das dran ist; danach wechselt die Reihenfolge; Rangliste zeigt alle Teams
  const qz = await goto('quiz');
  assert.equal((await emit(host, 'host:boardAnswer', { slideId: qz.id, data: { choice: 0 } })).ok, false, 'vor dem Start keine Antwort');
  host.emit('host:quiz', { slideId: qz.id, action: 'start' }); await wait(QUIZ_READY_MS + 250);
  const right = qz.options.findIndex((o) => o.correct);
  const qa = await emit(host, 'host:boardAnswer', { slideId: qz.id, data: { choice: right } });
  assert.equal(qa.ok, true); assert.equal(qa.team, 0); assert.equal(qa.right, true); assert.ok(qa.points > 0);
  let hs = await emit(host, 'host:state');
  assert.equal(hs.board.turn, 1); assert.equal(hs.aggs[qz.id].phase, 'closed', 'nach der Antwort ist die Frage beendet');
  const lb = L.slides.find((x) => x.type === 'leaderboard');
  assert.deepEqual(hs.aggs[lb.id].ranking.map((r) => [r.nick, r.total > 0]), [['Team Blau', true], ['Team Rot', false]]);
  assert.equal((await emit(host, 'host:boardTeam', 0)).ok, true); assert.equal((await emit(host, 'host:boardTeam', 5)).ok, false);
  // Stand speichern: keine Namen von Kindern in irgendeiner Datei außer der Klassenliste
  assert.equal((await emit(host, 'host:saveAs', 'Tafel 4a')).ok, true);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(dir)) if (!f.endsWith('klassen.json')) assert.ok(!/Zeynep|Maximilian|Ayşe/.test(fs.readFileSync(f, 'utf8')), `${f} enthält keine Namen`);
  // Ohne Tafelmodus sind die Tafel-Eingaben gesperrt
  await emit(host, 'host:present', { lessonId });
  assert.equal((await emit(host, 'host:boardCounts', { slideId: poll.id, counts: [1, 1] })).ok, false);
  assert.equal((await emit(host, 'host:state')).board, null);
  assert.equal((await (await api(`/classes/${K.id}`, { method: 'DELETE' })).json()).ok, true);
  assert.equal((await api('/classes/gibt-es-nicht', { method: 'DELETE' })).status, 404);
  host.emit('host:stop');
  await wait(80);
});

test('Robustheit: präparierte Kennungen, Lückentext im Stand, Sicherung mit Anführungszeichen, Stände je Modus, Neubeginn', async () => {
  const lesson = { title: 'Robust', sections: [{ name: 'A' }], slides: [
    { type: 'gap', section: 'A', title: 'Lücken', text: 'Das Wasser [[verdunstet]]. Dann fällt [[Regen|Niederschlag]].' },
    { type: 'quiz', section: 'A', title: 'Quiz 1', question: 'Eins?', options: [{ text: 'ja', correct: true }, { text: 'nein', correct: false }], time: 20, points: 1000 },
    { type: 'leaderboard', section: 'A', title: 'Rangliste' },
    { type: 'poll', section: 'A', title: 'Später', question: 'A oder B?', options: ['A', 'B'] },
  ] };
  const R = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson }) })).json();
  const [gap, quiz, board, poll] = R.slides;
  await emit(host, 'host:present', { lessonId: R.id });

  // Kennungen, die Eigenschaften einfacher Objekte heißen, und die virtuellen Teilnehmer des Tafelmodus sind keine Geräte
  for (const bad of ['constructor', 'hasOwnProperty', '__proto__', 'team-1', 'tafel-0']) assert.equal((await student(bad)).r.ok, false, bad);
  // ohne Beitritt kein Spitzname; eine Verbindung kann die Kennung nicht wechseln
  const lone = await conn(false); sockets.push(lone);
  assert.equal((await emit(lone, 'nick', 'Niemand')).ok, false);
  const a = await student('robust-a1');
  assert.equal(a.r.ok, true);
  assert.equal((await emit(a.s, 'join', { cid: 'robust-zweite', proto: 1 })).ok, false);
  assert.equal((await emit(a.s, 'nick', 'Anna')).ok, true);
  // „Alle folgen“: keine Antwort auf eine Folie, die noch nicht gezeigt wurde
  assert.equal((await emit(a.s, 'submit', { slideId: poll.id, data: { c: [0] } })).ok, false);

  // Lückentext: Antwort übersteht Speichern und Laden eines Stands
  assert.equal((await emit(a.s, 'submit', { slideId: gap.id, data: { answers: ['verdunstet', 'Regen'] } })).ok, true);
  assert.equal((await emit(host, 'host:state')).aggs[gap.id].students, 1);
  assert.equal((await emit(host, 'host:saveAs', 'Robust 1')).ok, true);
  const ld = await emit(host, 'host:loadState', 'robust-1');
  assert.equal(ld.ok, true);
  assert.equal(ld.aggs[gap.id].students, 1, 'Lückentext-Antwort geht beim Laden nicht verloren');
  assert.equal(ld.aggs[gap.id].done, 1);

  // Rangliste bleibt lesbar, auch ohne Spitznamen (Gleichstand → Sortierung nach Namen)
  await emit(host, 'host:slide', board.id);
  assert.equal((await emit(host, 'host:state')).presenting, true);

  // Stand aus dem Modus mit Geräten lässt sich im Tafelmodus nicht laden – und umgekehrt
  assert.equal((await emit(host, 'host:present', { lessonId: R.id, board: { teams: ['Rot', 'Blau'] } })).presenting, true);
  assert.equal((await emit(host, 'host:loadState', 'robust-1')).ok, false);
  assert.ok(!(await emit(host, 'host:states')).some((x) => x.id === 'robust-1'), 'Tafelmodus bietet nur eigene Stände an');
  assert.equal((await emit(host, 'host:boardCounts', { slideId: poll.id, counts: [3, 2] })).ok, true);
  assert.equal((await emit(host, 'host:saveAs', 'Tafel 1')).ok, true);
  const all = await (await api(`/states/${R.id}`)).json();
  assert.equal(all.find((x) => x.id === 'tafel-1').board, true);
  assert.equal(all.find((x) => x.id === 'robust-1').board, false);
  await emit(host, 'host:present', { lessonId: R.id });
  assert.equal((await emit(host, 'host:loadState', 'tafel-1')).ok, false);
  assert.equal((await emit(host, 'host:present', { lessonId: R.id, stateId: '../../x' })).presenting, true); // ungültige Angabe wird übergangen

  // „Neu beginnen“ ohne benannten Stand: der bisherige Stand bleibt als eigener Stand erhalten, auch wenn danach weitergearbeitet wird
  await emit(host, 'host:present', { lessonId: R.id });
  const b = await student('robust-b2');
  assert.equal((await emit(b.s, 'submit', { slideId: gap.id, data: { answers: ['verdunstet', null] } })).ok, true);
  assert.equal((await emit(host, 'host:clearRoom')).ok, true);
  assert.equal((await emit(b.s, 'submit', { slideId: gap.id, data: { answers: [null, 'Regen'] } })).ok, true);
  await wait(1800); // automatische Sicherung der neuen Sitzung
  const kept = JSON.parse(fs.readFileSync(path.join(dir, 'daten', 'states', R.id, '_vorher.json'), 'utf8'));
  assert.deepEqual(kept.subs[gap.id]['robust-b2'], ['verdunstet', null]);

  // „Änderungen übernehmen“: Eine aufgelöste Quizfrage ohne Antworten zeigt nach einer Änderung nicht sofort die neue Lösung
  await emit(host, 'host:slide', quiz.id);
  await emit(host, 'host:quiz', { slideId: quiz.id, action: 'start' });
  await emit(host, 'host:quiz', { slideId: quiz.id, action: 'reveal' });
  assert.equal((await emit(host, 'host:state')).aggs[quiz.id].phase, 'revealed');
  const changed = JSON.parse(JSON.stringify(R)); changed.slides[1].options[0].text = 'doch';
  await api(`/lessons/${R.id}`, { method: 'PUT', body: JSON.stringify(changed) });
  const ap = await emit(host, 'host:applyLesson', R.id);
  assert.equal(ap.ok, true);
  assert.notEqual(ap.aggs[quiz.id].phase, 'revealed');
  host.emit('host:stop');
  await wait(80);

  // Sicherung und Planung mit deutschen Anführungszeichen vor einem Komma: gültiges JSON bleibt unangetastet
  const backup = JSON.stringify({ format: 'plenum-sicherung', lessons: [{ title: 'Zitat', slides: [{ type: 'info', title: '„Hallo“, sagte er', cards: [{ title: 'A', text: 'Begriffe: „Kraft“, „Energie“' }] }] }] });
  const pr = await (await api('/import/parse', { method: 'POST', body: JSON.stringify({ text: backup }) })).json();
  assert.ok(Array.isArray(pr.bundle) && pr.bundle.length === 1, JSON.stringify(pr).slice(0, 300));
  assert.equal(pr.bundle[0].lesson.slides[0].title, '„Hallo“, sagte er');
});

test('Gelöschte Lektion: ihre Karte in der Themenserie wird wieder zum Platzhalter', async () => {
  const A = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson: { title: 'Bleibt', slides: [{ type: 'title', title: 'Bleibt' }] } }) })).json();
  const B = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson: { title: 'Geht', slides: [{ type: 'title', title: 'Geht' }] } }) })).json();
  const N = await (await api('/series', { method: 'POST', body: JSON.stringify({}) })).json();
  const put = await api(`/series/${N.id}`, { method: 'PUT', body: JSON.stringify({ ...N, title: 'Reihe', cards: [{ id: 'k-eins1', col: 0, row: 0, title: 'Bleibt', lesson: A.id }, { id: 'k-zwei2', col: 0, row: 1, title: 'Geht', lesson: B.id }] }) });
  assert.equal(put.status, 200);
  assert.equal((await (await api(`/lessons/${B.id}`, { method: 'DELETE' })).json()).ok, true);
  const S2 = await (await api(`/series/${N.id}`)).json();
  assert.equal(S2.cards.length, 2); assert.equal(S2.links.length, 1);
  const gone = S2.cards.find((c) => c.title === 'Geht');
  assert.ok(gone && !gone.lesson, 'Karte ist wieder ein Platzhalter');
  // Platz in der Serie für den KI-Auftrag – nur für die Lehrkraft
  assert.equal((await fetch(`${base}/api/host/series/${N.id}/context?card=k-zwei2`)).status, 403);
  const ctx = await (await api(`/series/${N.id}/context?card=k-zwei2`)).json();
  assert.equal(ctx.index, '2'); assert.equal(ctx.total, 2); assert.equal(ctx.title, 'Reihe');
  assert.equal(ctx.topics[0].lesson, true); assert.ok(ctx.topics[0].outline.length >= 1 && /Bleibt/.test(ctx.topics[0].outline[0]));
  assert.equal(ctx.topics[1].current, true);
  assert.equal((await api(`/series/${N.id}/context?card=nix`)).status, 404);
  assert.deepEqual(await (await api(`/lessons/${A.id}/series`)).json(), [{ id: N.id, title: 'Reihe' }]);
  assert.equal((await (await api(`/series/${N.id}/context?lesson=${A.id}`)).json()).index, '1');
  assert.equal(S2.cards.find((c) => c.title === 'Bleibt').lesson, A.id);
  await api(`/series/${N.id}`, { method: 'DELETE' }); await api(`/lessons/${A.id}`, { method: 'DELETE' });
});

test('Unvollständige Folien (Hörbeispiel ohne Adresse) werden in der Übersicht gezählt', async () => {
  const P = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson: { title: 'Barock', slides: [{ type: 'title', title: 'Barock' }, { type: 'video', title: 'Hörbeispiel: Kanon in D', search: 'Kanon in D – Johann Pachelbel' }, { type: 'video', title: 'Film', url: 'https://youtu.be/abc123XYZ00' }] } }) })).json();
  assert.equal(P.slides.length, 3);
  const meta = async () => (await (await api('/lessons')).json()).find((l) => l.id === P.id);
  assert.equal((await meta()).todo, 1);
  P.slides[1].url = 'https://youtu.be/def456UVW11';
  await api(`/lessons/${P.id}`, { method: 'PUT', body: JSON.stringify(P) });
  assert.equal((await meta()).todo, 0);
  await api(`/lessons/${P.id}`, { method: 'DELETE' });
});

test('Themenserie: Lektion anhängen und wieder lösen (Übersicht mit Stapeln)', async () => {
  const mk = async (title) => (await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson: { title, slides: [{ type: 'title', title }] } }) })).json());
  const [A, B, C] = [await mk('Eins'), await mk('Zwei'), await mk('Drei')];
  const N = await (await api('/series', { method: 'POST', body: JSON.stringify({}) })).json();
  assert.equal((await fetch(`${base}/api/host/series/${N.id}/append`, { method: 'POST' })).status, 403);
  for (const L of [A, B, C]) assert.equal((await (await api(`/series/${N.id}/append`, { method: 'POST', body: JSON.stringify({ lesson: L.id }) })).json()).ok, true);
  assert.equal((await api(`/series/${N.id}/append`, { method: 'POST', body: JSON.stringify({ lesson: A.id }) })).status, 400, 'doppelt abgelehnt');
  assert.equal((await api(`/series/${N.id}/append`, { method: 'POST', body: JSON.stringify({ lesson: 'gibt-es-nicht' }) })).status, 400);
  let S = await (await api(`/series/${N.id}`)).json();
  assert.deepEqual(S.cards.map((c) => [c.title, c.col, c.row]), [['Eins', 0, 0], ['Zwei', 0, 1], ['Drei', 0, 2]]);
  assert.equal(S.links.length, 2);
  // Mitte herauslösen: Karte weg, die Lücke schließt sich
  assert.equal((await (await api(`/series/${N.id}/detach`, { method: 'POST', body: JSON.stringify({ lesson: B.id }) })).json()).cards, 2);
  S = await (await api(`/series/${N.id}`)).json();
  assert.deepEqual(S.links.map((l) => [S.cards.find((c) => c.id === l.from).title, S.cards.find((c) => c.id === l.to).title]), [['Eins', 'Drei']]);
  // als Platzhalter behalten
  await api(`/series/${N.id}/detach`, { method: 'POST', body: JSON.stringify({ lesson: C.id, keep: true }) });
  S = await (await api(`/series/${N.id}`)).json();
  assert.equal(S.cards.length, 2); assert.ok(!S.cards.find((c) => c.title === 'Drei').lesson);
  await api(`/series/${N.id}`, { method: 'DELETE' });
  for (const L of [A, B, C]) await api(`/lessons/${L.id}`, { method: 'DELETE' });
});

test('Port belegt → nächster Port im Bereich', async () => {
  const blocker = net.createServer().listen(3190, '127.0.0.1');
  await new Promise((r) => blocker.once('listening', r));
  const S2 = await startServer({ port: 3190, host: '127.0.0.1', token: 'x', lessonsDir: path.join(dir, 'l2'), dataDir: path.join(dir, 'd2'), samplesDir: path.join(dir, 'keine'), log: { error() {} } });
  assert.equal(S2.port, 3191);
  S2.close(); blocker.close();
});

test('Reihenfolge, Paare verbinden, Kurzantwort: Import, Antworten, Auswertung', async () => {
  const { TYPES, resolveType, SELF_TYPES, CHECK_TYPES } = await import('../shared/types/index.js');
  const { shortOk, mixed } = await import('../shared/types/exercises.js');
  const { normalizeLesson } = await import('../shared/schema.js');
  assert.deepEqual(['Reihenfolge', 'paare verbinden', 'Kurzantwort', 'matching'].map(resolveType), ['order', 'match', 'short', 'match']);
  assert.ok(['order', 'match', 'short'].every((t) => SELF_TYPES.includes(t) && CHECK_TYPES.includes(t)));
  assert.ok(CHECK_TYPES.includes('gap') && CHECK_TYPES.includes('quiz') && !SELF_TYPES.includes('gap'));
  const { lesson: L, errors } = normalizeLesson({ title: 'T', slides: [
    { type: 'order', title: 'O', question: 'Ordne.', items: ['a', 'b', 'c'] },
    { type: 'match', title: 'M', question: 'Verbinde.', pairs: [{ left: 'l1', right: 'r1' }, { left: 'l2', right: 'r2' }, { left: 'l3', right: 'r3' }] },
    { type: 'short', title: 'S', question: 'Wie viel?', answers: ['3,5 kg', 'dreieinhalb'] },
    { type: 'order', title: 'zu kurz', question: 'Ordne.', items: ['a'] }] }, {});
  assert.equal(L.slides.length, 3, 'Reihenfolge mit einem Eintrag fällt weg');
  assert.ok(errors.length >= 1);
  const [o, m, s] = L.slides;
  // gemischt, aber nie in der richtigen Reihenfolge
  for (const cid of ['a', 'b', 'c', 'd', 'e', 'f']) { const d = TYPES.order.toStudent(o, { cid }); assert.notDeepEqual(d.items.map((x) => x.i), [0, 1, 2]); assert.deepEqual(d.items.map((x) => x.i).sort(), [0, 1, 2]); }
  assert.deepEqual(mixed([1], 'x'), [1]);
  assert.equal(TYPES.order.accept(o, { order: [0, 1, 1] }), null, 'keine Anordnung');
  assert.equal(TYPES.order.accept(o, { order: [0, 1] }), null);
  assert.deepEqual(TYPES.order.accept(o, { order: [1, 0, 2] }), [1, 0, 2]);
  const ao = TYPES.order.aggregate(o, { x: [0, 1, 2], y: [1, 0, 2], kaputt: 'nein' });
  assert.deepEqual([ao.students, ao.done, ao.ok, ao.total, ao.items.map((i) => i.right)], [2, 2, 4, 6, [1, 1, 2]]);
  assert.equal(TYPES.match.accept(m, { answers: [0, 0, 1] }), null);
  assert.deepEqual(TYPES.match.aggregate(m, { x: [0, 2, 1] }).items.map((i) => i.right), [1, 0, 0]);
  assert.deepEqual(TYPES.match.toStudent(m, { cid: 'q' }).left, ['l1', 'l2', 'l3']);
  // Kurzantwort: Schreibweisen
  for (const t of ['3,5 kg', '3.5 KG', ' 3,5  kg. ', 'Dreieinhalb']) assert.ok(shortOk(s, t), t);
  for (const t of ['35 kg', '', '3,5']) assert.ok(!shortOk(s, t), t);
  assert.equal(TYPES.short.accept(s, { text: '   ' }), null);
  assert.equal(TYPES.short.accept(s, { text: ' 3,5   kg ' }), '3,5 kg');
  const as = TYPES.short.aggregate(s, { a: '3.5 kg', b: '4', c: '4 ', d: '7' });
  assert.deepEqual([as.n, as.ok, as.total, as.wrong.map((w) => [w.text, w.n])], [4, 1, 4, [['4', 2], ['7', 1]]]);
});

test('Rätsel: Kreuzworträtsel und Wortsuche – Gitter, Import, Antworten', async () => {
  const { crossword, wordsearch, puzzleWord, puzzleOf, wsCells } = await import('../shared/puzzle.js');
  const { TYPES, resolveType } = await import('../shared/types/index.js');
  const { puzzleActive } = await import('../shared/types/exercises.js');
  const { normalizeLesson } = await import('../shared/schema.js');
  const { worksheetOf } = await import('../shared/handout.js');
  assert.equal(puzzleWord(' Groß-Stadt 2 '), 'GROSSSTADT');
  assert.equal(puzzleWord('Öl'), 'ÖL');
  const sets = [['Verdunstung', 'Kondensation', 'Niederschlag', 'Wolke', 'Regen', 'Sonne', 'Grundwasser', 'Quelle', 'Fluss', 'Meer'], ['Geige', 'Bratsche', 'Cello', 'Kontrabass', 'Flöte', 'Oboe', 'Klarinette', 'Fagott', 'Trompete', 'Horn', 'Posaune', 'Pauke'], ['Nomen', 'Verb', 'Adjektiv', 'Artikel']];
  for (const set of sets) {
    const list = set.map((w) => ({ word: puzzleWord(w), clue: `Hinweis ${w}` }));
    const c = crossword(list);
    assert.deepEqual(c.skipped, [], `alle Wörter im Kreuzworträtsel: ${set[0]}`);
    assert.ok(c.w <= 15 && c.h <= 15);
    // jedes Wort liegt an seiner Stelle; kein Feld gehört zu keinem Wort
    const used = new Set();
    for (const e of c.entries) for (let k = 0; k < e.word.length; k++) { const x = e.x + (e.dir === 'a' ? k : 0), y = e.y + (e.dir === 'd' ? k : 0); assert.equal(c.rows[y][x], e.word[k]); used.add(`${x},${y}`); }
    assert.equal(c.rows.flat().filter(Boolean).length, used.size);
    // keine zufälligen Nachbarn: jede waagrechte/senkrechte Buchstabenfolge ab zwei Feldern ist ein Eintrag
    const runs = (rows) => rows.flatMap((r) => r.map((ch) => ch || ' ').join('').split(' ').filter((t) => t.length > 1));
    const cols = Array.from({ length: c.w }, (_, x) => c.rows.map((r) => r[x]));
    assert.deepEqual([...runs(c.rows), ...runs(cols)].sort(), c.entries.map((e) => e.word).sort());
    // Nummern: von links oben gezählt, ein Feld – eine Nummer
    assert.deepEqual([...new Set(c.entries.map((e) => e.nr))], Array.from({ length: new Set(c.entries.map((e) => `${e.x},${e.y}`)).size }, (_, i) => i + 1));
    assert.deepEqual(crossword(list), c, 'gleiche Wörter – gleiches Gitter');
    const w = wordsearch(list);
    assert.deepEqual(w.skipped, []);
    assert.ok(w.size <= 14 && w.rows.length === w.size && w.rows.every((r) => r.length === w.size && r.every((ch) => /^[A-ZÄÖÜ]$/.test(ch))));
    for (const p of w.placed) assert.equal(wsCells(p).map(([x, y]) => w.rows[y][x]).join(''), p.word);
    assert.ok(w.placed.every((p) => p.dx >= 0 && (p.dx || p.dy > 0)), 'nur vorwärts lesbar');
    assert.deepEqual(wordsearch(list), w);
  }
  // Import: Synonyme bestimmen die Art; unpassende Wörter fallen weg
  assert.deepEqual(['Kreuzworträtsel', 'wortsuche', 'Rätsel'].map(resolveType), ['puzzle', 'puzzle', 'puzzle']);
  const W = [{ word: 'Wolke', clue: 'am Himmel' }, { word: 'Regen', clue: 'fällt' }, { word: 'Sonne', clue: 'wärmt' }, { word: 'Meer', clue: 'salzig' }];
  const r = normalizeLesson({ title: 'T', slides: [
    { type: 'Wortsuche', title: 'A', words: [...W, { word: 'Zu langes Wort mit Leerzeichen', clue: 'x' }, { word: 'wolke', clue: 'doppelt' }] },
    { type: 'puzzle', art: 'Kreuzworträtsel', title: 'B', words: [...W, { word: 'Xyz', clue: 'passt nirgends' }] },
    { type: 'kreuzwort', title: 'C', words: W.map((x) => ({ word: x.word })) }] }, {});
  const [a, b] = r.lesson.slides;
  assert.equal(r.lesson.slides.length, 2, 'Kreuzworträtsel ohne Hinweise fällt weg');
  assert.deepEqual([a.variant, a.words.length, b.variant, b.words.map((x) => x.word)], ['wordsearch', 4, 'crossword', ['Wolke', 'Regen', 'Sonne', 'Meer']]);
  assert.ok(r.repairs.some((n) => /Xyz.*nicht ins Kreuzworträtsel/.test(n)) && r.repairs.some((n) => /doppelt/.test(n)));
  assert.deepEqual(puzzleActive(b), [0, 1, 2, 3]);
  // Antworten und Auswertung
  const P = TYPES.puzzle;
  assert.equal(P.accept(b, { answers: ['x'] }), null);
  assert.deepEqual(P.accept(b, { answers: ['wolke', null, ' Sonne ', 5] }), ['WOLKE', null, 'SONNE', null]);
  const ag = P.aggregate(b, { x: ['WOLKE', 'REGEN', 'SONNE', 'MEER'], y: ['WOLKE', null, 'FALSCH', null], z: [null, null, null, null] });
  assert.deepEqual([ag.students, ag.done, ag.ok, ag.total, ag.items.map((i) => i.right)], [2, 1, 5, 8, [2, 1, 1, 1]]);
  assert.equal(P.toStudent(b, {}).pz, puzzleOf(b));
  // Arbeitsblatt
  const ws = worksheetOf(r.lesson).blocks;
  assert.deepEqual(ws.map((x) => [x.kind, x.nr, !!x.pz.ws, !!x.pz.cw]), [['wpuzzle', 1, true, false], ['wpuzzle', 2, false, true]]);
});

test('Fernbedienung: Timer, Video, Tafelmodus', async () => {
  const lesson = { title: 'Fern2', slides: [
    { type: 'task', title: 'Auftrag', tasks: [{ text: 'Lies den Text.' }], minutes: 3 },
    { type: 'video', title: 'Film', url: 'https://www.youtube.com/watch?v=abcdefghijk' },
    { type: 'poll', title: 'Umfrage', question: 'Was magst du?', options: ['Rot', 'Blau', 'Grün'] },
    { type: 'wordcloud', title: 'Wolke', question: 'Ein Wort?', maxWords: 2 },
    { type: 'scale', title: 'Skala', statements: ['Ich lese gern.', 'Ich rechne gern.'], steps: 4, minLabel: 'nein', maxLabel: 'ja' },
    { type: 'quiz', title: 'Quiz', question: 'Q?', options: [{ text: 'a', correct: true }, { text: 'b', correct: false }], time: 20, points: 1000 }] };
  const L = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson }) })).json();
  const host = await conn(true); sockets.push(host);
  const phone = await conn(false); sockets.push(phone);
  const pairNow = async () => { const o = await emit(host, 'host:remoteOpen'); assert.ok((await emit(phone, 'remote:pair', o.key)).ok); };
  await emit(host, 'host:present', { lessonId: L.id });
  await pairNow();
  let st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.timer, { min: 3, left: null });
  assert.equal((await emit(phone, 'remote:timer', { slideId: L.slides[0].id, action: 'reset' })).ok, false);
  await emit(phone, 'remote:timer', { slideId: L.slides[0].id, action: 'start' });
  st = await emit(phone, 'remote:state');
  assert.ok(st.cur.timer.left > 170000 && st.cur.timer.left <= 180000, 'Timer läuft drei Minuten');
  await emit(phone, 'remote:timer', { slideId: L.slides[0].id, action: 'add' });
  assert.ok((await emit(phone, 'remote:state')).cur.timer.left > 230000, 'eine Minute mehr');
  await emit(phone, 'remote:timer', { slideId: L.slides[0].id, action: 'stop' });
  assert.equal((await emit(phone, 'remote:state')).cur.timer.left, null);
  await emit(phone, 'remote:slide', 'next');
  st = await emit(phone, 'remote:state');
  assert.equal(st.cur.video, 'youtube'); assert.equal(st.cur.timer, undefined);
  await emit(phone, 'remote:slide', 'next');
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.poll, { multi: false, split: false, cmp: false, n: 0 }); assert.equal(st.cur.count, undefined, 'mit Geräten wird nicht gezählt');
  await emit(host, 'host:stop');

  // Tafelmodus: zählen, eintippen, Teams
  await emit(host, 'host:present', { lessonId: L.id, board: { teams: ['Rot', 'Blau'] } });
  await pairNow();
  await emit(phone, 'remote:slide', L.slides[2].id);
  st = await emit(phone, 'remote:state');
  assert.deepEqual([st.board, st.teams, st.turn], [true, ['Rot', 'Blau'], 0]);
  assert.deepEqual(st.cur.count, { options: ['Rot', 'Blau', 'Grün'], groups: [['a', '', [0, 0, 0]]] });
  assert.equal((await emit(phone, 'remote:boardCounts', { slideId: L.slides[0].id, counts: [1, 2, 3] })).ok, false, 'nur die aktuelle Folie');
  assert.equal((await emit(phone, 'remote:boardCounts', { slideId: L.slides[2].id, counts: [4, 0, 7] })).ok, true);
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.count.groups[0][2], [4, 0, 7]); assert.equal(st.cur.poll.n, 11);
  await emit(phone, 'remote:slide', 'next');
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.add, { max: 25, what: 'Begriff' });
  assert.equal((await emit(phone, 'remote:boardAdd', { slideId: L.slides[3].id, data: { words: ['Sonne'] } })).ok, true);
  assert.deepEqual((await emit(host, 'host:state')).aggs[L.slides[3].id].words.map((w) => w.text), ['Sonne']);
  await emit(phone, 'remote:slide', 'next');
  await emit(phone, 'remote:boardCounts', { slideId: L.slides[4].id, counts: [[1, 0, 2, 0], [0, 0, 0, 3]] });
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.scale.counts, [[1, 0, 2, 0], [0, 0, 0, 3]]); assert.equal(st.cur.scale.steps, 4);
  await emit(phone, 'remote:slide', 'next');
  const ch = once(phone, 'remote:changed');
  assert.equal((await emit(phone, 'remote:boardTeam', 1)).ok, true); assert.notEqual(await ch, 'TIMEOUT');
  assert.equal((await emit(phone, 'remote:state')).turn, 1);
  assert.equal((await emit(phone, 'remote:boardTeam', 5)).ok, false);
  await emit(host, 'host:stop');
});

test('Fernbedienung: Kopplung, Rechte, Trennen', async () => {
  const { createRemote, REMOTE_TTL, REMOTE_TRIES } = await import('../server/remote.js');
  // Kopplung für sich: einmalig, läuft ab, sperrt nach Fehlversuchen
  let t = 0; const R = createRemote({ now: () => t });
  assert.equal(R.pair('x').error, 'expired', 'ohne offene Kopplung');
  let o = R.open();
  assert.match(o.code, /^\d{6}$/); assert.ok(o.key.length >= 20);
  assert.deepEqual(R.pair('000000x'), { ok: false, error: 'wrong', left: REMOTE_TRIES - 1 });
  const p = R.pair(` ${o.code.slice(0, 3)} ${o.code.slice(3)} `);
  assert.ok(p.ok && p.secret.length >= 40 && R.check(p.secret) && !R.check(p.secret + 'x') && !R.check('') && !R.check(undefined));
  assert.equal(R.pair(o.key).error, 'expired', 'Schlüssel gilt nur einmal');
  o = R.open(); t = REMOTE_TTL + 1; assert.equal(R.pair(o.key).error, 'expired', 'abgelaufen');
  o = R.open(); for (let i = 1; i < REMOTE_TRIES; i++) assert.equal(R.pair('nein').error, 'wrong');
  assert.equal(R.pair('nein').error, 'locked'); assert.equal(R.pair(o.key).error, 'locked', 'das gesperrte Gerät kommt auch mit dem richtigen Schlüssel nicht mehr hinein');
  assert.ok(R.check(p.secret), 'eine misslungene neue Kopplung trennt das gekoppelte Gerät nicht');
  assert.equal(R.pair(o.code, 'anderes-geraet').ok, true, 'ein anderes Gerät kann die Kopplung der Lehrkraft nicht ungültig machen');
  o = R.open(); for (let i = 0; i < 40; i++) R.pair('000000x', `g${i}`);
  assert.equal(R.pair(o.code, 'neu').error, 'wrong', 'nach vielen Fehlversuchen im Netz gilt der Code nicht mehr');
  assert.equal(R.pair(o.key, 'neu2').ok, true, '… der Schlüssel aus dem QR-Code schon');
  R.close(); assert.ok(!R.check(p.secret));

  // Im Dienst
  const lesson = { title: 'Fern', slides: [{ type: 'title', title: 'Eins', notes: 'Begrüßung nicht vergessen' }, { type: 'wordcloud', title: 'Wolke', question: 'Ein Wort?', maxWords: 2, approval: true }, { type: 'quiz', title: 'Quiz', question: 'Q?', options: [{ text: 'a', correct: true }, { text: 'b', correct: false }], time: 20, points: 1000 }] };
  const L = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson }) })).json();
  const host = await conn(true); sockets.push(host);
  await emit(host, 'host:stop');
  assert.equal((await fetch(`${base}/remote`)).status, 200, 'die Seite selbst ist offen');
  const phone = await conn(false); sockets.push(phone);
  assert.deepEqual(await emit(phone, 'remote:pair', '123456'), { ok: false, error: 'none' }, 'ohne Präsentation keine Kopplung');
  assert.equal((await emit(host, 'host:remoteOpen')).ok, false);
  await emit(host, 'host:present', { lessonId: L.id });
  assert.deepEqual(await emit(phone, 'remote:state'), { ok: false, error: 'closed' }, 'ungekoppelt keine Rechte');
  assert.deepEqual(await emit(phone, 'remote:slide', 'next'), { ok: false, error: 'closed' });
  assert.equal(await Promise.race([emit(phone, 'host:remoteOpen'), wait(300).then(() => 'TIMEOUT')]), 'TIMEOUT', 'ein Gerät kann die Kopplung nicht selbst öffnen');
  const offer = await emit(host, 'host:remoteOpen');
  const gotPaired = once(host, 'remote');
  const pr = await emit(phone, 'remote:pair', offer.key);
  assert.ok(pr.ok && pr.secret);
  assert.deepEqual(await gotPaired, { paired: true });
  let st = await emit(phone, 'remote:state');
  assert.deepEqual([st.presenting, st.title, st.index, st.cur.title, st.cur.notes, st.slides.length], [true, 'Fern', 0, 'Eins', 'Begrüßung nicht vergessen', 3]);
  // blättern: Beamer und Fernbedienung erfahren es
  const moved = once(host, 'slideChanged'), changed = once(phone, 'remote:changed');
  await emit(phone, 'remote:slide', 'next');
  assert.equal((await moved).slideId, L.slides[1].id); assert.notEqual(await changed, 'TIMEOUT');
  // Freigabe: Antworten ohne Spitznamen und Kennungen
  const kid = await student('kind-fern-1');
  await emit(kid.s, 'nick', 'Geheimname');
  await emit(kid.s, 'submit', { slideId: L.slides[1].id, data: { words: ['Regen'] } });
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.mod.map((x) => [x.text, x.visible]), [['Regen', false]]);
  assert.ok(!/Geheimname|kind-fern-1/.test(JSON.stringify(st)), 'weder Spitzname noch Gerätekennung');
  await emit(phone, 'remote:moderate', { slideId: L.slides[1].id, action: 'show', key: st.cur.mod[0].key });
  assert.equal((await emit(phone, 'remote:state')).cur.mod[0].visible, true);
  assert.equal((await emit(phone, 'remote:moderate', { slideId: L.slides[1].id, action: 'löschen' })).ok, false);
  // Quiz und „Alle folgen“; Auswertung wird ans Präsentationsfenster gereicht
  await emit(phone, 'remote:slide', L.slides[2].id);
  await emit(phone, 'remote:quiz', { slideId: L.slides[2].id, action: 'start' });
  assert.equal((await emit(phone, 'remote:state')).cur.quiz.phase, 'ready');
  assert.equal((await emit(phone, 'remote:quiz', { slideId: L.slides[2].id, action: 'reset' })).ok, false, 'Zurücksetzen läuft nicht über die Quiz-Steuerung');
  await emit(phone, 'remote:sync', false); assert.equal((await emit(host, 'host:state')).sync, false);
  const ev = once(host, 'remoteEval'); await emit(phone, 'remote:eval'); assert.deepEqual(await ev, { slideId: L.slides[2].id, view: 'stats' });
  for (const [v, want] of [['solution', 'solution'], ['stats', 'stats'], ['<b>x', 'stats'], [{ a: 1 }, 'stats']]) { const e2 = once(host, 'remoteEval'); await emit(phone, 'remote:eval', v); assert.equal((await e2).view, want); }
  // Erweiterte Steuerung: Befehle ans Präsentationsfenster nur aus der festen Liste, nur für die aktuelle Folie, nur einfache Werte
  const q = L.slides[2].id;
  const cmd = once(host, 'remoteCmd'); await emit(phone, 'remote:host', { slideId: q, cmd: 'videoSeek', arg: -10 });
  assert.deepEqual(await cmd, { slideId: q, cmd: 'videoSeek', arg: -10 });
  for (const bad of [{ slideId: q, cmd: 'exit' }, { slideId: q, cmd: 'resetLocal' }, { slideId: L.slides[0].id, cmd: 'chart', arg: 'pie' }, { slideId: q, cmd: 'chart', arg: 'x'.repeat(41) }, { slideId: q, cmd: 'chart', arg: { a: 1 } }, null])
    assert.equal((await emit(phone, 'remote:host', bad)).ok, false, JSON.stringify(bad));
  const anyCmd = once(host, 'remoteCmd'); await emit(phone, 'remote:host', { cmd: 'full' }); assert.equal((await anyCmd).cmd, 'full', 'Vollbild gilt für das Fenster, nicht für eine Folie');
  // Anzeigezustand des Präsentationsfensters: nur bekannte Schlüssel kommen bei der Fernbedienung an
  const viewCh = once(phone, 'remote:changed');
  await emit(host, 'host:view', { slideId: q, full: true, join: false, chart: 'pie', pct: true, name: 'Geheimname', gaps: 2, html: '<b>' });
  assert.notEqual(await viewCh, 'TIMEOUT');
  st = await emit(phone, 'remote:state');
  assert.deepEqual(st.cur.view, { slideId: q, pct: true, join: false, full: true, gaps: 2, chart: 'pie' }); assert.equal(st.full, true);
  assert.equal(st.cur.reset, true);
  // Zurücksetzen (am Smartphone mit Rückfrage): Antworten der aktuellen Folie weg, das Fenster räumt seine Reste auf
  assert.equal((await emit(phone, 'remote:reset', L.slides[1].id)).ok, false, 'nur die aktuelle Folie');
  const rl = once(host, 'remoteCmd'); await emit(phone, 'remote:reset', q);
  assert.deepEqual(await rl, { slideId: q, cmd: 'resetLocal', arg: null });
  assert.equal((await emit(phone, 'remote:state')).cur.quiz.phase, 'idle');
  // Stand speichern mit Namen
  assert.equal((await emit(phone, 'remote:save', '')).ok, false);
  assert.equal((await emit(phone, 'remote:save', 'Klasse 4a')).slot.name, 'Klasse 4a');
  assert.equal((await emit(phone, 'remote:state')).slot, 'Klasse 4a');
  assert.equal((await emit(phone, 'remote:save')).ok, true, 'ohne Namen: unter dem bisherigen');
  // Tafelmodus-Befehle gibt es mit Geräten nicht
  assert.equal((await emit(phone, 'remote:boardCounts', { slideId: q, counts: [1] })).ok, false);
  assert.equal((await emit(phone, 'remote:boardTeam', 0)).ok, false);
  // keine Rechte der Lehrkraft
  assert.equal(await Promise.race([emit(phone, 'host:state'), wait(300).then(() => 'TIMEOUT')]), 'TIMEOUT');
  assert.equal((await fetch(`${base}/api/host/lessons`, { headers: { cookie: `plenum_host=${pr.secret}` } })).status, 403);
  // neu verbinden mit dem Geheimnis; ein fremdes Gerät mit falschem Geheimnis bleibt draußen
  const withAuth = (remote) => new Promise((r) => { const s = ioc(base, { transports: ['websocket'], forceNew: true, auth: { remote } }); sockets.push(s); s.on('connect', () => r(s)); });
  const again = await withAuth(pr.secret);
  assert.equal((await emit(again, 'remote:state')).presenting, true);
  const bad = await withAuth('falsch');
  assert.equal((await emit(bad, 'remote:state')).error, 'closed');
  // zweites Gerät mit demselben QR-Code: abgewiesen
  assert.equal((await emit(bad, 'remote:pair', offer.key)).error, 'expired');
  // neu koppeln ersetzt das alte Gerät
  const offer2 = await emit(host, 'host:remoteOpen');
  const kicked = once(phone, 'remote:closed');
  const p2 = await emit(bad, 'remote:pair', offer2.code);
  assert.ok(p2.ok); assert.notEqual(await kicked, 'TIMEOUT');
  assert.equal((await emit(phone, 'remote:state')).error, 'closed'); assert.equal((await emit(bad, 'remote:state')).presenting, true);
  // trennen am Computer, und: Ende der Präsentation beendet den Zugang
  const closed = once(bad, 'remote:closed');
  await emit(host, 'host:remoteClose');
  assert.notEqual(await closed, 'TIMEOUT'); assert.equal((await emit(bad, 'remote:state')).error, 'closed');
  const offer3 = await emit(host, 'host:remoteOpen'); const p3 = await emit(bad, 'remote:pair', offer3.key);
  assert.equal((await emit(bad, 'remote:state')).presenting, true);
  await emit(host, 'host:stop');
  assert.equal((await emit(bad, 'remote:state')).error, 'closed');
  await emit(host, 'host:present', { lessonId: L.id });
  assert.equal((await emit(bad, 'remote:state')).error, 'closed', 'das Geheimnis gilt in der nächsten Präsentation nicht mehr');
  assert.ok(!S.remote.check(p3.secret));
  await emit(host, 'host:stop');
});

test('Bildsuche: Treffer beider Bibliotheken, nur erlaubte Adressen, nur für die Lehrkraft', async () => {
  const { createImageSearch, fromCommons, fromOpenverse } = await import('../server/imagesearch.js');
  const commons = { continue: { gsroffset: 24 }, query: { pages: {
    2: { pageid: 2, title: 'File:Kreislauf.svg', index: 2, imageinfo: [{ width: 800, height: 379, mime: 'image/svg+xml', thumburl: 'https://thumb.wikimedia.org/x/330px-Kreislauf.svg.png', url: 'https://upload.wikimedia.org/x/Kreislauf.svg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Kreislauf.svg', extmetadata: { Artist: { value: '<a href="//x">Eva &amp; Adam</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } } }] },
    1: { pageid: 1, title: 'File:Regen klein.jpg', index: 1, imageinfo: [{ width: 640, height: 480, mime: 'image/jpeg', thumburl: 'https://thumb.wikimedia.org/x/330px-Regen.jpg', url: 'https://upload.wikimedia.org/x/Regen.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Regen.jpg', extmetadata: { LicenseShortName: { value: 'Public domain' } } }] },
    3: { pageid: 3, title: 'File:Film.tiff', index: 3, imageinfo: [{ width: 9, height: 9, mime: 'image/tiff', thumburl: 'https://thumb.wikimedia.org/x/330px-Film.jpg', url: 'https://upload.wikimedia.org/x/Film.tiff' }] },
    4: { pageid: 4, title: 'File:Unsicher.png', index: 4, imageinfo: [{ width: 9, height: 9, mime: 'image/png', thumburl: 'http://thumb.wikimedia.org/x/330px-U.png', url: 'http://upload.wikimedia.org/x/U.png' }] } } } };
  const c = fromCommons(commons);
  assert.equal(c.more, true);
  assert.deepEqual(c.items.map((x) => [x.id, x.title, x.author, x.license, x.full, x.credit]), [
    ['c1', 'Regen klein', '', 'gemeinfrei', 'https://upload.wikimedia.org/x/Regen.jpg', 'gemeinfrei, Wikimedia Commons'],
    ['c2', 'Kreislauf', 'Eva & Adam', 'CC BY-SA 4.0', 'https://thumb.wikimedia.org/x/1280px-Kreislauf.svg.png', 'Bild: Eva & Adam, CC BY-SA 4.0, Wikimedia Commons']], 'in Trefferreihenfolge; TIFF und unverschlüsselte Adressen fallen weg; SVG als gerendertes Bild');
  const o = fromOpenverse({ page: 1, page_count: 3, results: [
    { id: 'abc', title: 'Water cycle', url: 'https://live.staticflickr.com/1/a_b.jpg', thumbnail: 'https://api.openverse.org/v1/images/abc/thumb/', creator: 'menteblu61', license: 'by-nc-nd', license_version: '2.0', license_url: 'https://creativecommons.org/licenses/by-nc-nd/2.0/', source: 'flickr', foreign_landing_url: 'https://www.flickr.com/photos/x/1', width: 1024, height: 681 },
    { id: 'def', title: 'Old map', url: 'https://example.org/map.jpg', thumbnail: 'https://api.openverse.org/v1/images/def/thumb/', creator: '', license: 'cc0', license_version: '1.0', source: 'rijksmuseum' },
    { id: 'bad', title: 'x', url: 'https://example.org/x.jpg', thumbnail: 'https://api.openverse.org/v1/images/bad/thumb/', mature: true }] });
  assert.deepEqual(o.items.map((x) => x.credit), ['Bild: menteblu61, CC BY-NC-ND 2.0, flickr (über Openverse)', 'CC0, rijksmuseum (über Openverse)']);
  assert.equal(o.more, true);

  // Abruf nach außen: Suchbegriff, neutraler Absender – und nur Adressen aus der Suche werden durchgereicht
  const calls = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const res = (body, type, status = 200) => new Response(body, { status, headers: { 'content-type': type } });
  const fetchImpl = async (url, opt) => {
    calls.push({ url: String(url), ua: opt.headers['User-Agent'] });
    if (String(url).startsWith('https://commons.wikimedia.org/w/api.php')) return res(JSON.stringify(commons), 'application/json');
    if (String(url).startsWith('https://api.openverse.org/v1/images/?')) return res('zu viele', 'text/plain', 429);
    if (String(url) === 'https://upload.wikimedia.org/x/Regen.jpg') return res(png, 'image/png');
    if (String(url) === 'https://thumb.wikimedia.org/x/330px-Regen.jpg') return res('<html>', 'text/html');
    return res('nein', 'text/plain', 404);
  };
  const I = createImageSearch({ version: '9.9', fetchImpl });
  assert.deepEqual(await I.search('commons', 'x'), { items: [], more: false }, 'zu kurzer Begriff: keine Anfrage');
  assert.equal(calls.length, 0);
  await assert.rejects(I.file('https://upload.wikimedia.org/x/Regen.jpg'), /nicht aus der letzten Suche/, 'vor einer Suche wird nichts durchgereicht');
  const r = await I.search('commons', '  Wasser   Kreislauf ', 2);
  assert.equal(r.items.length, 2);
  const u = new URL(calls[0].url);
  assert.equal(u.searchParams.get('gsrsearch'), 'Wasser Kreislauf filetype:bitmap|drawing'); assert.equal(u.searchParams.get('gsroffset'), '24');
  assert.equal(calls[0].ua, 'Plenum/9.9 (Unterrichtssoftware)');
  assert.ok(!/tobias|gatterbauer|@/i.test(JSON.stringify(calls)), 'keine Angaben zur Person');
  const f = await I.file('https://upload.wikimedia.org/x/Regen.jpg');
  assert.deepEqual([f.mime, f.data.length], ['image/png', png.length]);
  await assert.rejects(I.file('https://thumb.wikimedia.org/x/330px-Regen.jpg'), /kein Bild/, 'nur Bilder');
  await assert.rejects(I.file('https://upload.wikimedia.org/x/Film.tiff'), /nicht aus der letzten Suche/, 'aussortierte Treffer bleiben gesperrt');
  await assert.rejects(I.file('http://127.0.0.1:3180/api/host/lessons'), /nicht aus der letzten Suche/);
  await assert.rejects(I.search('openverse', 'water'), /keine weiteren Anfragen/);

  // Im Dienst: nur mit Token; abschaltbar
  assert.equal((await fetch(`${base}/api/host/images/search?src=commons&q=wasser`)).status, 403);
  assert.equal((await fetch(`${base}/api/host/images/file?u=x`)).status, 403);
  assert.equal((await api('/images/file?u=' + encodeURIComponent('https://upload.wikimedia.org/x/Regen.jpg'))).status, 403, 'ohne vorherige Suche nichts');
  assert.deepEqual(await (await api('/images/search?src=commons&q=a')).json(), { items: [], more: false });
  assert.equal((await (await api('/settings', { method: 'PUT', body: JSON.stringify({ imageSearch: false }) })).json()).imageSearch, false);
  const off = await api('/images/search?src=commons&q=wasser');
  assert.equal(off.status, 403); assert.match((await off.json()).error, /abgeschaltet/);
  await api('/settings', { method: 'PUT', body: JSON.stringify({ imageSearch: true }) });
});

test('Ausschnitt eines Fotos (focus) bleibt erhalten, begrenzt und nur bei eigenen Bildern', async () => {
  const { normalizeLesson } = await import('../shared/schema.js');
  const media = { a: { mime: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', w: 1, h: 1, name: 'a.png' } };
  const g = (graphic) => normalizeLesson({ title: 'T', media, slides: [{ type: 'title', title: 'T', graphic }] }, {}).lesson.slides[0].graphic;
  assert.deepEqual(g({ src: 'media:a', focus: { x: 20, y: 133 } }).focus, { x: 20, y: 100 });
  assert.equal(g({ src: 'media:a', focus: { x: 50, y: 50 } }).focus, undefined, 'Mitte ist der Normalfall');
  assert.equal(g({ src: 'media:a', focus: 'oben' }).focus, undefined);
  assert.equal(g({ src: 'lib:buch', focus: { x: 1, y: 1 } }).focus, undefined);
});

test('Website-Folie: Adresse nur bei diesem Typ an die Geräte, Rahmen-Seite nur für eingetragene Adressen', async () => {
  const { webInfo } = await import('../shared/types/content.js');
  assert.deepEqual(webInfo('https://www.scratch.mit.edu/projects/editor/'), { url: 'https://www.scratch.mit.edu/projects/editor/', host: 'scratch.mit.edu', show: 'scratch.mit.edu/projects/editor' });
  for (const bad of ['', 'javascript:alert(1)', 'file:///c:/x', 'https://localhost', 'kein link']) assert.equal(webInfo(bad), null, bad);

  const P = await (await api('/import/parse', { method: 'POST', body: JSON.stringify({ text: JSON.stringify({ title: 'Scratch', slides: [
    { type: 'Webseite', title: 'Mit Knopf', url: 'scratch.mit.edu/projects/editor', label: 'Scratch öffnen', intro: 'Baue ein Programm.', tasks: ['Katze bewegen'] },
    { type: 'web', title: 'In der Folie', url: 'https://example.org/app?x=1&y="2"', embed: true },
    { type: 'link', title: 'Platzhalter' },
    { type: 'web', title: 'Kaputt', url: 'javascript:alert(1)' }] }) }) })).json();
  assert.deepEqual(P.lesson.slides.map((s) => [s.type, s.url || '']), [['web', 'https://scratch.mit.edu/projects/editor'], ['web', 'https://example.org/app?x=1&y=%222%22'], ['web', '']], 'Synonyme, https ergänzt, ungültige Adresse fällt weg');
  assert.ok(P.errors.some((e) => /Adresse der Website ist ungültig/.test(e)));
  assert.ok(P.repairs.some((e) => /Platzhalter für eine Website/.test(e)));
  const saved = await (await api('/import/commit', { method: 'POST', body: JSON.stringify({ lesson: P.lesson, mode: 'new' }) })).json();
  assert.equal((await (await api('/lessons')).json()).find((x) => x.id === saved.id).todo, 1, 'Folie ohne Adresse gilt als unvollständig');

  // QR-Code für den Beamer: nur für die Lehrkraft, nur gültige Adressen
  assert.equal((await fetch(`${base}/api/host/qr/web?u=${encodeURIComponent('https://scratch.mit.edu')}`)).status, 403);
  const qr = await api(`/qr/web?u=${encodeURIComponent('https://scratch.mit.edu')}`);
  assert.equal(qr.status, 200); assert.match(await qr.text(), /^<svg/);
  assert.equal((await api(`/qr/web?u=${encodeURIComponent('javascript:alert(1)')}`)).status, 400);

  await emit(host, 'host:stop');
  const st = await emit(host, 'host:present', { lessonId: saved.id });
  const [knopf, rahmen, leer] = st.lesson.slides;
  // Ohne laufende Folie mit „embed“ gibt es keine Rahmen-Seite
  const none = await fetch(`${base}/web/${knopf.id}`);
  assert.equal(none.status, 404); assert.match(none.headers.get('content-security-policy'), /frame-src 'none'/);
  assert.equal((await fetch(`${base}/web/gibtsnicht`)).status, 404);
  // Vorschau im Editor: nur die Lehrkraft darf eine Adresse mitgeben, alle anderen bekommen nur die Adresse der Folie
  assert.equal((await fetch(`${base}/web/${knopf.id}?u=${encodeURIComponent('https://boese.example/x')}`)).status, 404);
  const pv = await fetch(`${base}/web/vorschau?u=${encodeURIComponent('https://turbowarp.org/editor')}`, { headers: { cookie: `plenum_host=${TOKEN}` } });
  assert.equal(pv.status, 200); assert.ok((await pv.text()).includes('<iframe src="https://turbowarp.org/editor"'));
  const fr = await fetch(`${base}/web/${rahmen.id}`), body = await fr.text();
  assert.equal(fr.status, 200);
  assert.match(fr.headers.get('content-security-policy'), /default-src 'none'.*frame-src https: http:.*frame-ancestors 'self'/);
  assert.ok(body.includes('<iframe src="https://example.org/app?x=1&amp;y=%222%22"') && /sandbox="[^"]*allow-scripts/.test(body) && !/allow-top-navigation/.test(body), body);
  // Die Seiten von Plenum selbst dürfen weiterhin nichts von außen einbetten
  assert.match((await fetch(`${base}/`)).headers.get('content-security-policy'), /frame-src 'self';/);

  const a = await student('webAAAAAA');
  assert.deepEqual(a.r.slide.data, { title: 'Mit Knopf', url: 'https://scratch.mit.edu/projects/editor', host: 'scratch.mit.edu', label: 'Scratch öffnen', intro: 'Baue ein Programm.', tasks: ['Katze bewegen'], embed: false });
  host.emit('host:slide', rahmen.id); await wait(80);
  const b = (await emit(a.s, 'join', { cid: 'webAAAAAA', proto: 1 })).slide;
  assert.deepEqual([b.type, b.data.embed, b.data.url, b.hidden], ['web', true, 'https://example.org/app?x=1&y=%222%22', false]);
  host.emit('host:slide', leer.id); await wait(80);
  assert.deepEqual((({ url, embed }) => [url, embed])((await emit(a.s, 'join', { cid: 'webAAAAAA', proto: 1 })).slide.data), ['', false]);
  await emit(host, 'host:stop');
  assert.equal((await fetch(`${base}/web/${rahmen.id}`)).status, 404, 'nach der Präsentation gibt es die Rahmen-Seite nicht mehr');
});

test('Links in Texten: Adresse oder [Text](Adresse), nur http/https, nichts Eingeschleustes', async () => {
  const { md } = await import('../public/js/core/dom.js');
  const A = (href, text) => `<a class="tlink" href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  assert.equal(String(md('Öffne https://scratch.mit.edu/projects/editor. Dann **los**!')), `Öffne ${A('https://scratch.mit.edu/projects/editor', 'scratch.mit.edu/projects/editor')}. Dann <b>los</b>!`);
  assert.equal(String(md('Siehe [Scratch](https://scratch.mit.edu/x?a=1&b=2) und www.geogebra.org/classic, ok?')), `Siehe ${A('https://scratch.mit.edu/x?a=1&amp;b=2', 'Scratch')} und ${A('https://www.geogebra.org/classic', 'geogebra.org/classic')}, ok?`);
  assert.equal(String(md('(https://de.wikipedia.org/wiki/Wasser) „https://orf.at“')), `(${A('https://de.wikipedia.org/wiki/Wasser', 'de.wikipedia.org/wiki/Wasser')}) „${A('https://orf.at', 'orf.at')}“`);
  for (const bad of ['[x](javascript:alert(1))', 'javascript:alert(1)', 'ftp://x.y/z', 'http://a', 'www.x', 'a@b.at']) assert.ok(!/<a /.test(String(md(bad))), bad);
  assert.equal(String(md('<a href="https://x.at">x</a>')), `&lt;a href=&quot;${A('https://x.at', 'x.at')}&quot;&gt;x&lt;/a&gt;`, 'eingefügtes HTML bleibt Text');
  const evil = String(md('[B](https://b.at/"onclick="x) [<img src=x>](https://c.at)'));
  assert.ok(!/"onclick|<img/.test(evil) && (evil.match(/<a /g) || []).length === 2, evil);
});

test('Jahresplan: Themenserien in einer Reihe – anlegen, ordnen, eine Serie nur in einem Plan, weiter über die Seriengrenze', async () => {
  const { normalizePlan, nextInPlan } = await import('../shared/plan.js');
  const n = normalizePlan({ title: '  Mathe 2b  ', items: [{ series: 'S1', span: '  Sept. – Okt. ' }, { series: 'S1' }, { series: 'kaputt!' }, { id: 'e1', series: 'S2' }, 'x'] });
  assert.equal(n.title, 'Mathe 2b'); assert.deepEqual(n.items.map((x) => [x.series, x.span || '']), [['S1', 'Sept. – Okt.'], ['S2', '']], 'doppelte und ungültige Einträge fallen weg');
  assert.equal(normalizePlan({ format: 'plenum-serie' }), null); assert.equal(normalizePlan({ version: 99 }), null);

  assert.equal((await fetch(`${base}/api/host/plans`)).status, 403);
  const mk = async (title) => (await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson: { title, slides: [{ type: 'title', title }] } }) })).json());
  const ser = async (title, cards) => (await (await api('/series', { method: 'POST', body: JSON.stringify({ series: { title, layout: 'rows', cards } }) })).json());
  const [A1, A2, B1, B2, C1] = [await mk('A1'), await mk('A2'), await mk('B1'), await mk('B2'), await mk('C1')];
  const SA = await ser('Brüche', [{ col: 0, row: 0, title: 'A1', lesson: A1.id }, { col: 0, row: 1, title: 'A2', lesson: A2.id }]);
  const SB = await ser('Prozente', [{ col: 0, row: 0, title: 'Einstieg' }, { col: 0, row: 1, title: 'B1', lesson: B1.id }, { col: 1, row: 1, title: 'B2', lesson: B2.id }]);
  const SC = await ser('Zinsen', [{ col: 0, row: 0, title: 'C1', lesson: C1.id }]);
  const SE = await ser('Leer', []);
  let P = await (await api('/plans', { method: 'POST', body: '{}' })).json();
  assert.equal(P.format, 'plenum-jahresplan'); assert.equal(P.title, 'Neuer Jahresplan'); assert.equal(P.items.length, 0);
  P = await (await api(`/plans/${P.id}`, { method: 'PUT', body: JSON.stringify({ ...P, title: 'Mathe 2b', items: [{ series: SA.id, span: 'Sept.–Okt.' }, { series: SE.id }, { series: SB.id }, { series: 'gibt-es-nicht' }] }) })).json();
  assert.deepEqual(P.items.map((x) => x.series), [SA.id, SE.id, SB.id], 'Serien, die es nicht gibt, fallen weg');
  assert.equal(P.items[0].span, 'Sept.–Okt.');
  assert.equal((await api('/plans/falsch', { method: 'PUT', body: JSON.stringify(P) })).status, 400);
  assert.equal(fs.readdirSync(path.join(dir, 'lektionen')).filter((f) => f.endsWith('.plenumplan')).length, 1);
  // eine Serie liegt in höchstens einem Jahresplan
  const P2 = await (await api('/plans', { method: 'POST', body: JSON.stringify({ plan: { title: 'Zweiter', items: [{ series: SB.id }, { series: SC.id }] } }) })).json();
  assert.deepEqual(P2.items.map((x) => x.series), [SB.id, SC.id]);
  assert.deepEqual((await (await api(`/plans/${P.id}`)).json()).items.map((x) => x.series), [SA.id, SE.id], 'aus dem ersten Plan genommen');
  P = await (await api(`/plans/${P.id}`, { method: 'PUT', body: JSON.stringify({ ...(await (await api(`/plans/${P.id}`)).json()), items: [{ series: SA.id }, { series: SE.id }, { series: SB.id }, { series: SC.id }] }) })).json();
  assert.equal((await (await api(`/plans/${P2.id}`)).json()).items.length, 0);
  // Nach dem letzten Thema einer Serie: weiter mit der nächsten Serie des Plans (leere Serie und Platzhalter übersprungen, zwei Themen zur Wahl)
  const next = async (id) => (await (await api(`/lessons/${id}/next`)).json());
  assert.deepEqual((await next(A1.id)).map((g) => [g.seriesTitle, g.planTitle || '', g.next.map((x) => x.title)]), [['Brüche', '', ['A2']]], 'innerhalb der Serie wie bisher');
  assert.deepEqual((await next(A2.id)).map((g) => [g.seriesId, g.seriesTitle, g.planTitle, g.after, g.next.map((x) => [x.title, x.skipped])]), [[SB.id, 'Prozente', 'Mathe 2b', 'Brüche', [['B1', ['Einstieg']], ['B2', ['Einstieg']]]]]);
  assert.deepEqual((await next(B1.id)).map((g) => [g.seriesTitle, g.next.map((x) => x.title)]), [['Zinsen', ['C1']]]);
  assert.deepEqual(await next(C1.id), [], 'nach dem letzten Thema des Plans kommt nichts');
  assert.equal(nextInPlan({ items: [] }, 'x', () => null), null);
  // Sicherung enthält die Jahrespläne; gelöschte Serie verschwindet aus dem Plan; Plan löschen lässt die Serien stehen
  const bak = await (await api('/backup')).json();
  assert.ok(bak.plans.some((p) => p.id === P.id && p.items.length === 4));
  const { parseImport } = await import('../server/aiimport.js');
  const back = parseImport(JSON.stringify(bak), {});
  assert.ok(back.plans.some((p) => p.title === 'Mathe 2b'), 'Sicherung wird mit Jahresplänen gelesen');
  await api(`/series/${SE.id}`, { method: 'DELETE' });
  assert.deepEqual((await (await api(`/plans/${P.id}`)).json()).items.map((x) => x.series), [SA.id, SB.id, SC.id]);
  assert.equal((await (await api(`/plans/${P.id}`, { method: 'DELETE' })).json()).ok, true);
  assert.equal((await api(`/plans/${P.id}`)).status, 404);
  assert.equal((await api(`/series/${SA.id}`)).status, 200, 'die Themenserien bleiben erhalten');
  await api(`/plans/${P2.id}`, { method: 'DELETE' });
  for (const s of [SA, SB, SC]) await api(`/series/${s.id}`, { method: 'DELETE' });
  for (const l of [A1, A2, B1, B2, C1]) await api(`/lessons/${l.id}`, { method: 'DELETE' });
});

test('Jahresplan mit KI: Auftrag nennt Lehrplan und Rahmen; aus der Antwort entstehen Themenserien, Zeiträume und der Plan', async () => {
  const { buildYearPrompt, yearFromPlan } = await import('../shared/yearplan.js');
  const p = buildYearPrompt({ subject: 'Mathematik', grade: '6. Schulstufe', school: 'Mittelschule', hours: 4, weeks: 36, notes: 'Schularbeiten im November und April', attach: true });
  assert.match(p, /Fach: Mathematik/); assert.match(p, /Schulstufe: 6\. Schulstufe/); assert.match(p, /Schulart: Mittelschule/); assert.match(p, /Land \/ Lehrplan: Österreich/);
  assert.match(p, /Wochenstunden: 4/); assert.match(p, /rund 122 planbare Unterrichtseinheiten/); assert.match(p, /Schularbeiten im November/);
  assert.match(p, /aktuell gültigen Lehrplan/); assert.match(p, /hängt den Lehrplan .* an diese Nachricht an/); assert.match(p, /Erfinde keine Paragrafen/); assert.match(p, /"serien"/); assert.match(p, /"lehrplan"/); assert.match(p, /"zeitraum"/);
  const p2 = buildYearPrompt({ subject: 'Biologie', grade: '5. Schulstufe' });
  assert.match(p2, /Rufe den Lehrplan im Original ab/); assert.match(p2, /ris\.bka\.gv\.at/); assert.ok(!/Wochenstunden:/.test(p2) && !/Schulart:/.test(p2));
  const answer = { titel: 'Mathematik 2. Klasse', fach: 'Mathematik', schulstufe: '2. Klasse', beschreibung: 'Rationale Zahlen und Geometrie.', hinweis: 'Geprüft am angehängten Lehrplan.', serien: [
    { titel: 'Bruchrechnen', zeitraum: 'Sept.–Okt.', lehrplan: 'Zahlen und Maße: mit Bruchzahlen rechnen', beschreibung: 'Brüche verstehen.', themen: [{ titel: 'Was ist ein Bruch?', notiz: 'Einstieg', inhalte: ['Zähler', 'Nenner'] }, { titel: 'Erweitern und Kürzen' }] },
    { titel: 'Leer', themen: [] },
    { titel: 'Prozentrechnen', zeitraum: 'Nov.–Dez.', themen: ['Grundbegriffe', 'Prozentwert'] }] };
  const r = yearFromPlan(answer, { subject: 'Mathematik', grade: '6. Schulstufe' });
  assert.equal(r.errors.length, 0); assert.equal(r.plan.title, 'Mathematik 2. Klasse'); assert.equal(r.plan.grade, '6. Schulstufe', 'die gewählte Schulstufe gilt, nicht die der Antwort');
  assert.equal(r.hint, 'Geprüft am angehängten Lehrplan.');
  assert.deepEqual(r.series.map((x) => [x.series.title, x.span, x.curriculum, x.series.cards.map((c) => c.title)]), [['Bruchrechnen', 'Sept.–Okt.', 'Zahlen und Maße: mit Bruchzahlen rechnen', ['Was ist ein Bruch?', 'Erweitern und Kürzen']], ['Prozentrechnen', 'Nov.–Dez.', '', ['Grundbegriffe', 'Prozentwert']]]);
  assert.match(r.series[0].series.description, /Brüche verstehen\. Lehrplan: Zahlen und Maße/); assert.equal(r.series[0].series.cards[0].scope, 'Zähler; Nenner'); assert.equal(r.series[0].series.grade, '6. Schulstufe');
  assert.ok(r.notes.some((n) => /„Leer“ hat keine Themen/.test(n)) && r.notes.some((n) => /fehlt der Lehrplanbezug/.test(n)));
  assert.equal(yearFromPlan({ foo: 1 }).plan, null); assert.equal(yearFromPlan({ serien: [{ titel: 'x', themen: [] }] }).plan, null);
  // Dienst: Vorschau und Anlegen – nur für die Lehrkraft
  const text = 'Gerne!\n```json\n' + JSON.stringify(answer) + '\n```';
  assert.equal((await fetch(`${base}/api/host/plans/plan`, { method: 'POST' })).status, 403);
  const pre = await (await api('/plans/plan', { method: 'POST', body: JSON.stringify({ text, subject: 'Mathematik', grade: '6. Schulstufe' }) })).json();
  assert.deepEqual(pre.series.map((s) => [s.title, s.span, s.topics.length]), [['Bruchrechnen', 'Sept.–Okt.', 2], ['Prozentrechnen', 'Nov.–Dez.', 2]]); assert.equal(pre.plan.title, 'Mathematik 2. Klasse');
  assert.equal((await api('/plans/fromplan', { method: 'POST', body: JSON.stringify({ text: 'kein JSON' }) })).status, 400);
  const before = (await (await api('/series')).json()).length;
  const P = await (await api('/plans/fromplan', { method: 'POST', body: JSON.stringify({ text, subject: 'Mathematik', grade: '6. Schulstufe' }) })).json();
  assert.equal(P.format, 'plenum-jahresplan'); assert.deepEqual(P.items.map((x) => x.span || ''), ['Sept.–Okt.', 'Nov.–Dez.']);
  const made = await (await api('/series')).json();
  assert.equal(made.length, before + 2);
  const S1 = await (await api(`/series/${P.items[0].series}`)).json();
  assert.equal(S1.title, 'Bruchrechnen'); assert.equal(S1.cards.length, 2); assert.ok(S1.cards.every((c) => !c.lesson));
  await api(`/plans/${P.id}`, { method: 'DELETE' });
  for (const it of P.items) await api(`/series/${it.series}`, { method: 'DELETE' });
});

test('Fernbedienung: Zwischenfrage', async () => {
  const lesson = { title: 'Zwischen', slides: [
    { type: 'title', title: 'Nur am Beamer' },
    { type: 'poll', title: 'Umfrage', question: 'Was magst du?', options: ['Rot', 'Blau'] }] };
  const L = await (await api('/lessons', { method: 'POST', body: JSON.stringify({ lesson }) })).json();
  const host = await conn(true); sockets.push(host);
  const phone = await conn(false); sockets.push(phone);
  const pairNow = async () => { const o = await emit(host, 'host:remoteOpen'); assert.ok((await emit(phone, 'remote:pair', o.key)).ok); };
  await emit(host, 'host:present', { lessonId: L.id });
  const a = await student('quick-kind-a'), b = await student('quick-kind-b');
  assert.equal(L.slides.length, 2); assert.equal(a.r.slide.hidden, true, 'Titelfolie bleibt am Beamer');
  // ohne Kopplung und von Schülergeräten aus geht nichts
  assert.equal((await emit(a.s, 'remote:quick', { action: 'start', kind: 'yesno' })).ok, false);
  await pairNow();
  assert.equal((await emit(phone, 'remote:quick', { action: 'start', kind: 'frei' })).ok, false, 'nur feste Arten');
  assert.equal((await emit(phone, 'remote:quick', { action: 'start', kind: 'constructor' })).ok, false);
  assert.equal((await emit(phone, 'remote:state')).quick, null);

  const pa = once(a.s, 'slide'), hq = once(host, 'quick');
  assert.equal((await emit(phone, 'remote:quick', { action: 'start', kind: 'yesmaybe' })).ok, true);
  const p = await pa, q = await hq;
  assert.equal(p.quick, true); assert.equal(p.type, 'poll'); assert.equal(p.hidden, false); assert.equal(p.index, 0, 'Zähler bleibt bei der eigentlichen Folie');
  assert.deepEqual(p.data.options, ['Ja', 'Teilweise', 'Nein']); assert.equal(p.data.title, 'Zwischenfrage');
  assert.equal(q.show, false); assert.match(q.id, /^_q\d+$/);
  // Antworten zählen, Ergebnis am Smartphone sofort
  assert.equal((await emit(a.s, 'submit', { slideId: p.id, data: { choices: [0] } })).ok, true);
  assert.equal((await emit(b.s, 'submit', { slideId: p.id, data: { choices: [2] } })).ok, true);
  assert.equal((await emit(b.s, 'submit', { slideId: p.id, data: { choices: [7] } })).ok, false);
  let st = await emit(phone, 'remote:state');
  assert.deepEqual([st.quick.counts, st.quick.n, st.quick.show, st.quick.mean], [[1, 0, 1], 2, false, null]);
  assert.equal(JSON.stringify(st).includes('quick-kind'), false, 'keine Gerätekennungen am Smartphone');
  assert.deepEqual((await emit(host, 'host:state')).quick.agg.counts, { 0: 1, 2: 1 });
  // Ergebnis zeigen und verbergen
  const hs = once(host, 'quick');
  await emit(phone, 'remote:quick', { action: 'show' });
  assert.equal((await hs).show, true);
  await emit(phone, 'remote:quick', { action: 'hide' });
  assert.equal((await emit(phone, 'remote:state')).quick.show, false);
  // nichts davon landet im gespeicherten Stand
  await emit(host, 'host:saveAs', 'Zwischenstand');
  const saved = (await emit(host, 'host:states')).find((x) => x.name === 'Zwischenstand');
  assert.equal(saved.votes, 0, 'Stimmen der Zwischenfrage werden nicht gespeichert');
  // Beenden: Geräte bekommen wieder ihre Folie
  const back = once(a.s, 'slide'), he = once(host, 'quick');
  assert.equal((await emit(phone, 'remote:quick', { action: 'stop' })).ok, true);
  const pb = await back;
  assert.equal(pb.id, L.slides[0].id); assert.equal(pb.quick, undefined); assert.equal(await he, null);
  assert.equal((await emit(a.s, 'submit', { slideId: p.id, data: { choices: [0] } })).ok, false, 'nach dem Beenden keine Antworten mehr');
  assert.equal((await emit(phone, 'remote:quick', { action: 'stop' })).ok, false);
  // Skala mit Durchschnitt; neue Kennung, damit keine alte Auswahl hängen bleibt
  const p2w = once(a.s, 'slide');
  await emit(phone, 'remote:quick', { action: 'start', kind: 'scale5' });
  const p2 = await p2w;
  assert.notEqual(p2.id, p.id); assert.deepEqual(p2.data.options, ['1', '2', '3', '4', '5']); assert.ok(p2.data.mine == null);
  await emit(a.s, 'submit', { slideId: p2.id, data: { choices: [4] } });
  await emit(b.s, 'submit', { slideId: p2.id, data: { choices: [1] } });
  assert.equal((await emit(phone, 'remote:state')).quick.mean, 3.5);
  // ohne „Alle folgen“ bekommen sie trotzdem alle; Blättern am Gerät ist währenddessen gesperrt
  const syncPush = once(b.s, 'slide');
  await emit(host, 'host:sync', false);
  await syncPush;
  const p3w = once(b.s, 'slide');
  await emit(phone, 'remote:quick', { action: 'start', kind: 'yesno' });
  const p3 = await p3w;
  assert.equal(p3.quick, true); assert.deepEqual(p3.data.options, ['Ja', 'Nein']);
  a.s.emit('goto', L.slides[1].id);
  // Weiterblättern beendet die Zwischenfrage
  const p4w = once(b.s, 'slide'), h4 = once(host, 'quick');
  await emit(phone, 'remote:slide', 'next');
  assert.equal(await h4, null);
  const p4 = await p4w;
  assert.equal(p4.quick, undefined); assert.equal(p4.id, L.slides[1].id, 'danach wieder eine Folie der Lektion');
  st = await emit(phone, 'remote:state');
  assert.equal(st.quick, null); assert.equal(st.index, 1);
  await emit(host, 'host:stop');

  // Tafelmodus: Handzeichen der Zwischenfrage zählen
  await emit(host, 'host:present', { lessonId: L.id, board: { teams: [] } });
  await pairNow();
  await emit(phone, 'remote:quick', { action: 'start', kind: 'yesno' });
  st = await emit(phone, 'remote:state');
  assert.equal((await emit(phone, 'remote:boardCounts', { slideId: st.quick.id, counts: [12, 5] })).ok, true);
  st = await emit(phone, 'remote:state');
  assert.deepEqual([st.quick.counts, st.quick.n], [[12, 5], 17]);
  assert.equal((await emit(phone, 'remote:reset', st.quick.id)).ok, false);
  await emit(phone, 'remote:quick', { action: 'stop' });
  assert.equal((await emit(host, 'host:state')).quick, null);
  await emit(host, 'host:stop');
});
