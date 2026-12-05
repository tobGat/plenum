// UI-Test der Folien „Bild beschriften“, „Fragen der Klasse“, „Rangfolge“, des Zeitstrahls, des Multiple Choice mit
// mehreren richtigen Antworten und des Timers – jeweils am Beamer und auf zwei Geräten der Klasse.
// Aufruf: node main/launch.cjs test/ui/newtypes.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, pickNick, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Neue Folien', subject: 'Biologie', grade: '6. Schulstufe', sections: [{ name: 'Teil', color: 'teal', icon: 'leaf' }], slides: [
  { type: 'mc', section: 'Teil', title: 'Mehrere richtig', question: 'Welche Tiere sind Säugetiere?', options: [{ text: 'Wal', correct: true }, { text: 'Hai', correct: false }, { text: 'Fledermaus', correct: true }, { text: 'Pinguin', correct: false }], explanation: 'Wal und Fledermaus säugen ihre Jungen.' },
  { type: 'zeitstrahl', section: 'Teil', title: 'Zeitstrahl', question: 'Bringe die Ereignisse in die richtige Reihenfolge.', timeline: true, items: ['Erste Mondlandung', 'Fall der Berliner Mauer', 'Österreich tritt der EU bei'], dates: ['1969', '1989', '1995'] },
  { type: 'rangfolge', section: 'Teil', title: 'Rangfolge', question: 'Was ist dir bei einem Ausflug am wichtigsten?', options: ['Natur', 'Museum', 'Sport', 'Essen'], topLabel: 'am wichtigsten' },
  { type: 'task', section: 'Teil', title: 'Auftrag mit Timer', pages: 'Heft', tasks: [{ label: 'A1', text: 'Markiere drei Schlüsselwörter.' }], minutes: 5 },
  { type: 'fragen', section: 'Teil', title: 'Eure Fragen', question: 'Was möchtest du noch wissen?', maxAnswers: 2 },
  { type: 'beschriften', section: 'Teil', title: 'Bild beschriften', question: 'Ordne die Begriffe den Punkten zu.', graphic: { src: 'lib:mikroskop' }, labels: [{ text: 'Okular', x: 40, y: 15 }, { text: 'Objektiv', x: 45, y: 50 }, { text: 'Fuß', x: 50, y: 88 }] },
  { type: 'label', section: 'Teil', title: 'Ohne Bild', question: 'Beschrifte.', labels: [{ text: 'A' }, { text: 'B' }] },
] };
const text = (w) => js(w, `document.getElementById('content').innerText`);
const over = async (w, name) => { const o = await js(w, `(()=>{const m=document.getElementById('content'); return m.scrollHeight-m.clientHeight;})()`); check(o <= 2, `${name} läuft über (${o}px)`); };
const clickText = (w, sel, t) => js(w, `(()=>{const el=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.innerText.trim()===${JSON.stringify(t)}); if(!el) return false; el.click(); return true;})()`);

