// UI-Test der Aufgabentypen Reihenfolge, Paare verbinden, Kurzantwort und Rätsel (Kreuzworträtsel, Wortsuche): am Gerät lösen, Rückmeldung, Auswertung vorne,
// Stand nach Neuladen, Arbeitsblatt (leer und gelöst).
// Aufruf: node main/launch.cjs test/ui/tasks.mjs [Ausgabeordner]
import { app } from 'electron';
import { puzzleOf } from '../../shared/puzzle.js';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish, pickNick } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const ITEMS = ['Die Sonne erwärmt das Wasser.', 'Das Wasser verdunstet.', 'Es bilden sich Wolken.', 'Es regnet.'];
const PAIRS = [['Verdunstung', 'Wasser wird zu Dampf'], ['Kondensation', 'Dampf wird zu Tropfen'], ['Niederschlag', 'Regen, Schnee oder Hagel']];
const WORDS = [['Verdunstung', 'Wasser wird zu Dampf'], ['Wolke', 'Viele Tropfen am Himmel'], ['Regen', 'Fällt vom Himmel'], ['Sonne', 'Liefert die Wärme'], ['Quelle', 'Hier tritt Wasser aus dem Boden']];
// Typnamen wie aus einer KI-Antwort (Synonyme)
const LESSON = { title: 'Neue Aufgaben', subject: 'Biologie', grade: '6. Schulstufe', sections: [{ name: 'Üben', color: 'teal', icon: 'compass' }], slides: [
  { type: 'reihenfolge', section: 'Üben', title: 'Der Weg des Wassers', question: 'Bringe die Schritte in die richtige Reihenfolge.', items: ITEMS, explanation: 'Wärme lässt Wasser verdunsten.' },
  { type: 'paare', section: 'Üben', title: 'Was gehört zusammen?', question: 'Verbinde jeden Begriff mit seiner Erklärung.', pairs: PAIRS.map(([left, right]) => ({ left, right })) },
  { type: 'kurzantwort', section: 'Üben', title: 'Kurz gefragt', question: 'Bei wie viel Grad Celsius kocht Wasser?', answers: ['100 °C', '100', '100 Grad'], explanation: 'Bei normalem Luftdruck.' },
  { type: 'Kreuzworträtsel', section: 'Üben', title: 'Rätsel', words: WORDS.map(([word, clue]) => ({ word, clue })) },
  { type: 'Wortsuche', section: 'Üben', title: 'Wortsuche', words: WORDS.map(([word, clue]) => ({ word, clue })) },
] };

