// UI-Test des Tafelmodus (ohne Geräte der Klasse): Start mit Klassenliste, Glücksrad reihum fair, Aufgaben an der Tafel,
// Handzeichen zählen, Begriffe eintippen, Quiz mit Teams – und die Namen der Kinder verlassen den Computer nicht.
// Aufruf: node main/launch.cjs test/ui/board.mjs [Ausgabeordner]
import { app, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish, pdfCalls } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const NAMES = ['Zeynep', 'Maximilian', 'Aylin', 'Quirin', 'Ludmilla'];
// Der Zeiger des Glücksrads darf keinen Namen verdecken: Er liegt ganz über dem Rand des Rads
const pointerClear = (w) => js(w, `(()=>{const p=document.querySelector('.wheel > path:last-of-type').getBoundingClientRect(); const ts=[...document.querySelectorAll('.wheel-t')].map(t=>t.getBoundingClientRect()); return !ts.some(t=>t.left<p.right&&t.right>p.left&&t.top<p.bottom&&t.bottom>p.top);})()`);
const SORT = { type: 'sort', title: 'Wo steckt ein Programm drin?', question: 'Welche Dinge brauchen ein Programm? Welche nicht? Ordne zu.', categories: [
  { name: 'Braucht ein Programm', items: ['Laptop', 'Roboter', 'Ampel', 'Handy', 'Spielkonsole'] }, { name: 'Braucht kein Programm', items: ['Fußball', 'Buch', 'Bleistift', 'Löffel'] }] };
