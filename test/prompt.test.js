// KI-Prompt: enthält Vorgaben und nur die gewählten Typen; Beispiel und Vorlage sind gültige Lektionen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, buildRevisePrompt, templateJson, exampleLesson, DEFAULT_TYPES, parseVideos } from '../shared/prompt.js';
import { videoInfo, parseTime, cardIcon, cardColor } from '../shared/types/content.js';
import { normalizeLesson } from '../shared/schema.js';
import { TYPE_LIST } from '../shared/types/index.js';
import { scaleBefore } from '../shared/types/live.js';
import { parseLessonText } from '../server/aiimport.js';

test('Prompt: Thema, Umfang, Regeln und nur gewählte Typen', () => {
  const p = buildPrompt({ topic: 'Photosynthese', subject: 'Biologie', grade: '6. Schulstufe', count: 9, types: ['mc', 'poll', 'leaderboard'], notes: 'Schulgarten' });
  assert.match(p, /THEMA: Photosynthese/);
  assert.match(p, /genau 9 Folien/);
  assert.match(p, /Schulgarten/);
  assert.match(p, /Beispieldaten \(fiktiv\)/);
  assert.match(p, /"mc" – Multiple Choice/);
  assert.match(p, /"title" – Titelfolie/, 'Titelfolie ist immer dabei');
  assert.doesNotMatch(p, /"wordcloud" – /, 'nicht gewählte Typen fehlen');
  assert.doesNotMatch(p, /"leaderboard" – /, 'Rangliste ohne Quiz wird weggelassen');
  assert.ok(p.length < 12000, `Prompt zu lang: ${p.length}`);
});

test('Umfang: genau, von–bis oder offen', () => {
  const base = { topic: 'Wasser', types: ['mc'] };
  const r = buildPrompt({ ...base, countMode: 'range', countMin: 14, countMax: 8 });
  assert.match(r, /UMFANG: mindestens 8 und höchstens 14 Folien/); assert.match(r, /Mindestens 8 und höchstens 14 Folien./); assert.doesNotMatch(r, /[Gg]enau d+ Folien/);
  const o = buildPrompt({ ...base, countMode: 'open', count: 9 });
  assert.match(o, /UMFANG: so viele Folien, wie das Thema sinnvoll braucht/); assert.doesNotMatch(o, /[Gg]enau d+ Folien/);
  assert.match(buildPrompt({ ...base, countMode: 'range', countMin: 10, countMax: 10 }), /genau 10 Folien/);
  assert.match(buildPrompt({ ...base, count: 7 }), /genau 7 Folien/, 'ohne Angabe wie bisher');
  assert.match(templateJson({ ...base, countMode: 'range', countMin: 6, countMax: 9 })._anleitung, /mindestens 6 und höchstens 9 Folien/);
});

test('Material: Hinweis im Prompt, Aufträge zum Material als eigene Folie, Thema optional', () => {
  const material = { desc: 'Arbeitsblatt Brüche, Aufgaben 2–4' };
  const p = buildPrompt({ topic: '', count: 8, types: ['mc', 'poll'], material });
  assert.match(p, /THEMA: siehe angehängtes Material/);
  assert.match(p, /Ich hänge dir in diesem Chat Material an \(Fotos, Scans, Screenshots oder PDF\): Arbeitsblatt Brüche, Aufgaben 2–4/);
  assert.match(p, /„Zuerst am Arbeitsblatt: Aufgabe 2 und 3“/);
  assert.match(p, /"task" – Arbeitsauftrag/, 'Arbeitsauftrag wird für Material ergänzt');
  assert.match(p, /„Bitte die Dateien anhängen\.“/);
  assert.match(buildPrompt({ topic: 'X', material: { desc: '' } }), /Material an \(Fotos, Scans, Screenshots oder PDF\)\.\n/);
  const o = buildPrompt({ topic: 'X', types: ['mc'], material, materialUse: 'orient' });
  assert.match(o, /verweise nicht auf das Material/);
  assert.doesNotMatch(o, /"task" – /);
  assert.doesNotMatch(buildPrompt({ topic: 'X' }), /MATERIAL:/, 'ohne Material kein Abschnitt');
  assert.match(templateJson({ types: ['mc'], count: 5, material })._anleitung, /weiteren angehängten Dateien \(Arbeitsblatt Brüche, Aufgaben 2–4\)/);
});