async function main() {
  const { srv, base } = await startTestServer(3390);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const post = (url, body) => js(host, `fetch(${JSON.stringify(url)},{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.json())`);
  const r = await post('/api/host/import/parse', { text: JSON.stringify(LESSON) });
  check(r.lesson && r.lesson.slides.map((s) => s.type).join(',') === 'order,match,short,puzzle,puzzle' && r.lesson.slides[3].variant === 'crossword' && r.lesson.slides[4].variant === 'wordsearch', `Import: Typen ${r.lesson ? r.lesson.slides.map((s) => s.type) : '–'} (${JSON.stringify(r.errors)})`);
  const L = await post('/api/host/import/commit', { lesson: r.lesson, mode: 'new' });
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion in der Bibliothek');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  const errs = [];
  const tabs = [];
  for (const [i, name] of ['Anna', 'Ben'].entries()) {
    const t = makeWin(900, 760, `t${i}`, name);
    t.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errs.push(`${name}: ${msg}`); });
    await t.loadURL(`${base}/`);
    await pickNick(t, name);
    tabs.push(t);
  }
  const [a, b] = tabs;
  const tap = (w, sel) => mustClick(w, sel, sel);

  // ---------- 1. Reihenfolge ----------
  await waitFor(a, `document.querySelectorAll('.item.tap').length === ${ITEMS.length}`, 8000, 'Reihenfolge am Gerät');
  await waitFor(host, `document.querySelectorAll('.stage .item, #stage .item, .item').length >= ${ITEMS.length}`, 4000, 'Reihenfolge am Beamer');
  check((await js(host, `[...document.querySelectorAll('.item .tx')].map(e=>e.textContent).join('|')`)) !== ITEMS.join('|'), 'Beamer zeigt die Einträge in der richtigen Reihenfolge (Lösung ablesbar)');
  check((await js(a, `[...document.querySelectorAll('.item.tap .tx')].map(e=>e.textContent).join('|')`)) !== ITEMS.join('|'), 'Gerät zeigt die Einträge ungemischt');
  check(!(await js(a, `!!document.querySelector('[data-action="t:check"]')`)), '„Prüfen“ ist schon vor der Auswahl da');
  // Anna: richtig (Einträge 0..3 der Reihe nach); zwischendurch einen wieder abwählen
  await tap(a, '.item.tap[data-i="1"]'); await tap(a, '.item.tap[data-i="1"]');
  check((await js(a, `document.querySelectorAll('.item.tap.on').length`)) === 0, 'Abwählen eines Eintrags klappt nicht');
  for (let i = 0; i < ITEMS.length; i++) await tap(a, `.item.tap[data-i="${i}"]`);
  check((await js(a, `[...document.querySelectorAll('.item.tap')].sort((x,y)=>x.dataset.i-y.dataset.i).map(e=>e.querySelector('.inr').textContent).join('')`)) === '1234', 'Nummern erscheinen nicht in der Reihenfolge des Antippens');
  await sleep(200); await shot(a, 't01-reihenfolge');
  await tap(a, '[data-action="t:check"]');
  await waitFor(a, `document.querySelectorAll('.item.ok').length === ${ITEMS.length} && document.querySelector('.score')`, 3000, 'Reihenfolge: alles richtig');
  // Ben: zwei vertauscht
  for (const i of [1, 0, 2, 3]) await tap(b, `.item.tap[data-i="${i}"]`);
  await tap(b, '[data-action="t:check"]');
  await waitFor(b, `document.querySelectorAll('.item.no').length === 2 && document.querySelectorAll('.item.ok').length === 2`, 3000, 'Reihenfolge: zwei falsch');
  check(/Richtig an dieser Stelle/.test(await js(b, `document.querySelector('.item.no .ex').innerText`)), 'Reihenfolge: richtige Lösung wird nicht gezeigt');
  await sleep(300); await shot(b, 't02-reihenfolge-falsch');
  await waitFor(host, `/2\\s*von\\s*2/.test(document.querySelector('#stats').innerText)`, 4000, 'Beamer: 2 von 2 fertig');
  check(/75\s*%/.test(await js(host, `document.querySelector('#stats').innerText`)), `Beamer: Schnitt 75 % erwartet (${await js(host, `document.querySelector('#stats').innerText`)})`);
  await mustClick(host, '[data-action="eval"]', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.evalbox .erow').length === ${ITEMS.length}`, 3000, 'Auswertung Reihenfolge');
  await sleep(700); await shot(host, 't03-reihenfolge-auswertung');

  // ---------- 2. Paare verbinden ----------
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(a, `document.querySelectorAll('.mcard.tap').length === ${PAIRS.length * 2}`, 6000, 'Paare am Gerät');
  check((await js(a, `[...document.querySelectorAll('.mcol:last-child .mcard')].map(e=>e.textContent.trim()).join('|')`)) !== PAIRS.map((p) => p[1]).join('|'), 'rechte Spalte ist nicht gemischt');
  for (let i = 0; i < PAIRS.length; i++) { await tap(a, `[data-action="t:left"][data-i="${i}"]`); await tap(a, `[data-action="t:right"][data-i="${i}"]`); }
  check((await js(a, `document.querySelectorAll('.mcard.set').length`)) === PAIRS.length * 2, 'Paare werden nicht als verbunden markiert');
  await sleep(200); await shot(a, 't04-paare');
  // umentscheiden: Paar 1 lösen und neu verbinden
  await tap(a, '[data-action="t:left"][data-i="0"]');
  check(!(await js(a, `!!document.querySelector('[data-action="t:check"]')`)), '„Prüfen“ trotz gelöstem Paar sichtbar');
  await tap(a, '[data-action="t:right"][data-i="0"]');
  await tap(a, '[data-action="t:check"]');
  await waitFor(a, `document.querySelectorAll('.item.ok').length === ${PAIRS.length}`, 3000, 'Paare: alles richtig');
  // Ben: nach dem ersten Paar geht es automatisch mit dem nächsten freien Eintrag weiter
  await tap(b, '[data-action="t:left"][data-i="0"]'); await tap(b, '[data-action="t:right"][data-i="1"]');
  check(await js(b, `document.querySelector('[data-action="t:left"][data-i="1"]').classList.contains('on')`), 'Paare: der nächste freie Eintrag wird nicht vorgewählt');
  await tap(b, '[data-action="t:right"][data-i="0"]'); await tap(b, '[data-action="t:right"][data-i="2"]');
  await tap(b, '[data-action="t:check"]');
  await waitFor(b, `document.querySelectorAll('.item.no').length === 2 && document.querySelectorAll('.item.ok').length === 1`, 3000, 'Paare: zwei falsch');
  await sleep(300); await shot(b, 't05-paare-falsch');
  await mustClick(host, '[data-action="eval"]', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.evalbox .erow').length === ${PAIRS.length}`, 3000, 'Auswertung Paare');
  await sleep(600); await shot(host, 't06-paare-auswertung');

  // ---------- 3. Kurzantwort ----------
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(a, `document.querySelector('form.wordform input')`, 6000, 'Kurzantwort am Gerät');
  await sleep(400); await shot(host, 't07-kurzantwort-beamer');
  check(!/100/.test(await js(host, `document.querySelector('main, .stage, body').innerText.replace(/\\d+ von \\d+/g,'')`)), 'Beamer verrät die Lösung der Kurzantwort');
  const send = (w, t) => js(w, `(()=>{const f=document.querySelector('form.wordform'); f.querySelector('input').value=${JSON.stringify(t)}; f.requestSubmit();})()`);
  await send(a, '  100 grad ');
  await waitFor(a, `document.querySelector('.fb.ok')`, 3000, 'Kurzantwort: andere Schreibweise zählt');
  await send(b, '90');
  await waitFor(b, `document.querySelector('.fb.no') && /100 °C/.test(document.querySelector('.fb.no').innerText)`, 3000, 'Kurzantwort: falsch mit Musterlösung');
  check(!(await js(b, `!!document.querySelector('form.wordform')`)), 'Kurzantwort: zweiter Versuch möglich');
  await sleep(300); await shot(b, 't08-kurzantwort-falsch');
  await mustClick(host, '[data-action="eval"]', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.evalbox .erow').length === 2`, 3000, 'Auswertung Kurzantwort');
  check(/90/.test(await js(host, `document.querySelector('.evalbox').innerText`)), 'Auswertung zeigt die falsche Antwort nicht');
  await sleep(600); await shot(host, 't09-kurzantwort-auswertung');

  // Stand bleibt nach dem Neuladen
  await b.loadURL(`${base}/`);
  await waitFor(b, `document.querySelector('.fb.no')`, 6000, 'Kurzantwort nach Neuladen');

  // ---------- 4. Kreuzworträtsel ----------
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(a, `document.querySelector('.pz.cw') && document.querySelectorAll('button.pzclue').length === ${WORDS.length}`, 6000, 'Kreuzworträtsel am Gerät');
  await waitFor(host, `document.querySelector('.pzwrap.host .pz.cw')`, 4000, 'Kreuzworträtsel am Beamer');
  check((await js(host, `[...document.querySelectorAll('.pz.cw .pzc:not(.blk)')].every(c=>!c.textContent.replace(/\\d/g,''))`)), 'Beamer zeigt Buchstaben des Kreuzworträtsels');
  await sleep(500); await shot(host, 't11-kreuzwort-beamer');
  const entries = await js(a, `(()=>{const d=[...document.querySelectorAll('button.pzclue')].map(b=>({e:+b.dataset.e, text:b.innerText})); return d;})()`);
  const wordOf = (text) => WORDS.find((w) => text.includes(w[1]))[0];
  const typeWord = (w, t) => js(w, `(()=>{const f=document.querySelector('form.pzform'); f.querySelector('input').value=${JSON.stringify(t)}; f.requestSubmit();})()`);
  // falsches Wort: Hinweis, nichts wird eingetragen
  await tap(a, `button.pzclue[data-e="${entries[0].e}"]`);
  await waitFor(a, `document.querySelector('form.pzform') && document.querySelectorAll('.pzc.on').length === ${wordOf(entries[0].text).length}`, 3000, 'Eintrag gewählt (Felder markiert)');
  await typeWord(a, 'falsch');
  await waitFor(a, `/passt nicht/.test(document.querySelector('form.pzform').innerText)`, 3000, 'Kreuzworträtsel: falsches Wort abgelehnt');
  check((await js(a, `document.querySelectorAll('.pzc.open').length`)) === 0, 'falsches Wort wurde eingetragen');
  // richtig (klein geschrieben): Buchstaben erscheinen, der nächste Eintrag ist gewählt
  await typeWord(a, wordOf(entries[0].text).toLowerCase());
  await waitFor(a, `document.querySelectorAll('.pzc.open').length === ${wordOf(entries[0].text).length}`, 3000, 'Kreuzworträtsel: Wort eingetragen');
  check(await js(a, `!!document.querySelector('form.pzform')`), 'nach einem Wort ist kein nächster Eintrag gewählt');
  await sleep(200); await shot(a, 't12-kreuzwort-geraet');
  // Feld antippen wählt den Eintrag dort; Muster zeigt schon bekannte Buchstaben
  await tap(a, 'button.pzc:not(.open)');
  check(/_/.test(await js(a, `document.querySelector('.pzpat').textContent`)), 'Muster der Buchstaben fehlt');
  for (let k = 0; k < WORDS.length; k++) {
    const next = await js(a, `(()=>{const b=document.querySelector('button.pzclue'); if(!b) return null; b.click(); return b.innerText;})()`);
    if (!next) break;
    await typeWord(a, wordOf(next)); await sleep(120);
  }
  await waitFor(a, `document.querySelector('.fb.ok') && !document.querySelector('button.pzclue')`, 4000, 'Kreuzworträtsel gelöst');
  await sleep(300); await shot(a, 't13-kreuzwort-geloest');
  await waitFor(host, `/1\\s*von\\s*2/.test(document.querySelector('#stats').innerText)`, 4000, 'Beamer: 1 von 2 hat alles gefunden');
  await mustClick(host, '[data-action="eval"]', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.evalbox .erow').length === ${WORDS.length}`, 3000, 'Auswertung Kreuzworträtsel');

  // ---------- 5. Wortsuche ----------
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(b, `document.querySelectorAll('.pz.ws button.pzc').length >= 64`, 6000, 'Wortsuche am Gerät');
  await sleep(400); await shot(host, 't14-wortsuche-beamer');
  check((await js(b, `document.querySelectorAll('.pzword').length`)) === WORDS.length && /WOLKE/.test(await js(b, `document.querySelector('.pzwords').innerText`)), 'Wortliste der Wortsuche fehlt');
  const P = puzzleOf(L.slides[4]).ws.placed;
  const ends = (p) => [[p.x, p.y], [p.x + p.dx * (p.word.length - 1), p.y + p.dy * (p.word.length - 1)]];
  const cell = ([x, y]) => `.pz.ws button.pzc[data-x="${x}"][data-y="${y}"]`;
  // daneben getippt: Hinweis, nichts gefunden
  await tap(b, cell(ends(P[0])[0])); await tap(b, cell([ends(P[0])[1][0], ends(P[0])[1][1] === 0 ? 1 : ends(P[0])[1][1] - 1]));
  check(/kein gesuchtes Wort/.test(await js(b, `document.querySelector('.taphint').innerText`)) && (await js(b, `document.querySelectorAll('.pzc.hit').length`)) === 0, 'Wortsuche: falsche Auswahl wird nicht gemeldet');
  // erstes Wort vorwärts, zweites rückwärts angetippt
  await tap(b, cell(ends(P[0])[0])); await tap(b, cell(ends(P[0])[1]));
  await waitFor(b, `document.querySelectorAll('.pzc.hit').length === ${P[0].word.length}`, 3000, 'Wortsuche: Wort markiert');
  await tap(b, cell(ends(P[1])[1])); await tap(b, cell(ends(P[1])[0]));
  await waitFor(b, `document.querySelectorAll('.pzword.done').length === 2`, 3000, 'Wortsuche: zweites Wort (rückwärts angetippt)');
  await sleep(200); await shot(b, 't15-wortsuche-geraet');
  for (const p of P.slice(2)) { await tap(b, cell(ends(p)[0])); await tap(b, cell(ends(p)[1])); }
  await waitFor(b, `document.querySelector('.fb.ok')`, 3000, 'Wortsuche gelöst');
  await b.loadURL(`${base}/`);
  await waitFor(b, `document.querySelectorAll('.pzword.done').length === ${WORDS.length}`, 6000, 'Wortsuche: Stand nach Neuladen');

  // ---------- 6. Arbeitsblatt ----------
  for (const sheet of ['work', 'solution']) {
    const w = makeWin(1280, 800, 'host', `Arbeitsblatt ${sheet}`);
    await w.loadURL(`${base}/print?lesson=${L.id}&format=merkblatt&size=a4&sheet=${sheet}`);
    const res = await Promise.race([js(w, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
    if (!res || !res.ok) { report(`Arbeitsblatt ${sheet}: ${JSON.stringify(res)}`); w.destroy(); continue; }
    const d = await js(w, `(()=>{const sh=document.querySelector('#pages, body'); return { cw: [...sh.querySelectorAll('.mk-pz.cw td:not(.blk)')].map(t=>t.textContent.replace(/\\d/g,'')).join(''), cwN: sh.querySelectorAll('.mk-pz.cw td:not(.blk)').length, clues: sh.querySelectorAll('.mk-clues p').length, wsN: sh.querySelectorAll('.mk-pz.ws td').length, hit: sh.querySelectorAll('.mk-pz.ws td.hit').length, bank: [...sh.querySelectorAll('.mk-wpuzzle .mk-bank span')].map(e=>e.textContent).join(','), kinds: [...sh.querySelectorAll('.mk-task')].map(e=>e.className.replace(/.*mk-w/,'w')).join(','), ord: [...sh.querySelectorAll('.mk-ordrow')].map(e=>e.querySelector('.mk-box').textContent+':'+e.lastElementChild.textContent),
      right: [...sh.querySelectorAll('.mk-mr .mk-mt')].map(e=>e.textContent), lets: [...sh.querySelectorAll('.mk-mr .mk-let')].map(e=>e.textContent).join(''), boxes: [...sh.querySelectorAll('.mk-mleft .mk-box')].map(e=>e.textContent), rows: [...sh.querySelectorAll('.mk-mleft')].every((l)=>Math.abs(l.getBoundingClientRect().top - l.nextElementSibling.getBoundingClientRect().top) < 1 && Math.abs(l.getBoundingClientRect().height - l.nextElementSibling.getBoundingClientRect().height) < 1), line: sh.querySelector('.mk-line').textContent, over: [...document.querySelectorAll('.mk-body')].some(m=>m.scrollHeight>m.clientHeight+1), sheets: document.querySelectorAll('.mk-sheet').length }; })()`);
    await sleep(300); await shot(w, `t10-arbeitsblatt-${sheet}`);
    w.destroy();
    check(d.kinds === 'worder,wmatch,wshort,wpuzzle,wpuzzle' && !d.over, `Arbeitsblatt ${sheet}: Aufgaben ${d.kinds}, Überlauf ${d.over}`);
    check(d.ord.map((x) => x.split(':')[1]).join('|') !== ITEMS.join('|') && d.right.join('|') !== PAIRS.map((p) => p[1]).join('|'), `Arbeitsblatt ${sheet}: Reihenfolge oder Paare stehen ungemischt da`);
    check(d.cwN >= 20 && d.clues === WORDS.length && d.wsN >= 64 && d.bank.split(',').length === WORDS.length, `Arbeitsblatt ${sheet}: Rätsel unvollständig (${JSON.stringify({ cw: d.cwN, clues: d.clues, ws: d.wsN, bank: d.bank })})`);
    check(sheet === 'work' ? d.cw === '' && d.hit === 0 : d.cw.length === d.cwN && d.hit > 20, `Arbeitsblatt ${sheet}: Rätsel ${sheet === 'work' ? 'ist nicht leer' : 'ist nicht gelöst'} (${d.cw.length} Buchstaben, ${d.hit} markiert)`);
    if (sheet === 'work') check(d.ord.every((x) => x.startsWith(':')) && d.boxes.length === PAIRS.length && d.boxes.every((x) => x === '') && d.lets === 'ABC' && d.rows && d.line === '', `Arbeitsblatt ist nicht leer: ${JSON.stringify(d)}`);
    else {
      check(d.ord.every((x) => +x.split(':')[0] === ITEMS.indexOf(x.split(':').slice(1).join(':')) + 1), `Lösungsblatt: Nummern der Reihenfolge falsch (${JSON.stringify(d.ord)})`);
      check(d.boxes.every((x, i) => d.right['ABC'.indexOf(x)] === PAIRS[i][1]) && d.line === '100 °C', `Lösungsblatt: Paare oder Kurzantwort falsch (${JSON.stringify(d)})`);
    }
  }
  // ---------- 7. Tafelmodus: dieselben Aufgaben ohne Geräte ----------
  srv.rooms.stop();
  await js(host, `location.hash = '#/'; location.reload()`);
  await waitFor(host, `document.querySelector('[data-action="presentBoard"][data-id="${L.id}"]')`, 8000, 'Übersicht');
  await mustClick(host, `[data-action="presentBoard"][data-id="${L.id}"]`, 'Tafel');
  await waitFor(host, `document.querySelector('#ov [data-b="noNames"]')`, 5000, 'Start-Dialog der Tafel');
  await mustClick(host, '#ov [data-b="noNames"]', 'Ohne Namen starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('.boardbadge')`, 8000, 'Tafelmodus');
  await waitFor(host, `document.querySelectorAll('.boardtask .item.tap').length === ${ITEMS.length}`, 5000, 'Reihenfolge an der Tafel');
  for (let i = 0; i < ITEMS.length; i++) await tap(host, `.boardtask .item.tap[data-i="${i}"]`);
  await tap(host, '.boardtask [data-action="t:check"]');
  await waitFor(host, `document.querySelectorAll('.boardtask .item.ok').length === ${ITEMS.length}`, 3000, 'Reihenfolge an der Tafel gelöst');
  await sleep(300); await shot(host, 't16-tafel-reihenfolge');
  await mustClick(host, '[data-action="reset"]', 'Nochmal');
  await waitFor(host, `document.querySelector('#ov [data-r="1"]')`, 3000, 'Rückfrage zum Zurücksetzen');
  await mustClick(host, '#ov [data-r="1"]', 'Zurücksetzen bestätigen');
  await waitFor(host, `document.querySelectorAll('.boardtask .item.tap').length === ${ITEMS.length} && !document.querySelector('.boardtask .item.tap.on')`, 3000, 'Reihenfolge an der Tafel zurückgesetzt');
  for (let k = 0; k < 4; k++) { await mustClick(host, '[data-action="next"]', 'Weiter'); await sleep(250); }
  await waitFor(host, `document.querySelectorAll('.boardtask .pz.ws button.pzc').length >= 64`, 5000, 'Wortsuche an der Tafel');
  await tap(host, `.boardtask ${cell(ends(P[0])[0])}`); await tap(host, `.boardtask ${cell(ends(P[0])[1])}`);
  await waitFor(host, `document.querySelectorAll('.boardtask .pzc.hit').length === ${P[0].word.length}`, 3000, 'Wortsuche an der Tafel: Wort markiert');
  await sleep(300); await shot(host, 't17-tafel-wortsuche');
  check(!errs.length, `Fehler in der Konsole: ${errs.slice(0, 3).join(' | ')}`);
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