const LESSON = { title: 'Tafel-Test', theme: 'playful', sections: [{ name: 'Teil', color: 'teal' }], slides: [
  { type: 'title', title: 'Tafel-Test' },
  { type: 'mc', title: 'Frage', question: 'Was ist 2 + 2?', options: [{ text: 'vier', correct: true }, { text: 'fünf', correct: false }, { text: 'drei', correct: false }, { text: 'zweiundzwanzig', correct: false }], explanation: 'Zwei und zwei ist vier.' },
  { type: 'truefalse', title: 'Stimmt das?', question: 'Richtig oder falsch?', items: [{ text: 'Ein Roboter braucht ein Programm.', correct: true, explanation: 'Ohne Programm tut er nichts.' }, { text: 'Ein Löffel braucht Strom.', correct: false }] },
  SORT,
  { type: 'gap', title: 'Lücken', text: 'Ein [[Computer]] rechnet. Ein [[Programm]] sagt ihm, was er tun soll.', extra: ['Löffel'] },
  { type: 'poll', title: 'Umfrage', question: 'Lieblingsfach?', options: ['Mathematik', 'Sport', 'Musik'] },
  { type: 'scale', title: 'Skala', statements: ['Ich fühle mich sicher.', 'Ich brauche noch Übung.'], steps: 4, minLabel: 'nein', maxLabel: 'ja' },
  { type: 'wordcloud', title: 'Wolke', question: 'Ein Begriff?', maxWords: 2 },
  { type: 'quiz', title: 'Quiz 1', question: 'Hauptstadt von Österreich?', options: [{ text: 'Wien', correct: true }, { text: 'Graz', correct: false }], time: 20, points: 1000 },
  { type: 'quiz', title: 'Quiz 2', question: 'Wie viele Bundesländer?', options: [{ text: 'acht', correct: false }, { text: 'neun', correct: true }], time: 20, points: 1000 },
  { type: 'leaderboard', title: 'Rangliste', top: 5 },
] };
// Lesbarkeit an der Tafel: Schriftgröße eines Elements vor dem Einpassen und tatsächlich (mit Zoom), nichts scrollt
const sizeOf = (w, sel) => js(w, `(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const z=parseFloat(getComputedStyle(document.querySelector('#content .wrap')).zoom)||1, f=parseFloat(getComputedStyle(e).fontSize); return {base:f, real:Math.round(f*z*10)/10, h:Math.round(e.getBoundingClientRect().height)};})()`);
const noScroll = (w) => js(w, `(()=>{const c=document.getElementById('content'); return c.scrollHeight <= c.clientHeight + 2 && document.documentElement.scrollWidth <= innerWidth;})()`);
const center = (w, sel) => js(w, `(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
async function dragTo(w, from, to, name) {
  const a = await center(w, from), b = await center(w, to);
  if (!a || !b) { report(`${name}: Start oder Ziel fehlt`); return; }
  await js(w, `(()=>{const ev=(t,x,y,el)=>(el||document.elementFromPoint(x,y)||document.body).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'touch',button:0,buttons:t==='pointerup'?0:1,pointerId:1}));
    const a=${JSON.stringify(a)}, b=${JSON.stringify(b)}; ev('pointerdown',a.x,a.y); for(let i=1;i<=8;i++) ev('pointermove',a.x+(b.x-a.x)*i/8,a.y+(b.y-a.y)*i/8,window); ev('pointerup',b.x,b.y,window);})()`);
  await sleep(250);
}

async function main() {
  const { srv, base, tmp } = await startTestServer(3400);
  // Netz-Prüfung: Im Tafelmodus darf keine Anfrage an eine andere Adresse als den eigenen Computer gehen
  const foreign = [];
  session.fromPartition('host').webRequest.onBeforeRequest((d, cb) => { if (!/^(http:\/\/127\.0\.0\.1:|ws:\/\/127\.0\.0\.1:|data:|devtools:|chrome-extension:)/.test(d.url)) foreign.push(d.url); cb({}); });
  // Alles, was der Dienst an Geräte der Klasse sendet, mitschneiden
  const toClass = [];
  const emitTo = srv.io.to.bind(srv.io);
  srv.io.to = (room) => { const op = emitTo(room); if (room !== 'h') { const e = op.emit.bind(op); op.emit = (...a) => { toClass.push(JSON.stringify(a)); return e(...a); }; } return op; };

  const host = makeWin(1366, 768, 'host', 'Tafel');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const L = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: LESSON }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="presentBoard"][data-id="${L.id}"]')`, 8000, 'Schaltfläche „Tafel“ auf der Karte');

  // Start an der Tafel: neue Klassenliste anlegen
  await mustClick(host, `[data-action="presentBoard"][data-id="${L.id}"]`, 'Tafel');
  await waitFor(host, `document.getElementById('bsText')`, 5000, 'Dialog „An der Tafel präsentieren“ mit neuer Klassenliste');
  check(/Namen bleiben auf diesem Computer/.test(await js(host, `document.getElementById('ov').innerText`)), 'Hinweis zum Datenschutz fehlt im Start-Dialog');
  await js(host, `document.getElementById('bsName').value='4a'; document.getElementById('bsText').value=${JSON.stringify(NAMES.join('\n') + '\nXaverius')}`);
  await mustClick(host, '#ov [data-b="apply"]', 'Liste übernehmen');
  await waitFor(host, `document.querySelectorAll('.bs-name').length === 6`, 4000, 'Namensliste zum Abhaken');
  await mustClick(host, '.bs-name[data-absent="Xaverius"]', 'Kind fehlt');
  await waitFor(host, `document.querySelectorAll('.bs-team').length === 2`, 3000, 'zwei Teams vorgeschlagen');
  const teamSizes = await js(host, `[...document.querySelectorAll('.bs-team')].map(t=>t.querySelectorAll('.bs-mem').length)`);
  check(teamSizes.reduce((a, b) => a + b, 0) === 5 && Math.abs(teamSizes[0] - teamSizes[1]) <= 1 && !/Xaverius/.test(await js(host, `document.querySelector('.bs-teams').innerText`)), `Teams: ${teamSizes}`);
  await sleep(400); await shot(host, 'f01-start');
  await mustClick(host, '#ov [data-b="start"]', 'Starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('.boardbadge')`, 8000, 'Präsentation im Tafelmodus');
  await sleep(500);
  check(!(await js(host, `document.getElementById('ov').innerHTML`)), 'Im Tafelmodus öffnet sich das Beitritts-Fenster');
  check(await js(host, `!document.querySelector('[data-action="join"], .livebadge, [data-action="sync"]')`), 'Geräte-Anzeigen sind im Tafelmodus sichtbar');
  check(fs.existsSync(path.join(tmp, 'data', 'klassen.json')) && !fs.readdirSync(path.join(tmp, 'lessons')).some((f) => /klassen/.test(f)), 'Klassenliste liegt nicht im App-Datenordner');

  // Ein Gerät der Klasse kann nicht beitreten
  const tab = makeWin(420, 760, 'persist:x', 'Handy');
  await tab.loadURL(`${base}/`);
  await waitFor(tab, `/Heute ohne Geräte/.test(document.getElementById('ov').innerText)`, 8000, 'Hinweis am Gerät: ohne Geräte');

  // Glücksrad: jedes anwesende Kind genau einmal, bevor jemand zum zweiten Mal drankommt; das fehlende Kind nie
  const spin = async () => {
    await mustClick(host, '[data-action="wheel"]', 'Wer ist dran?');
    await waitFor(host, `document.querySelector('.wheel-name')`, 8000, 'Rad bleibt stehen');
    const n = await js(host, `document.querySelector('.wheel-name').textContent`);
    return n;
  };
  const drawn = [];
  for (let i = 0; i < 5; i++) {
    const n = await spin();
    if (i === 0) { await sleep(300); check(await pointerClear(host), 'Der Zeiger des Glücksrads verdeckt einen Namen'); await shot(host, 'f02-gluecksrad'); }
    drawn.push(n);
    await mustClick(host, '#ov [data-w="ok"]', 'An die Tafel!');
    await sleep(150);
    check((await js(host, `document.querySelector('.whobadge b')?.textContent`)) === n, `Gezogener Name steht nicht in der Kopfleiste (${n})`);
  }
  check([...drawn].sort().join() === [...NAMES].sort().join(), `Rad zieht nicht reihum fair: ${drawn}`);
  const sixth = await spin(); // neue Runde
  check(NAMES.includes(sixth) && /5 von 5 noch im Rad|4 von 5/.test(await js(host, `document.querySelector('.wheelov .ov-sub').textContent`)) , `Neue Runde: ${sixth}`);
  // „Noch einmal drehen“ lässt das Kind im Rad
  await mustClick(host, '#ov [data-w="again"]', 'Noch einmal drehen');
  await waitFor(host, `document.querySelector('.wheel-name')`, 8000, 'zweites Drehen');
  check(/5 von 5 noch im Rad/.test(await js(host, `document.querySelector('.wheelov .ov-sub').textContent`)), '„Noch einmal drehen“ nimmt das Kind aus dem Rad');
  await mustClick(host, '#ov [data-w="close"]', 'Schließen');

  const next = async () => { await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`); await sleep(450); };

  const agg = (i) => srv.rooms.hostState().aggs[L.slides[i].id];
  const big = async (sel, min, name) => { const z = await sizeOf(host, sel); check(z && z.base >= min && z.real >= 18, `${name}: Schrift ${z ? `${z.base} px, eingepasst ${z.real} px` : 'fehlt'} (Soll mindestens ${min} px, eingepasst 18 px)`); };

  // Multiple Choice: große Kacheln; falsche Antwort wird zurückgenommen, gezählt wird der erste Versuch
  await next();
  await waitFor(host, `document.querySelectorAll('.btile').length === 4`, 5000, 'Kacheln der Multiple-Choice-Frage');
  // Mit der neuen Folie ist niemand mehr „dran“; das Rad lässt sich direkt bei der Aufgabe drehen
  check(await js(host, `!document.querySelector('.whobadge') && !document.querySelector('.whonow')`), 'Das zuletzt gezogene Kind bleibt auf der nächsten Folie stehen');
  check(await js(host, `!!document.querySelector('.stats.board [data-action="wheel"]')`), '„Wer ist dran?“ fehlt bei der Aufgabe');
  await mustClick(host, '.stats.board [data-action="wheel"]', 'Wer ist dran? bei der Aufgabe');
  await waitFor(host, `document.querySelector('.wheel-name')`, 8000, 'Rad bei der Aufgabe');
  const atTask = await js(host, `document.querySelector('.wheel-name').textContent`);
  await mustClick(host, '#ov [data-w="ok"]', 'An die Tafel!');
  await waitFor(host, `document.querySelector('.whonow b') && document.querySelector('.whonow b').textContent === ${JSON.stringify('')} + document.querySelector('.whobadge b').textContent`, 3000, 'Name steht bei der Aufgabe');
  check((await js(host, `document.querySelector('.whonow b').textContent`)) === atTask, 'Gezogenes Kind steht nicht bei der Aufgabe');
  await big('.btile', 28, 'Kacheln'); await big('.bq', 30, 'Frage');
  check(await noScroll(host), 'Multiple Choice scrollt an der Tafel');
  await mustClick(host, '.btile:nth-child(2)', 'falsche Antwort antippen');
  await waitFor(host, `document.querySelector('.btile.no') && /noch einmal/.test(document.getElementById('content').innerText)`, 4000, 'falsche Kachel markiert, zweiter Versuch möglich');
  check(agg(1).done === 1 && agg(1).counts[1] === 1, `Erster Versuch wird nicht gezählt: ${JSON.stringify(agg(1))}`);
  await sleep(300); await shot(host, 'f03-mc');
  await mustClick(host, '.btile:nth-child(1)', 'richtige Antwort antippen');
  await waitFor(host, `document.querySelector('.btile.ok') && /Jetzt stimmt es/.test(document.getElementById('content').innerText)`, 4000, 'Auflösung nach dem zweiten Versuch');
  check(agg(1).counts[1] === 1 && !agg(1).counts[0], 'Der zweite Versuch überschreibt den ersten');
  check(await js(host, `!!document.querySelector('.bnav [data-action="wheel"]')`), '„Nächstes Kind“ fehlt nach der Aufgabe');
  await mustClick(host, '.stats.board [data-action="reset"]', 'Nochmal');
  await mustClick(host, '#ov [data-r="1"]', 'Zurücksetzen bestätigen');
  await waitFor(host, `document.querySelectorAll('.btile:not([disabled])').length === 4`, 4000, 'Aufgabe wieder offen');

  // Richtig/Falsch: eine Aussage nach der anderen
  await next();
  await waitFor(host, `document.querySelector('.bstate') && document.querySelectorAll('.bchoice').length === 2`, 5000, 'Aussage mit zwei großen Schaltflächen');
  await big('.bstate', 36, 'Aussage'); await big('.bchoice', 32, 'Richtig/Falsch-Schaltflächen');
  check(/Aussage 1 von 2/.test(await js(host, `document.querySelector('.bstep').innerText`)), 'Fortschritt fehlt');
  await mustClick(host, '.bchoice[data-v="false"]', 'falsch antippen (stimmt nicht)');
  await waitFor(host, `document.querySelector('.bchoice.no')`, 3000, 'falsche Wahl markiert');
  await mustClick(host, '.bchoice[data-v="true"]', 'richtig antippen');
  await waitFor(host, `/Jetzt stimmt es\\. Ohne Programm/.test(document.getElementById('content').innerText)`, 3000, 'Erklärung nach der richtigen Antwort');
  await sleep(300); await shot(host, 'f04-richtig-falsch');
  await mustClick(host, '[data-action="t:next"]', 'Nächste Aussage');
  await waitFor(host, `/Aussage 2 von 2/.test(document.querySelector('.bstep').innerText)`, 3000, 'zweite Aussage');
  await mustClick(host, '.bchoice[data-v="false"]', 'falsch antippen (stimmt)');
  await mustClick(host, '[data-action="t:next"]', 'Zur Übersicht');
  await waitFor(host, `document.querySelectorAll('.bsum-row').length === 2 && /1 von 2 beim ersten Versuch/.test(document.getElementById('content').innerText)`, 3000, 'Übersicht am Ende');
  check(agg(2).items[0].wrong === 1 && agg(2).items[1].right === 1, `Richtig/Falsch-Auswertung: ${JSON.stringify(agg(2).items)}`);

  // Zuordnen: Spalten und Kartenvorrat (dein Beispiel mit neun Begriffen)
  await next();
  await waitFor(host, `document.querySelectorAll('.bcol').length === 2 && document.querySelectorAll('.bpool .bcard').length === 6`, 5000, 'Spalten und Vorrat mit sechs Karten');
  await big('.bpool .bcard', 28, 'Begriffskarten'); await big('.bcol-h', 24, 'Spaltenköpfe');
  check(await noScroll(host), 'Zuordnen scrollt an der Tafel');
  const colTop = await js(host, `document.querySelector('.bcols').getBoundingClientRect().bottom`), poolTop = await js(host, `document.querySelector('.bpool').getBoundingClientRect().top`);
  check(poolTop >= colTop - 2, 'Der Kartenvorrat liegt nicht unter den Spalten');
  const cardOf = (t) => js(host, `[...document.querySelectorAll('.bpool .bcard')].find(e=>e.textContent===${JSON.stringify(t)})?.dataset.i ?? null`);
  const firstText = await js(host, `document.querySelector('.bpool .bcard').textContent`), firstCat = SORT.categories[0].items.includes(firstText) ? 0 : 1;
  const fi = await cardOf(firstText);
  await mustClick(host, `.bpool .bcard[data-i="${fi}"]`, 'Karte antippen');
  check(/jetzt die passende Spalte antippen/.test(await js(host, `document.querySelector('.bpool-h').innerText`)), 'Hinweis nach dem Antippen fehlt');
  await mustClick(host, `.bcol[data-k="${1 - firstCat}"]`, 'falsche Spalte antippen');
  await sleep(250);
  check((await js(host, `document.querySelectorAll('.bcol .bcard').length`)) === 0 && /passt dort nicht/.test(await js(host, `document.querySelector('.bpool-h').innerText`)) && (await cardOf(firstText)) !== null, 'Falsch zugeordnete Karte fällt nicht in den Vorrat zurück');
  await mustClick(host, `.bpool .bcard[data-i="${fi}"]`, 'Karte erneut antippen');
  await mustClick(host, `.bcol[data-k="${firstCat}"]`, 'richtige Spalte antippen');
  await waitFor(host, `document.querySelectorAll('.bcol[data-k="${firstCat}"] .bcard.ok').length === 1`, 3000, 'Karte liegt in der richtigen Spalte');
  // Ziehen mit dem Finger
  const secondText = await js(host, `document.querySelector('.bpool .bcard').textContent`), secondCat = SORT.categories[0].items.includes(secondText) ? 0 : 1;
  await dragTo(host, `.bpool .bcard[data-i="${await cardOf(secondText)}"]`, `.bcol[data-k="${secondCat}"] .bcol-b`, 'Karte in die Spalte ziehen');
  await waitFor(host, `document.querySelectorAll('.bcol .bcard.ok').length === 2`, 3000, 'gezogene Karte liegt in der Spalte');
  check((await js(host, `document.querySelectorAll('.bpool .bcard').length`)) === 6 && /2 von 9 zugeordnet · 1 weitere/.test(await js(host, `document.querySelector('.bpool-h').innerText`)), 'Vorrat füllt sich nicht nach');
  await sleep(300); await shot(host, 'f05-zuordnen');
  // im sehr breiten Fenster (wie in der Aufnahme) bleibt alles groß und ohne Scrollen
  host.setContentSize(1857, 791); await sleep(800);
  await big('.bpool .bcard', 28, 'Begriffskarten im breiten Fenster');
  check(await noScroll(host), 'Zuordnen scrollt im breiten Fenster');
  await shot(host, 'f05b-zuordnen-breit');
  host.setContentSize(1366, 768); await sleep(600);
  // den Rest zuordnen → Abschluss mit Zählung des ersten Versuchs
  for (let k = 0; k < 9; k++) {
    const t = await js(host, `document.querySelector('.bpool .bcard')?.textContent ?? ''`);
    if (!t) break;
    await mustClick(host, `.bpool .bcard[data-i="${await cardOf(t)}"]`, 'Karte'); await mustClick(host, `.bcol[data-k="${SORT.categories[0].items.includes(t) ? 0 : 1}"]`, 'Spalte'); await sleep(120);
  }
  await waitFor(host, `/Alles zugeordnet! 8 von 9 beim ersten Versuch richtig/.test(document.getElementById('content').innerText)`, 4000, 'Abschluss des Zuordnens');
  check(agg(3).done === 1 && agg(3).ok === 8, `Zuordnen-Auswertung: ${JSON.stringify({ done: agg(3).done, ok: agg(3).ok })}`);

  // Lückentext: Wort antippen, Lücke antippen – sofort geprüft
  await next();
  await waitFor(host, `document.querySelectorAll('.bgap.blank').length === 2 && document.querySelectorAll('.bpool .bcard').length === 3`, 5000, 'Lückentext mit Wortkasten');
  await big('.btext', 28, 'Lückentext'); await big('.bpool .bcard', 28, 'Wortkarten');
  const word = (t) => js(host, `[...document.querySelectorAll('.bpool .bcard')].find(e=>e.textContent===${JSON.stringify(t)}).dataset.id`);
  await mustClick(host, `.bpool .bcard[data-id="${await word('Löffel')}"]`, 'falsches Wort');
  await mustClick(host, '.bgap.blank[data-i="0"]', 'erste Lücke');
  await sleep(250);
  check((await js(host, `document.querySelectorAll('.bgap.ok').length`)) === 0 && /passt dort nicht/.test(await js(host, `document.querySelector('.bpool-h').innerText`)), 'Falsches Wort bleibt in der Lücke');
  await mustClick(host, `.bpool .bcard[data-id="${await word('Computer')}"]`, 'richtiges Wort');
  await mustClick(host, '.bgap.blank[data-i="0"]', 'erste Lücke');
  await dragTo(host, `.bpool .bcard[data-id="${await word('Programm')}"]`, '.bgap.blank[data-i="1"]', 'Wort in die Lücke ziehen');
  await waitFor(host, `document.querySelectorAll('.bgap.ok').length === 2 && /Alle Lücken gefüllt! 1 von 2 beim ersten Versuch/.test(document.getElementById('content').innerText)`, 4000, 'Lückentext gelöst');
  await sleep(300); await shot(host, 'f06-lueckentext');

  // Umfrage: Handzeichen zählen
  await next();
  await waitFor(host, `document.querySelectorAll('.bcount .bc-row').length === 3`, 5000, 'Zähler für Handzeichen');
  const plus = async (row, times) => { for (let i = 0; i < times; i++) { await js(host, `document.querySelectorAll('.bcount .bc-row')[${row}].querySelector('.bc-b.plus').click()`); await sleep(140); } };
  await plus(0, 3); await plus(1, 2); await plus(2, 1);
  await js(host, `document.querySelectorAll('.bcount .bc-row')[1].querySelector('.bc-b:not(.plus)').click()`); await sleep(250);
  check(JSON.stringify(await js(host, `[...document.querySelectorAll('.bcount .bc-n')].map(e=>e.textContent)`)) === JSON.stringify(['3', '1', '1']), 'Zähler zeigen die Handzeichen nicht');
  check(agg(5).n === 5 && agg(5).counts[0] === 3 && agg(5).counts[1] === 1, `Umfrage-Auswertung: ${JSON.stringify(agg(5))}`);
  check(/Stimmen gezählt/.test(await js(host, `document.getElementById('content').innerText`)), 'Diagramm-Beschriftung im Tafelmodus stimmt nicht');
  await sleep(700); await shot(host, 'f07-handzeichen');

  // Skala: eine Aussage nach der anderen zählen, dann die Auswertung
  await next();
  await waitFor(host, `document.querySelectorAll('.bstepc').length === 4 && /Aussage 1 von 2/.test(document.querySelector('.bstep').innerText)`, 5000, 'Skala: erste Aussage zum Zählen');
  await big('.bstate', 36, 'Aussage der Skala');
  for (const [k, n] of [[0, 1], [3, 3]]) for (let i = 0; i < n; i++) { await js(host, `document.querySelectorAll('.bstepc')[${k}].querySelector('.bc-b.plus').click()`); await sleep(140); }
  check(JSON.stringify(await js(host, `[...document.querySelectorAll('.bstepc .bc-n')].map(e=>e.textContent)`)) === JSON.stringify(['1', '0', '0', '3']), 'Zähler der Skala');
  await sleep(300); await shot(host, 'f08-skala-zaehlen');
  await mustClick(host, '[data-action="bscale"][data-v="next"]', 'Nächste Aussage');
  await waitFor(host, `/Aussage 2 von 2/.test(document.querySelector('.bstep').innerText)`, 3000, 'zweite Aussage der Skala');
  await js(host, `document.querySelectorAll('.bstepc')[1].querySelector('.bc-b.plus').click()`); await sleep(200);
  await mustClick(host, '[data-action="bscale"][data-v="result"]', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.scrow').length === 2 && /3,3/.test(document.querySelector('.scrow .sc-m').textContent)`, 4000, 'Auswertung der Skala aus Handzeichen');

  // Wortwolke: Begriffe eintippen, Feld behält den Fokus
  await next();
  await waitFor(host, `document.getElementById('baddIn')`, 5000, 'Eingabefeld der Wortwolke');
  for (const wd of ['Regen', 'Meer', 'regen']) { await js(host, `(()=>{const i=document.getElementById('baddIn'); i.value=${JSON.stringify(wd)}; i.form.requestSubmit();})()`); await sleep(300); }
  const wa = agg(7);
  check(wa.students === 3 && wa.words.find((x) => x.key === 'regen').n === 2, `Wortwolke: ${JSON.stringify(wa.words)}`);
  check(await js(host, `document.activeElement === document.getElementById('baddIn')`), 'Eingabefeld verliert nach dem Hinzufügen den Fokus');

  // Quiz mit Teams: Team Blau ist dran, das Rad zieht nur aus diesem Team
  await next();
  await waitFor(host, `document.querySelector('.teambadge') && /Team Blau/.test(document.querySelector('.teambadge').textContent)`, 5000, 'Team an der Reihe');
  const blau = await js(host, `fetch('/api/host/info').then(()=>0)`); void blau;
  const who = await spin();
  check(/Team Blau/.test(await js(host, `document.querySelector('.wheelov .ov-sub').textContent`)), 'Rad nennt das Team nicht');
  await mustClick(host, '#ov [data-w="ok"]', 'An die Tafel!');
  await mustClick(host, '[data-action="quiz"][data-q="start"]', 'Quiz starten');
  await waitFor(host, `document.querySelectorAll('button.qopt.tap').length === 2`, 8000, 'Antworten an der Tafel antippbar');
  await sleep(300); await shot(host, 'f09-quiz');
  await mustClick(host, 'button.qopt.tap:nth-child(1)', 'Wien antippen');
  await waitFor(host, `document.querySelector('[data-action="quiz"][data-q="reveal"]')`, 5000, 'Frage nach der Antwort beendet');
  await mustClick(host, '[data-action="quiz"][data-q="reveal"]', 'Auflösen');
  await waitFor(host, `/Team Blau: Richtig! \\+/.test(document.getElementById('content').innerText)`, 5000, 'Ergebnis für das Team');
  // nächste Frage: Team Rot, falsche Antwort
  await next();
  await waitFor(host, `/Team Rot/.test(document.querySelector('.teambadge').textContent)`, 5000, 'nächstes Team ist dran');
  await mustClick(host, '[data-action="quiz"][data-q="start"]', 'Quiz starten');
  await waitFor(host, `document.querySelectorAll('button.qopt.tap').length === 2`, 8000, 'Antworten der zweiten Frage');
  await mustClick(host, 'button.qopt.tap:nth-child(1)', 'falsche Antwort');
  await waitFor(host, `document.querySelector('[data-action="quiz"][data-q="reveal"]')`, 5000, 'zweite Frage beendet');
  await mustClick(host, '[data-action="quiz"][data-q="reveal"]', 'Auflösen');
  await waitFor(host, `/Team Rot: Leider falsch/.test(document.getElementById('content').innerText)`, 5000, 'Ergebnis für Team Rot');
  // Rangliste der Teams
  await next();
  await waitFor(host, `document.querySelectorAll('.lrow').length === 2`, 5000, 'Rangliste mit zwei Teams');
  const rank = await js(host, `[...document.querySelectorAll('.lrow .lnick')].map(e=>e.textContent)`);
  check(JSON.stringify(rank) === JSON.stringify(['Team Blau', 'Team Rot']) && /2 Teams/.test(await js(host, `document.getElementById('content').innerText`)), `Rangliste: ${rank}`);
  await sleep(900); await shot(host, 'f10-rangliste');

  // Ergebnisse je Kind: Wer hat an der Tafel was geantwortet (erster Versuch)? Übersicht als PDF – nur auf diesem Computer
  await mustClick(host, '[data-action="states"]', 'Speichern');
  await waitFor(host, `document.querySelector('#ov [data-action="childPdf"]')`, 4000, 'Schaltfläche „Ergebnisse je Kind (PDF)“');
  await mustClick(host, '#ov [data-action="childPdf"]', 'Ergebnisse je Kind');
  for (let i = 0; i < 30 && !pdfCalls.length; i++) await sleep(100);
  const rep = pdfCalls.length ? pdfCalls[pdfCalls.length - 1].report : null;
  check(!!rep && rep.className === '4a' && rep.students.length === 5 && rep.rows.length >= 14, `Bericht je Kind: ${rep ? `${rep.rows.length} Zeilen` : 'fehlt'}`);
  if (rep) {
    const mcRow = rep.rows.find((r) => r.kind === 'Multiple Choice');
    check(!!mcRow && mcRow.child === atTask && mcRow.answer === 'fünf' && mcRow.right === false && mcRow.task === 'Was ist 2 + 2?', `Zeile Multiple Choice: ${JSON.stringify(mcRow)}`);
    check(rep.rows.filter((r) => r.kind === 'Zuordnen').length === 9 && rep.rows.filter((r) => r.kind === 'Zuordnen' && r.right).length === 8, 'Zuordnen: erste Versuche nicht vollständig protokolliert');
    check(rep.rows.filter((r) => r.kind === 'Richtig / Falsch').map((r) => r.right).join() === 'false,true', `Richtig/Falsch-Zeilen: ${JSON.stringify(rep.rows.filter((r) => r.kind === 'Richtig / Falsch'))}`);
    const qz = rep.rows.filter((r) => r.kind === 'Quizfrage');
    check(qz.length === 2 && qz[0].right === true && /Team Blau/.test(qz[0].answer) && qz[0].child === who && qz[1].right === false, `Quiz-Zeilen: ${JSON.stringify(qz)}`);
    check(!rep.rows.some((r) => r.child === 'Xaverius'), 'Fehlendes Kind steht im Bericht');
    // Druckseite: Daten kommen direkt in die Seite (nicht über den Dienst); Übersicht und Einzelheiten je Kind
    const pr = makeWin(900, 1200, 'host', 'Bericht');
    await pr.loadURL(`${base}/print?report=1`);
    const pres = await pr.webContents.executeJavaScript(`window.plenumReport(${JSON.stringify(rep)})`, true);
    check(pres && pres.ok, `Bericht-Seite: ${JSON.stringify(pres)}`);
    const sum = await js(pr, `[...document.querySelectorAll('.rsum tbody tr')].map(r=>[...r.cells].map(c=>c.textContent))`);
    check(sum.length >= 5 && sum.some((r) => r[0] === atTask) && sum.every((r) => /^\d+ %$|^–$/.test(r[4])), `Übersicht je Kind: ${JSON.stringify(sum)}`);
    check((await js(pr, `document.querySelectorAll('.rchild').length`)) >= 2 && /✗ falsch/.test(await js(pr, `document.body.innerText`)) && /✓ richtig/.test(await js(pr, `document.body.innerText`)), 'Einzelheiten je Kind fehlen');
    const rpdf = await pr.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
    check(rpdf.subarray(0, 4).toString() === '%PDF', 'Bericht lässt sich nicht als PDF drucken');
    await sleep(300); await shot(pr, 'f11-bericht');
    pr.destroy();
  }
  // Der Dienst hat von dem Bericht nichts erfahren
  check(!new RegExp(NAMES.join('|')).test(JSON.stringify(srv.rooms.hostState())), 'Der Präsentationsdienst kennt nach dem Bericht Namen von Kindern');

  // Stand speichern, dann prüfen: Namen der Kinder stehen nur in klassen.json, gingen an kein Gerät und an keine fremde Adresse
  await js(host, `new Promise(r=>setTimeout(r,1800))`);
  srv.flush();
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const re = new RegExp([...NAMES, 'Xaverius', who].join('|'));
  for (const f of walk(tmp)) if (!f.endsWith('klassen.json')) check(!re.test(fs.readFileSync(f, 'utf8')), `Datei enthält Namen von Kindern: ${f}`);
  check(!toClass.some((m) => re.test(m)), 'Namen von Kindern wurden an Geräte der Klasse gesendet');
  check(!re.test(JSON.stringify(srv.rooms.hostState())), 'Der Präsentationsdienst kennt Namen von Kindern');
  check(foreign.length === 0, `Anfragen an fremde Adressen: ${foreign.slice(0, 3).join(', ')}`);
  check(!re.test(await js(tab, `document.body.innerText`)), 'Gerät der Klasse zeigt Namen');

  // Beim nächsten Start ist die Klasse gespeichert und vorausgewählt
  srv.rooms.stop();
  await js(host, `location.hash = '#/'; location.reload()`);
  await waitFor(host, `document.querySelector('[data-action="presentBoard"][data-id="${L.id}"]')`, 8000, 'Übersicht');
  await mustClick(host, `[data-action="presentBoard"][data-id="${L.id}"]`, 'Tafel');
  await waitFor(host, `document.querySelectorAll('.bs-name').length === 6 && document.getElementById('bsClass').selectedOptions[0].textContent.startsWith('4a')`, 5000, 'gespeicherte Klasse vorausgewählt');
  check(await js(host, `!!document.getElementById('bsState')`), 'Gespeicherter Stand wird beim Start an der Tafel nicht angeboten');
  // Ohne Namen starten: kein Glücksrad
  await mustClick(host, '#ov [data-b="noNames"]', 'Ohne Namen starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('.boardbadge')`, 8000, 'Tafelmodus ohne Namen');
  check(await js(host, `!document.querySelector('[data-action="wheel"]')`), 'Glücksrad erscheint ohne Namensliste');
  tab.destroy();
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