test('Videos: Links aus dem Formular, eigener Abschnitt im Prompt, Video-Folie nur mit vorgegebenen Links', () => {
  const vids = parseVideos('1. https://www.youtube.com/watch?v=abc123XYZ00 – nur bis Minute 3\nkein Link\nyoutu.be/def456UVW11\nhttps://www.youtube.com/watch?v=abc123XYZ00');
  assert.deepEqual(vids, [{ url: 'https://www.youtube.com/watch?v=abc123XYZ00', note: 'nur bis Minute 3' }, { url: 'https://youtu.be/def456UVW11', note: '' }]);
  const p = buildPrompt({ topic: '', types: ['mc'], videos: vids });
  assert.match(p, /THEMA: siehe Videos/);
  assert.match(p, /VIDEOS:\nDiese Videos sollen in der Stunde vorkommen:\n1\. https:\/\/www\.youtube\.com\/watch\?v=abc123XYZ00 – nur bis Minute 3\n2\. https:\/\/youtu\.be\/def456UVW11/);
  assert.match(p, /erfinde nichts über seinen Inhalt/);
  assert.match(p, /"video" – Video/);
  assert.ok(p.includes('"url":"https://www.youtube.com/watch?v=abc123XYZ00"'), 'Beispiel nennt die echte Adresse');
  assert.doesNotMatch(p, /VIDEO_ID/);
  const none = buildPrompt({ topic: 'X', types: ['mc', 'video'] });
  // Ohne Links: kein Abschnitt VIDEOS, aber die Video-Folie als Platzhalter für Hör- und Videobeispiele (ohne Adresse, mit „search“)
  assert.doesNotMatch(none, /VIDEOS:|VIDEO_ID|"url":"/, 'ohne Links keine Adressen');
  assert.match(none, /"video" – Video/);
  assert.match(none, /Hör- und Videobeispiele .*eigene Folie vom Typ "video".*lass "url" weg.*"search".*Erfinde niemals eine Adresse/);
  assert.ok(none.includes('"search":"Der Wasserkreislauf – Erklärfilm für Kinder"'), 'Beispiel zeigt den Platzhalter');
  assert.match(buildPrompt({ topic: 'X' }), /"video" – Video/, 'auch in der Standardauswahl');
  const ph = normalizeLesson({ title: 'Barock', slides: [{ type: 'video', title: 'Hörbeispiel: Kanon in D', search: 'Kanon in D – Johann Pachelbel', tasks: ['Welche Instrumente hörst du?'] }, { type: 'video', title: 'Video: Die vier Jahreszeiten' }] }, {});
  assert.equal(ph.lesson.slides.length, 2, JSON.stringify(ph.errors));
  assert.equal(ph.lesson.slides[0].search, 'Kanon in D – Johann Pachelbel'); assert.ok(!ph.lesson.slides[0].url);
  assert.equal(ph.lesson.slides[1].search, 'Die vier Jahreszeiten', 'ohne „search“ dient der Titel');
  assert.ok(ph.repairs.some((x) => /Platzhalter für ein Video oder Hörbeispiel/.test(x)));
  const L = normalizeLesson(exampleLesson(['title', 'mc']), {}).lesson;
  const rp = buildRevisePrompt({ lesson: L, videos: vids.slice(0, 1) });
  assert.match(rp, /ÄNDERUNGSWUNSCH: Baue das Video in die Lektion ein\./);
  assert.match(rp, /"video" – Video/);
  assert.match(templateJson({ types: ['mc'], videos: vids })._anleitung, /Typ "video" ein \(Adresse unverändert\): https:\/\/www\.youtube\.com\/watch\?v=abc123XYZ00, https:\/\/youtu\.be\/def456UVW11/);
});

test('Video-Adressen: YouTube-Formen, Ausschnitt, Datei, fremde Seite, Ungültiges', () => {
  const a = videoInfo('https://www.youtube.com/watch?v=abc123XYZ00&t=1m30s', '', '4:05');
  assert.equal(a.kind, 'youtube'); assert.equal(a.id, 'abc123XYZ00'); assert.equal(a.from, 90); assert.equal(a.to, 245);
  assert.equal(a.embed, 'https://www.youtube-nocookie.com/embed/abc123XYZ00?rel=0&modestbranding=1&start=90&end=245');
  for (const u of ['https://youtu.be/abc123XYZ00', 'https://m.youtube.com/shorts/abc123XYZ00', 'https://www.youtube.com/embed/abc123XYZ00', 'https://www.youtube.com/live/abc123XYZ00?si=x']) assert.equal(videoInfo(u).id, 'abc123XYZ00', u);
  assert.equal(videoInfo('https://youtu.be/abc123XYZ00', '2:00').from, 120, 'Feld „Beginn“ geht vor');
  assert.equal(videoInfo('https://schule.example/film.mp4', '0:10', '0:20').src, 'https://schule.example/film.mp4#t=10,20');
  assert.equal(videoInfo('https://vimeo.com/12345').kind, 'link');
  for (const u of ['', 'javascript:alert(1)', 'file:///C:/x.mp4', 'kein link']) assert.equal(videoInfo(u).kind, 'none', u);
  assert.equal(parseTime('1:02:03'), 3723); assert.equal(parseTime('90'), 90); assert.equal(parseTime('abc'), 0);
  const r = normalizeLesson({ title: 'T', slides: [{ type: 'youtube', title: 'V', url: 'youtu.be/abc123XYZ00', start: '90', end: 'später' }, { type: 'video', title: 'X', url: 'javascript:alert(1)' }] }, {});
  assert.equal(r.lesson.slides.length, 1);
  assert.deepEqual([r.lesson.slides[0].type, r.lesson.slides[0].url, r.lesson.slides[0].start, r.lesson.slides[0].end], ['video', 'https://youtu.be/abc123XYZ00', '1:30', undefined]);
});

test('Beispiel und Vorlage sind gültige Lektionen (alle Typen)', () => {
  const all = TYPE_LIST.map((t) => t.type);
  const ex = normalizeLesson(exampleLesson(all), {});
  assert.deepEqual(ex.errors, []);
  assert.equal(ex.lesson.slides.length, all.length);
  const { _anleitung, ...tpl } = templateJson({ types: DEFAULT_TYPES, count: 10, topic: 'Wasser' });
  assert.match(_anleitung, /„Wasser“/);
  const r = normalizeLesson(tpl, {});
  assert.ok(r.lesson);
  assert.deepEqual(r.errors, []);
});

test('Überarbeiten: Prompt enthält Lektion mit IDs; Antwort behält IDs', () => {
  const L = normalizeLesson(exampleLesson(['title', 'mc', 'poll']), {}).lesson;
  const p = buildRevisePrompt({ lesson: L, wish: 'einfacher' });
  assert.match(p, /ÄNDERUNGSWUNSCH: einfacher/);
  assert.ok(p.includes(`"id":"${L.slides[1].id}"`));
  // simulierte Antwort: Folie 2 geändert, Folie 3 entfernt, neue Folie ohne id
  const ans = JSON.parse(JSON.stringify(L));
  ans.slides[1].title = 'Leichter: Wasser-Quiz';
  ans.slides.splice(2, 1);
  ans.slides.push({ type: 'wordcloud', section: L.sections[0].name, title: 'Neu', question: 'Begriffe?' });
  const r = parseLessonText('Hier ist die überarbeitete Lektion:\n```json\n' + JSON.stringify(ans) + '\n```');
  assert.ok(r.lesson);
  assert.equal(r.lesson.id, L.id);
  assert.equal(r.lesson.slides[1].id, L.slides[1].id);
  assert.equal(r.lesson.slides[1].title, 'Leichter: Wasser-Quiz');
  assert.ok(r.lesson.slides[2].id && r.lesson.slides[2].id !== L.slides[2].id);
});

test('Import: gerade Anführungszeichen und Zeilenumbrüche mitten im Text werden repariert', () => {
  const wrap = (text) => '```json\n{ "title": "Test", "slides": [\n {"type":"info","title":"A","cards":[{"title":"x","text":' + text + '}]},\n {"type":"mc","title":"Q","question":"Was heißt "der"?","options":[{"text":"Artikel, also "der", "die"","correct":true},{"text":"nichts","correct":false}]}\n]}\n```';
  const cases = [
    ['"Das Wort "der" ist ein Artikel."', 'Das Wort „der“ ist ein Artikel.'],
    ['"Er nennt es „das Diagramm" und\nschreibt weiter."', 'Er nennt es „das Diagramm“ und\nschreibt weiter.'],
    ['"Zitat: "Ende""', 'Zitat: „Ende“'],
    ['"a "b", c und d"', 'a „b“, c und d'],
  ];
  for (const [src, want] of cases) {
    const r = parseLessonText(wrap(src));
    assert.ok(r.lesson, r.errors.join(' '));
    assert.equal(r.lesson.slides[0].cards[0].text, want);
    assert.equal(r.lesson.slides[1].options[0].text, 'Artikel, also „der“, „die“');
    assert.match(r.repairs.join(' '), /Anführungszeichen oder Zeilenumbrüchen im Text repariert/);
  }
  // gültiges JSON mit „…“, im Text bleibt unverändert und ohne Reparaturhinweis
  const ok = parseLessonText('{"title":"T","slides":[{"type":"info","title":"A","cards":[{"title":"x","text":"„Hallo“, sagte sie."}]}]}');
  assert.equal(ok.lesson.slides[0].cards[0].text, '„Hallo“, sagte sie.');
  assert.doesNotMatch(ok.repairs.join(' '), /Anführungszeichen/);
  // nicht reparierbar: Meldung zeigt die Stelle
  const bad = parseLessonText('{"title":"T","slides":[{"type":"info","title":"A" "cards":[]}]}');
  assert.equal(bad.lesson, null); assert.match(bad.errors[0], /Stelle \(Zeile 1\): .*"title":"A" "cards"/);
});

test('Skala vorher/nachher: frühere Folie mit gleichen Aussagen und gleicher Stufenzahl', () => {
  const sc = (id, statements, steps = 5) => ({ id, type: 'scale', statements, steps });
  const L = { slides: [sc('a', ['Ich kann X.', 'Ich kenne Y.']), { id: 't', type: 'info' }, sc('b', ['Anderes']), sc('c', ['ich  kann x.', 'Neu', 'Ich kenne Y.']), sc('d', ['Ich kann X.'], 4)] };
  assert.deepEqual(scaleBefore(L, L.slides[3]), { slideId: 'a', index: 0, map: [0, -1, 1] });
  assert.equal(scaleBefore(L, L.slides[0]), null, 'die erste Skala hat keinen Vergleich');
  assert.equal(scaleBefore(L, L.slides[2]), null, 'andere Aussagen');
  assert.equal(scaleBefore(L, L.slides[4]), null, 'andere Stufenzahl');
});

test('Info-Karten: passendes Symbol aus Titel und Text, eigene Angaben gehen vor, Farben reihum', () => {
  const ic = (title, text = '', icon = '') => cardIcon({ title, text, icon });
  assert.equal(ic('Verdunsten', 'Die Sonne erwärmt Wasser.'), 'cloud');
  assert.equal(ic('Merke'), 'bulb'); assert.equal(ic('Achtung'), 'alert'); assert.equal(ic('Zeitleiste'), 'clock');
  assert.equal(ic('Pflanzen brauchen Licht'), 'leaf'); assert.equal(ic('Brüche addieren'), 'calc'); assert.equal(ic('Die Wahl'), 'vote');
  assert.equal(ic('Mozart', 'Er komponierte über 600 Werke.'), 'music', 'Stichwort im Text, wenn der Titel nichts hergibt');
  assert.equal(ic('Xyz', 'Qwertz'), 'info', 'ohne Treffer das neutrale Symbol');
  assert.equal(ic('Merke', '', 'heart'), 'heart', 'eigenes Symbol geht vor');
  assert.equal(ic('Erkenntnis'), 'search'); assert.notEqual(ic('Verlandung'), 'globe', 'nur Wortanfänge zählen');
  assert.equal(cardColor({ color: 'rose' }, 0, false, 'teal'), 'rose');
  assert.equal(cardColor({}, 0, false, 'teal'), '');
  const cols = [0, 1, 2, 3].map((i) => cardColor({}, i, true, 'teal'));
  assert.equal(cols[0], 'teal'); assert.equal(new Set(cols).size, 4, 'jede Karte eine andere Farbe');
  const L = normalizeLesson({ slides: [{ type: 'info', title: 'T', colors: 'ja', cards: [{ title: 'A', text: 'x', icon: 'leaf', color: 'amber' }, { title: 'B', icon: 'gibtsnicht', color: 'pink' }] }] }).lesson;
  assert.deepEqual(L.slides[0].cards.map((c) => [c.icon, c.color]), [['leaf', 'amber'], ['', '']]); assert.equal(L.slides[0].colors, true);
});

test('Themenserie mit KI planen: Lektion als Grundlage wird aufgeteilt statt eingebunden', async () => {
  const { buildSeriesPrompt } = await import('../shared/seriesplan.js');
  const plain = buildSeriesPrompt({ topic: 'Zelle', count: 5 });
  assert.ok(!/GRUNDLAGE/.test(plain) && /\n9\. Antworte ausschließlich/.test(plain) && /„beschreibung“ der Serie ist Pflicht: genau zwei kurze Sätze/.test(plain) && /„inhalte“: 3–5 Stichworte.*überschneidungsfrei/.test(plain) && /"inhalte": \[/.test(plain));
  const p = buildSeriesPrompt({ topic: '', count: 6, lessons: [{ id: 'a', title: 'Mikroskopieren' }], bases: [{ title: 'Die Zelle komplett', subject: 'Biologie', grade: '6', desc: 'Alles zur Zelle', texts: ['Aufbau der Zelle · Zellkern', 'Mitose in Phasen'] }] });
  assert.match(p, /GRUNDLAGE DER SERIE/);
  assert.match(p, /G1: Die Zelle komplett \(Biologie, 6\) – Alles zur Zelle/);
  assert.match(p, /Folie 2: Mitose in Phasen/);
  assert.match(p, /L1: Mikroskopieren/);
  assert.match(p, /ergibt sich aus der Grundlage: Die Zelle komplett/);
  assert.match(p, /\n10\. Verteile die Inhalte der Grundlage/);
  assert.match(p, /\n11\. Antworte ausschließlich/);
  assert.ok(!/"lektion": "G1"/.test(p));
});

test('Themenserie: Lektionen kennen ihren Platz – Kontext im Auftrag, Inhalte je Karte', async () => {
  const { normalizeSeries, seriesContext, CONTEXT_BUDGET } = await import('../shared/series.js');
  const { seriesFromPlan } = await import('../shared/seriesplan.js');
  const { seriesBlock } = await import('../shared/prompt.js');
  // Planung: „inhalte“ landen als Abgrenzung auf der Karte – auch bei eingebundenen Lektionen
  const plan = seriesFromPlan({ titel: 'Brüche', themen: [{ titel: 'Was ist ein Bruch?', notiz: 'Einstieg', inhalte: ['Zähler und Nenner', 'Bruchteile darstellen'] }, { titel: 'Erweitern und Kürzen', inhalte: 'gleichwertige Brüche; kürzen' }, { titel: 'Addieren', lektion: 'L1', inhalte: ['gleichnamige Brüche addieren'] }] }, { linear: true, lessons: [{ key: 'L1', id: 'Lplus', title: 'Brüche addieren' }] });
  assert.deepEqual(plan.series.cards.map((c) => c.scope), ['Zähler und Nenner; Bruchteile darstellen', 'gleichwertige Brüche; kürzen', 'gleichnamige Brüche addieren']);
  assert.equal(plan.series.cards[2].lesson, 'Lplus');
  // Karte mit Lektion behält Notiz und Inhalte
  const S = normalizeSeries({ title: 'Brüche', description: 'Vom Bruchbegriff zum Rechnen', cards: [
    { id: 'k-a', col: 0, row: 0, title: 'Was ist ein Bruch?', lesson: 'L-a', note: 'Einstieg', scope: 'Zähler und Nenner' },
    { id: 'k-b', col: 1, row: 0, title: 'Erweitern und Kürzen', scope: 'gleichwertige Brüche; kürzen' },
    { id: 'k-c', col: 2, row: 0, title: 'Addieren', scope: 'gleichnamige Brüche addieren' }], links: [{ from: 'k-a', to: 'k-b' }, { from: 'k-b', to: 'k-c' }] });
  assert.equal(S.cards[0].scope, 'Zähler und Nenner'); assert.equal(S.cards[0].note, 'Einstieg');
  const info = (id) => (id === 'L-a' ? { title: 'Was ist ein Bruch?', desc: 'Grundbegriffe', texts: ['Titel · Brüche im Alltag', 'Zähler und Nenner · Der Nenner sagt, in wie viele Teile geteilt wird', 'x'.repeat(900)] } : null);
  const ctx = seriesContext(S, { cardId: 'k-b' }, info);
  assert.equal(ctx.index, '2'); assert.equal(ctx.total, 3);
  assert.deepEqual(ctx.topics.map((t) => [t.nr, t.current, t.lesson]), [['1', false, true], ['2', true, false], ['3', false, false]]);
  assert.equal(ctx.topics[0].outline.length, 3); assert.ok(ctx.topics[0].outline[2].length <= 160, 'Auszug je Folie gekürzt');
  assert.equal(seriesContext(S, { cardId: 'gibt-es-nicht' }, info), null);
  assert.equal(seriesContext(S, { lessonId: 'L-a' }, info).topics[0].outline.length, 0, 'die eigene Lektion steht ohnehin im Auftrag');
  // viele Lektionen: der Aufbau bleibt insgesamt gedeckelt
  const big = normalizeSeries({ title: 'Lang', cards: Array.from({ length: 30 }, (_, i) => ({ id: 'k-' + i, col: i % 10, row: Math.floor(i / 10), title: 'T' + i, lesson: 'L-' + i })) });
  const bctx = seriesContext(big, { cardId: 'k-29' }, () => ({ title: 'x', desc: '', texts: Array.from({ length: 40 }, () => 'y'.repeat(400)) }));
  assert.ok(bctx.topics.reduce((n, t) => n + t.outline.join('').length, 0) <= CONTEXT_BUDGET * 4.5, 'Aufbau gedeckelt');
  assert.ok(bctx.topics[0].outline.length <= 30);
  // Auftrag für eine neue Lektion
  const p = buildPrompt({ topic: 'Erweitern und Kürzen', series: ctx });
  assert.match(p, /\n\nTHEMENSERIE:\nDiese Stunde ist Thema 2 von 3 der Themenserie „Brüche“ \(Vom Bruchbegriff zum Rechnen\)/);
  assert.match(p, /1\. \[davor, Lektion vorhanden\] Was ist ein Bruch\? – Einstieg \| Inhalte: Zähler und Nenner/);
  assert.match(p, /Aufbau der vorhandenen Lektion: \(1\) Titel · Brüche im Alltag \(2\) Zähler und Nenner/);
  assert.match(p, /→ 2\. \[DIESES THEMA\] Erweitern und Kürzen \| Inhalte: gleichwertige Brüche; kürzen/);
  assert.match(p, /3\. \[danach, geplant\] Addieren/);
  assert.match(p, /Behandle NUR die Inhalte dieses Themas/);
  assert.match(p, /Inhalte späterer Themen nicht vorwegnehmen/);
  assert.ok(p.indexOf('THEMENSERIE:') < p.indexOf('REGELN:'));
  assert.doesNotMatch(buildPrompt({ topic: 'Erweitern und Kürzen' }), /THEMENSERIE/);
  // Zusammenfassung für die Übersicht: Pflicht im Auftrag, im Beispiel vorgemacht
  assert.match(p, /"description": Zusammenfassung für die Übersicht der Lehrkraft – PFLICHT: genau zwei kurze Sätze/);
  assert.ok(p.includes('"description":"Die Klasse untersucht, wofür wir im Alltag Wasser verbrauchen.'));
  // Überarbeiten
  const L = normalizeLesson(exampleLesson(['title', 'mc']), {}).lesson;
  const rp = buildRevisePrompt({ lesson: L, wish: 'Überschneidungen entfernen', series: seriesContext(S, { lessonId: 'L-a' }, info) });
  assert.match(rp, /THEMENSERIE:\nDiese Stunde ist Thema 1 von 3/);
  assert.match(rp, /Kürze oder entferne Folien, deren Inhalt ein anderes Thema der Serie behandelt/);
  assert.doesNotMatch(buildRevisePrompt({ lesson: L }), /THEMENSERIE/);
  assert.match(rp, /Fehlt "description" oder passt sie nach der Überarbeitung nicht mehr, schreibe sie neu/);
  assert.equal(seriesBlock(null), '');
});
