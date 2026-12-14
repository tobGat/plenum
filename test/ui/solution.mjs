// UI-Test der drei Ansichten einer Aufgabe am Beamer: Aufgabe | Lösung | Auswertung.
// „Lösung“ zeigt die richtige Lösung (kein Diagramm), „Auswertung“ das Diagramm; dieselbe Ansicht noch einmal = zurück zur Aufgabe.
// Aufruf: node main/launch.cjs test/ui/solution.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
// je Folie: woran die Lösung am Beamer zu erkennen ist
const SLIDES = [
  [{ type: 'mc', title: 'Multiple Choice', question: 'Wie heißt die Hauptstadt von Österreich?', explanation: 'Wien ist auch ein Bundesland.', options: [{ text: 'Graz', correct: false }, { text: 'Wien', correct: true }, { text: 'Linz', correct: false }] }, `document.querySelectorAll('.opt.ok').length === 1 && /Wien/.test(document.querySelector('.opt.ok')?.innerText || '') && /Bundesland/.test(document.body.innerText)`],
  [{ type: 'truefalse', title: 'Richtig oder falsch', question: 'Stimmt das?', items: [{ text: 'Die Donau fließt durch Linz.', correct: true }, { text: 'Der Inn mündet in Wien.', correct: false, explanation: 'Er mündet in Passau.' }] }, `[...document.querySelectorAll('.choice')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.innerText.trim()).join() === 'Richtig,Falsch' && /Passau/.test(document.body.innerText)`],
  [{ type: 'sort', title: 'Zuordnen', question: 'Fluss oder Stadt?', categories: [{ name: 'Fluss', items: ['Inn', 'Enns'] }, { name: 'Stadt', items: ['Wels'] }] }, `document.querySelectorAll('.bucket').length === 2 && /Inn/.test(document.querySelector('.bucket')?.innerText || '') && !/Wels/.test(document.querySelector('.bucket')?.innerText || '')`],
  [{ type: 'order', title: 'Reihenfolge', question: 'Ordne.', items: ['Quelle', 'Bach', 'Fluss', 'Meer'] }, `[...document.querySelectorAll('.item.ok .tx')].map(e=>e.innerText.trim()).join() === 'Quelle,Bach,Fluss,Meer'`],
  [{ type: 'order', title: 'Zeitstrahl', question: 'Wann war das?', timeline: true, dates: ['1492', '1789', '1918', '1955'], items: ['Kolumbus', 'Französische Revolution', 'Erste Republik', 'Staatsvertrag'] }, `[...document.querySelectorAll('.tl-slot')].map(e=>e.innerText.replace(/\\s+/g,' ').trim()).join('|') === '1492 Kolumbus|1789 Französische Revolution|1918 Erste Republik|1955 Staatsvertrag' && !document.querySelector('.tl-pool')`],
  [{ type: 'match', title: 'Paare', question: 'Verbinde.', pairs: [{ left: 'Hund', right: 'bellt' }, { left: 'Katze', right: 'miaut' }, { left: 'Kuh', right: 'muht' }] }, `document.querySelectorAll('.item.ok .mpair').length === 3 && /Hund\\s*→\\s*bellt/.test(document.querySelector('.mpair').innerText.replace(/\\n/g,' '))`],
  [{ type: 'short', title: 'Kurzantwort', question: 'Bei wie viel Grad kocht Wasser?', answers: ['100', 'hundert'], explanation: 'Auf Meereshöhe.' }, `document.querySelector('.solbig b')?.innerText.trim() === '100' && /hundert/.test(document.querySelector('.solbig').innerText) && /Meereshöhe/.test(document.body.innerText)`],
  [{ type: 'puzzle', title: 'Rätsel', variant: 'crossword', words: [{ word: 'Regen', clue: 'fällt aus Wolken' }, { word: 'Eis', clue: 'gefrorenes Wasser' }, { word: 'Nebel', clue: 'Wolke am Boden' }] }, `/R/.test(document.querySelector('.pzwrap')?.innerText || '')`],
];

async function main() {
  const { srv, base } = await startTestServer(3450);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const L = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: { title: 'Lösungen', sections: [{ name: 'Teil', color: 'teal' }], slides: SLIDES.map((x) => x[0]) } }))}}).then(r=>r.json())`);
  check(L.slides.length === SLIDES.length, `Lektion hat ${L.slides.length} statt ${SLIDES.length} Folien`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await sleep(300);
  const key = (k) => js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true}))`);
  const on = () => js(host, `[...document.querySelectorAll('.viewctl button')].map(b=>b.classList.contains('on')?1:0).join('')`);
  for (let i = 0; i < SLIDES.length; i++) {
    const [s, cond] = SLIDES[i], name = s.title;
    await waitFor(host, `document.querySelector('.shead, h1, h2') && document.querySelectorAll('.viewctl button').length === 3 && document.querySelector('#hnum b').textContent === '${i + 1}'`, 5000, `${name}: drei Reiter`);
    check((await on()) === '100', `${name}: beginnt nicht mit der Aufgabe`);
    const task = await js(host, `document.querySelector('#content').innerText`);
    await sleep(500); await shot(host, `a${String(i + 1).padStart(2, '0')}-${s.timeline ? 'zeitstrahl' : s.type}-aufgabe`);
    check(await js(host, `document.querySelector('#content').scrollWidth <= document.querySelector('#content').clientWidth + 1`), `${name}: Aufgabe ist breiter als die Folie`);
    await mustClick(host, '[data-action="solution"]', 'Lösung');
    await waitFor(host, `document.querySelector('#content.solview') && !document.querySelector('.evalbox') && (${cond})`, 4000, `${name}: Lösung sichtbar, kein Diagramm`);
    check((await on()) === '010', `${name}: Reiter „Lösung“ nicht markiert`);
    check(await js(host, `document.querySelector('#content').scrollWidth <= document.querySelector('#content').clientWidth + 1`), `${name}: Lösung ist breiter als die Folie`);
    await sleep(700); await shot(host, `s${String(i + 1).padStart(2, '0')}-${s.timeline ? 'zeitstrahl' : s.type}`);
    await mustClick(host, '[data-action="eval"]', 'Auswertung');
    await waitFor(host, `document.querySelector('.evalbox') && !document.querySelector('#content.solview')`, 4000, `${name}: Auswertung (Diagramm)`);
    check((await on()) === '001', `${name}: Reiter „Auswertung“ nicht markiert`);
    await mustClick(host, '[data-action="viewTask"]', 'Aufgabe');
    await waitFor(host, `!document.querySelector('.evalbox') && !document.querySelector('#content.solview')`, 4000, `${name}: zurück zur Aufgabe`);
    if (s.type !== 'puzzle') check((await js(host, `document.querySelector('#content').innerText`)) === task, `${name}: die Aufgabe sieht nach dem Zurückschalten anders aus`);
    // Tasten: L = Lösung ein/aus, A = Auswertung ein/aus
    await key('l'); await waitFor(host, `document.querySelector('#content.solview')`, 3000, `${name}: Taste L`);
    await key('a'); await waitFor(host, `document.querySelector('.evalbox')`, 3000, `${name}: Taste A`);
    await key('a'); await waitFor(host, `!document.querySelector('.evalbox') && !document.querySelector('#content.solview')`, 3000, `${name}: Taste A noch einmal`);
    if (i < SLIDES.length - 1) await mustClick(host, '[data-action="next"]', 'Weiter');
  }
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