async function main() {
  const { srv, base } = await startTestServer(3380);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const r = await js(host, `fetch('/api/host/import/parse',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ text: JSON.stringify(LESSON) }))}}).then(r=>r.json())`);
  const types = r.lesson ? r.lesson.slides.map((s) => s.type).join(',') : '';
  check(types === 'mc,order,rank,task,ask,label,label', `Import: ${types} ${JSON.stringify(r.errors)}`);
  check(r.lesson && r.lesson.slides[5].graphic && r.lesson.slides[5].graphic.src === 'lib:mikroskop', `Bild der Beschriftung: ${JSON.stringify(r.lesson && r.lesson.slides[5].graphic)}`);
  const L = await js(host, `fetch('/api/host/import/commit',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: r.lesson, mode: 'new' }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion in der Bibliothek');
  check(/1 Folie ist noch unvollständig/.test(await js(host, `document.querySelector('.lcard .lc-todo')?.innerText || ''`)), 'Beschriftung ohne Bild wird nicht als unvollständig markiert');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov [data-t="go"]')`, 4000, 'Rückfrage wegen der unvollständigen Folie');
  check(/Bild fehlt/.test(await js(host, `document.getElementById('ov').innerText`)), 'Rückfrage nennt das fehlende Bild nicht');
  await mustClick(host, '#ov [data-t="go"]', 'Trotzdem starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  const A = makeWin(1180, 820, 'persist:n1', 'Tablet A'), B = makeWin(390, 800, 'persist:n2', 'Handy B');
  await A.loadURL(`${base}/`); await B.loadURL(`${base}/`);
  await pickNick(A, 'Luna'); await pickNick(B, 'Blitz');
  const subs = () => Object.values(srv.rooms.room.subs[srv.rooms.room.slideId] || {});
  const next = async () => { await mustClick(host, '[data-action="next"]', 'Weiter'); await sleep(250); };

  // 1 Multiple Choice mit mehreren richtigen Antworten
  await waitFor(A, `document.querySelectorAll('[data-action="t:toggle"]').length === 4`, 8000, 'MC mit Mehrfachauswahl am Gerät');
  check(/Mehrere Antworten sind richtig/.test(await text(A)) && /Mehrere Antworten sind richtig/.test(await text(host)), 'Hinweis auf mehrere richtige Antworten fehlt');
  check(await js(A, `document.querySelector('[data-action="t:check"]').disabled`), 'Prüfen ist ohne Auswahl möglich');
  await clickText(A, '[data-action="t:toggle"] .ot', 'Wal'); await clickText(A, '[data-action="t:toggle"] .ot', 'Fledermaus');
  check((await js(A, `document.querySelectorAll('.opt.sel').length`)) === 2, 'Auswahl wird nicht markiert');
  await sleep(300); await shot(A, 'n01-mc-auswahl');
  await mustClick(A, '[data-action="t:check"]', 'Prüfen');
  await waitFor(A, `document.querySelector('.fb.ok')`, 3000, 'MC: richtig');
  await waitFor(B, `document.querySelectorAll('[data-action="t:toggle"]').length === 4`, 8000, 'MC am Handy');
  await clickText(B, '[data-action="t:toggle"] .ot', 'Wal'); await clickText(B, '[data-action="t:toggle"] .ot', 'Hai');
  await mustClick(B, '[data-action="t:check"]', 'Prüfen');
  await waitFor(B, `document.querySelector('.fb.no') && document.querySelector('.opt.ok.miss') && document.querySelector('.opt.no')`, 3000, 'MC: teilweise falsch mit Markierung');
  await sleep(300); await shot(B, 'n02-mc-falsch'); await over(B, 'MC am Handy');
  check(subs().length === 2 && subs().every((v) => Array.isArray(v) && v.length === 2), `MC: gespeicherte Antworten ${JSON.stringify(subs())}`);
  await sleep(500); await shot(host, 'n03-mc-beamer'); await over(host, 'MC am Beamer');

  // 2 Zeitstrahl
  await next();
  await waitFor(A, `document.querySelectorAll('.tline .tl-slot').length === 3 && document.querySelectorAll('.tl-pool [data-action="t:tap"]').length === 3`, 5000, 'Zeitstrahl am Gerät');
  check((await js(A, `[...document.querySelectorAll('.tl-date')].map(e=>e.textContent).join(',')`)) === '1969,1989,1995', 'Jahreszahlen am Zeitstrahl fehlen');
  check((await js(host, `document.querySelectorAll('.tline .tl-slot').length`)) === 3, 'Zeitstrahl am Beamer fehlt');
  for (const t of ['Erste Mondlandung', 'Österreich tritt der EU bei']) await clickText(A, '.tl-pool [data-action="t:tap"]', t);
  await mustClick(A, '[data-action="t:slot"][data-k="1"]', 'Karte wieder herunternehmen');
  check((await js(A, `document.querySelectorAll('.tl-card.set').length`)) === 1, 'Karte lässt sich nicht herunternehmen');
  for (const t of ['Fall der Berliner Mauer', 'Österreich tritt der EU bei']) await clickText(A, '.tl-pool [data-action="t:tap"]', t);
  await sleep(300); await shot(A, 'n04-zeitstrahl');
  await mustClick(A, '[data-action="t:check"]', 'Prüfen');
  await waitFor(A, `document.querySelectorAll('.tl-card.ok').length === 3`, 3000, 'Zeitstrahl richtig');
  for (const t of ['Fall der Berliner Mauer', 'Erste Mondlandung', 'Österreich tritt der EU bei']) await clickText(B, '.tl-pool [data-action="t:tap"]', t);
  await mustClick(B, '[data-action="t:check"]', 'Prüfen');
  await waitFor(B, `document.querySelectorAll('.tl-card.no').length === 2 && document.querySelectorAll('.tl-card.ok').length === 1`, 3000, 'Zeitstrahl mit Fehlern');
  await sleep(300); await shot(B, 'n05-zeitstrahl-handy'); await over(host, 'Zeitstrahl am Beamer');
  await sleep(300); await shot(host, 'n06-zeitstrahl-beamer');

  // 3 Rangfolge
  await next();
  await waitFor(A, `document.querySelectorAll('.item.tap').length === 4`, 5000, 'Rangfolge am Gerät');
  for (const t of ['Natur', 'Essen', 'Sport', 'Museum']) await clickText(A, '.item.tap .tx', t);
  await mustClick(A, '[data-action="t:send"]', 'Abschicken');
  for (const t of ['Natur', 'Sport', 'Essen', 'Museum']) await clickText(B, '.item.tap .tx', t);
  await sleep(200); await shot(B, 'n07-rang-handy');
  await mustClick(B, '[data-action="t:send"]', 'Abschicken');
  await waitFor(host, `document.querySelectorAll('.rankrow').length === 4`, 4000, 'Rangfolge am Beamer');
  const rk = await js(host, `[...document.querySelectorAll('.rankrow .rk-t')].map(e=>e.textContent.trim()).join(',')`);
  check(rk.startsWith('Natur,') && rk.endsWith(',Museum'), `Rangfolge: ${rk}`);
  check(/2 Rangfolgen abgegeben/.test(await text(host)) && /2× auf Platz 1/.test(await text(host)), 'Rangfolge: Zählung am Beamer');
  await sleep(700); await shot(host, 'n08-rang-beamer'); await over(host, 'Rangfolge am Beamer');
  await mustClick(A, '[data-action="t:again"]', 'Reihenfolge ändern');
  await waitFor(A, `document.querySelectorAll('.item.tap').length === 4 && !document.querySelector('.item.tap.on')`, 3000, 'Rangfolge neu wählen');

  // 4 Timer beim Arbeitsauftrag
  await next();
  await waitFor(host, `document.querySelector('[data-action="timer"][data-t="start"]')`, 4000, 'Knopf „Timer starten“');
  check(/5 Min/.test(await js(host, `document.querySelector('[data-action="timer"][data-t="start"]').innerText`)), 'Timer nennt die Dauer nicht');
  check(!(await js(A, `document.querySelector('[data-timer]')`)), 'Timer läuft schon vor dem Start');
  await mustClick(host, '[data-action="timer"][data-t="start"]', 'Timer starten');
  await waitFor(host, `document.querySelector('.timerbar [data-timer]')`, 3000, 'Timer am Beamer');
  await waitFor(A, `document.querySelector('[data-timer]') && /^[45]:\\d\\d$/.test(document.querySelector('[data-timer] .tm-t').textContent)`, 4000, 'Timer am Gerät');
  await waitFor(B, `document.querySelector('[data-timer]')`, 4000, 'Timer am Handy');
  const t0 = await js(A, `document.querySelector('[data-timer] .tm-t').textContent`);
  await sleep(1600);
  check((await js(A, `document.querySelector('[data-timer] .tm-t').textContent`)) !== t0, 'Timer am Gerät läuft nicht weiter');
  await shot(host, 'n09-timer-beamer'); await shot(A, 'n10-timer-geraet');
  await mustClick(host, '[data-action="timer"][data-t="add"]', '+1 Minute');
  await waitFor(A, `/^[56]:\\d\\d$/.test(document.querySelector('[data-timer] .tm-t')?.textContent || '') && document.querySelector('[data-timer] .tm-t').textContent >= '5:50'`, 3000, 'Eine Minute mehr am Gerät');
  await mustClick(A, '[data-action="t:done"]', 'Ich bin fertig');
  await sleep(300);
  check(!!(await js(A, `document.querySelector('[data-timer]')`)), 'Timer verschwindet nach „Ich bin fertig“');
  await mustClick(host, '[data-action="timer"][data-t="stop"]', 'Timer beenden');
  await waitFor(A, `!document.querySelector('[data-timer]')`, 3000, 'Timer am Gerät beendet');
  await waitFor(host, `document.querySelector('[data-action="timer"][data-t="start"]')`, 3000, 'Timer am Beamer beendet');

  // 5 Fragen der Klasse: stellen, freigeben, unterstützen
  await next();
  await waitFor(A, `document.querySelector('.wordform textarea[name="t"]')`, 5000, 'Formular für Fragen');
  const askQ = (w, t) => js(w, `(()=>{const ta=document.querySelector('.wordform textarea[name="t"]'); ta.value=${JSON.stringify(t)}; ta.form.requestSubmit();})()`);
  await askQ(A, 'Warum ist der Himmel blau?');
  await waitFor(A, `/noch nicht für alle sichtbar/.test(document.getElementById('content').innerText)`, 3000, 'eigene Frage wartet auf Freigabe');
  check(!(await js(B, `document.querySelector('.askmine .askrow')`)), 'Frage ist ohne Freigabe für andere sichtbar');
  await waitFor(host, `/erscheinen nach der Freigabe/.test(document.getElementById('content').innerText)`, 3000, 'Hinweis auf Freigabe am Beamer');
  // Während B tippt, wird eine Frage freigegeben: der getippte Text bleibt erhalten
  await js(B, `(()=>{const ta=document.querySelector('.wordform textarea[name="t"]'); ta.focus(); ta.value='Wie schwer ist eine Wo';})()`);
  await askQ(A, 'Wie entsteht ein Regenbogen?');
  await waitFor(A, `/Du hast deine 2 Fragen gestellt/.test(document.getElementById('content').innerText)`, 3000, 'Grenze der Fragen pro Person');
  const ids = subs().flatMap((v) => v.q.map((q) => q.id));
  check(ids.length === 2, `Fragen gespeichert: ${JSON.stringify(subs())}`);
  for (const id of ids) srv.rooms.moderate(srv.rooms.room.slideId, 'show', id);
  await waitFor(B, `document.querySelectorAll('.askmine .askrow').length === 2`, 4000, 'freigegebene Fragen am Handy');
  check((await js(B, `document.querySelector('.wordform textarea[name="t"]').value`)) === 'Wie schwer ist eine Wo', 'Getippter Text geht beim Neuzeichnen verloren');
  await waitFor(host, `document.querySelectorAll('.asklist .askrow').length === 2`, 4000, 'Fragen am Beamer');
  check(await js(A, `[...document.querySelectorAll('.askmine [data-action="t:up"]')].every(b=>b.disabled)`), 'Eigene Fragen lassen sich unterstützen');
  await js(B, `[...document.querySelectorAll('.askmine .askrow')].find(r=>/Regenbogen/.test(r.innerText)).querySelector('[data-action="t:up"]').click()`);
  await waitFor(host, `document.querySelector('.asklist .askrow .ak-t').textContent.includes('Regenbogen') && document.querySelector('.asklist .askrow .ak-v b').textContent === '1'`, 4000, 'unterstützte Frage steht oben');
  await waitFor(B, `document.querySelector('.askmine .ak-v.on')`, 3000, 'Unterstützung am Handy markiert');
  await askQ(B, 'Wie schwer ist eine Wolke?');
  await sleep(500); await shot(B, 'n11-fragen-handy'); await shot(A, 'n12-fragen-geraet');
  await sleep(300); await shot(host, 'n13-fragen-beamer'); await over(host, 'Fragen am Beamer');
  await js(B, `[...document.querySelectorAll('.askmine .askrow')].find(r=>/Regenbogen/.test(r.innerText)).querySelector('[data-action="t:up"]').click()`);
  await waitFor(host, `[...document.querySelectorAll('.asklist .ak-v b')].every(b=>b.textContent==='0')`, 4000, 'Unterstützung zurückgenommen');

  // 6 Bild beschriften
  await next();
  await waitFor(host, `document.querySelectorAll('.lblbox .lpin').length === 3 && document.querySelector('.lblbox svg')`, 5000, 'Bild mit Punkten am Beamer');
  check((await js(host, `document.querySelectorAll('#content .sfig').length`)) === 1, 'Bild steht doppelt auf der Folie');
  await sleep(500); await shot(host, 'n14-bild-beamer'); await over(host, 'Bild beschriften am Beamer');
  await waitFor(A, `document.querySelectorAll('.lblbox button.lpin').length === 3 && document.querySelectorAll('.lblwords .sortcard').length === 3`, 5000, 'Bild mit Punkten am Gerät');
  const place = async (w, word, i, viaList) => { await clickText(w, '.lblwords .sortcard', word); await mustClick(w, viaList ? `.lblline[data-i="${i}"]` : `.lblbox .lpin[data-i="${i}"]`, `Punkt ${i + 1}`); };
  await clickText(A, '.lblwords .sortcard', 'Okular');
  check(/tippe jetzt den passenden Punkt/.test(await text(A)) && (await js(A, `document.querySelectorAll('.lpin.target').length`)) === 3, 'Hinweis nach der Wahl eines Begriffs fehlt');
  await mustClick(A, '.lblbox .lpin[data-i="0"]', 'Punkt 1');
  await place(A, 'Objektiv', 1, true); await place(A, 'Fuß', 2);
  await sleep(300); await shot(A, 'n15-bild-geraet');
  await mustClick(A, '[data-action="t:check"]', 'Prüfen');
  await waitFor(A, `document.querySelectorAll('.lpin.ok').length === 3`, 3000, 'alle Punkte richtig');
  await place(B, 'Okular', 0); await place(B, 'Fuß', 1); await place(B, 'Objektiv', 2);
  await over(B, 'Bild beschriften am Handy (vor dem Prüfen)');
  await mustClick(B, '[data-action="t:check"]', 'Prüfen');
  await waitFor(B, `document.querySelectorAll('.lpin.no').length === 2 && document.querySelectorAll('.lpin.ok').length === 1 && /Richtig: /.test(document.getElementById('content').innerText)`, 3000, 'Fehler am Handy markiert');
  await sleep(300); await shot(B, 'n16-bild-handy');
  check(JSON.stringify(subs().map((v) => v.join(''))) === '["012","021"]', `Beschriftung gespeichert: ${JSON.stringify(subs())}`);
  // Auswertung am Beamer
  await clickText(host, '#content button', 'Auswertung zeigen');
  await waitFor(host, `document.querySelectorAll('.lblgrid .erow, .lblgrid .item, .lblgrid .eitem').length >= 3 || /zugeordnet/.test(document.getElementById('content').innerText)`, 3000, 'Auswertung der Beschriftung');
  await sleep(700); await shot(host, 'n17-bild-auswertung'); await over(host, 'Auswertung der Beschriftung');

  // 7 ohne Bild: Platzhalter
  await next();
  await waitFor(host, `document.querySelector('.lblimg.none')`, 3000, 'Platzhalter ohne Bild');

  // Editor: Punkte verschieben, Begriff ergänzen
  await mustClick(host, '[data-action="exit"]', 'Beenden');
  await waitFor(host, `document.querySelector('#ov [data-x="1"]')`, 3000, 'Rückfrage mit Auswertung je Spitzname');
  await mustClick(host, '#ov [data-x="1"]', 'Beenden bestätigen');
  await waitFor(host, `document.querySelector('.lcard')`, 6000, 'zurück in der Bibliothek');
  await mustClick(host, `[data-action="edit"][data-id="${L.id}"]`, 'Bearbeiten');
  await waitFor(host, `document.querySelectorAll('.eslide').length === 7`, 8000, 'Editor');
  await js(host, `document.querySelectorAll('.eslide')[5].click()`);
  await waitFor(host, `document.querySelectorAll('.pinedit .lpin').length === 3`, 4000, 'Punkte im Editor');
  const box = await js(host, `(()=>{const p=document.querySelector('.pinedit .lpin[data-pin="0"]'); p.scrollIntoView({block:'center'}); const r=p.getBoundingClientRect(), b=p.closest('.lblbox').getBoundingClientRect(); return { x: r.left+r.width/2, y: r.top+r.height/2, bx: b.left, by: b.top, bw: b.width, bh: b.height };})()`);
  const tx = box.bx + box.bw * 0.8, ty = box.by + box.bh * 0.7;
  await js(host, `(()=>{const p=document.querySelector('.pinedit .lpin[data-pin="0"]'); const ev=(t,x,y,el)=>el.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1}));
    ev('pointerdown',${box.x},${box.y},p); ev('pointermove',${(box.x + tx) / 2},${(box.y + ty) / 2},window); ev('pointermove',${tx},${ty},window); ev('pointerup',${tx},${ty},window);})()`);
  await sleep(400);
  const pos = await js(host, `(()=>{const p=document.querySelector('.pinedit .lpin[data-pin="0"]'); return [parseFloat(p.style.left), parseFloat(p.style.top)];})()`);
  check(Math.abs(pos[0] - 80) < 2 && Math.abs(pos[1] - 70) < 2, `Punkt verschoben: ${pos}`);
  await sleep(500); await shot(host, 'n18-editor-punkte');
  await waitFor(host, `/Gespeichert/.test(document.getElementById('savestate').innerText)`, 6000, 'gespeichert');
  const saved = await js(host, `fetch('/api/host/lessons/${L.id}').then(r=>r.json())`);
  const l0 = (saved.lesson || saved).slides[5].labels[0];
  check(Math.abs(l0.x - 80) < 2 && Math.abs(l0.y - 70) < 2, `Punkt gespeichert: ${JSON.stringify(l0)}`);
  // Folie ohne Bild: Hinweis und Knopf „Bild wählen“
  await js(host, `document.querySelectorAll('.eslide')[6].click()`);
  await waitFor(host, `/Zuerst ein Bild wählen/.test(document.body.innerText)`, 3000, 'Hinweis ohne Bild im Editor');
  // MC: Kästchen für mehrere richtige Antworten
  await js(host, `document.querySelectorAll('.eslide')[0].click()`);
  await waitFor(host, `document.querySelectorAll('input[data-k="correctAny"]').length === 4`, 3000, 'Kästchen „richtig“ im Editor');
  check((await js(host, `document.querySelectorAll('input[data-k="correctAny"]:checked').length`)) === 2, 'Zwei richtige Antworten sind nicht angehakt');
  await sleep(300); await shot(host, 'n19-editor-mc');

  // PDF: alle Folien passen
  const pw = makeWin(1280, 720, 'host', 'Druck');
  await pw.loadURL(`${base}/print?lesson=${L.id}`);
  const res = await Promise.race([js(pw, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
  check(res && res.ok && res.slides === 7 && !(res.over || []).length, `Druckseite: ${JSON.stringify(res)}`);
  // Arbeitsblatt: Bild mit Nummern und Zeilen zum Beschriften – ohne die Begriffe an den Punkten
  const ww = makeWin(900, 1200, 'host', 'Arbeitsblatt');
  await ww.loadURL(`${base}/print?lesson=${L.id}&format=merkblatt&size=a4&sheet=work`);
  const wr = await Promise.race([js(ww, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
  check(wr && wr.ok, `Arbeitsblatt: ${JSON.stringify(wr)}`);
  if (wr && wr.ok) {
    const d = await js(ww, `(()=>{const b=document.querySelector('.mk-wlabel'); return b ? { pins: b.querySelectorAll('.mk-lblimg .mk-pin').length, img: !!b.querySelector('.mk-lblimg svg, .mk-lblimg img'), lines: b.querySelectorAll('.mk-lblline').length, filled: [...b.querySelectorAll('.mk-lblline')].filter(e=>e.textContent.trim()).length, bank: b.querySelector('.mk-bank')?.innerText || '' } : null;})()`);
    check(d && d.pins === 3 && d.img && d.lines === 3 && d.filled === 0 && /Fuß/.test(d.bank) && /Okular/.test(d.bank), `Arbeitsblatt „Bild beschriften“: ${JSON.stringify(d)}`);
    await js(ww, `document.querySelector('.mk-wlabel')?.scrollIntoView()`); await sleep(400); await shot(ww, 'n20-arbeitsblatt');
  }
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
