// UI-Test „Offene Antworten“ am Beamer: Karten, die schon dastehen, dürfen nicht neu aufblitzen, wenn sich etwas anderes ändert
// (ein Gerät kommt dazu oder geht, eine weitere Antwort trifft ein). Nur die neue Karte erscheint mit Bewegung.
// Aufruf: node main/launch.cjs test/ui/open.mjs [Ausgabeordner]
import { app } from 'electron';
import { io as ioc } from 'socket.io-client';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Freitext', sections: [{ name: 'Teil', color: 'teal' }], slides: [
  { type: 'open', title: 'Deine Idee', question: 'Wie könnte unsere Schule Wasser sparen?', maxLength: 200, maxAnswers: 2, approval: false },
  { type: 'open', title: 'Mit Freigabe', question: 'Was fällt dir ein?', approval: true }] };
// Wie viele Karten bewegen sich gerade oder sind nicht voll sichtbar? Über 700 ms alle 50 ms nachsehen.
const moving = (win) => js(win, `(async()=>{ let max = 0, texts = new Set();
  for (let k = 0; k < 14; k++) { const cs = [...document.querySelectorAll('.wall .wcard')].filter(e => e.getAnimations().some(a => a.playState === 'running') || +getComputedStyle(e).opacity < 1);
    cs.forEach(e => texts.add(e.textContent)); max = Math.max(max, cs.length); await new Promise(r => setTimeout(r, 50)); }
  return { max, texts: [...texts] }; })()`);

async function main() {
  const { srv, base } = await startTestServer(3480);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const L = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: LESSON }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  const kids = [];
  const join = async (k) => { const s = ioc(base, { transports: ['websocket'], forceNew: true }); await new Promise((r) => s.on('connect', r)); await new Promise((r) => s.emit('join', { cid: `offen${k}abcdefgh`, proto: 1 }, r)); kids.push(s); return s; };
  const say = (s, slide, text) => new Promise((r) => s.emit('submit', { slideId: slide.id, data: { text } }, r));
  const [s1, s2] = L.slides;
  for (let k = 0; k < 4; k++) await join(k);
  const TEXTS = ['Wasserhahn beim Händewaschen zudrehen', 'Regenwasser für den Schulgarten sammeln', 'Tropfende Hähne sofort melden', 'Kürzer duschen nach dem Turnen'];
  for (let k = 0; k < 4; k++) check((await say(kids[k], s1, TEXTS[k])).ok, `Antwort ${k + 1} abgelehnt`);
  await waitFor(host, `document.querySelectorAll('.wall .wcard').length === 4`, 5000, 'vier Antworten am Beamer');
  await sleep(1200);
  check((await moving(host)).max === 0, 'Karten bewegen sich, obwohl nichts passiert');
  await shot(host, 'o01-antworten');

  // ein Gerät kommt dazu, eines geht: nichts darf aufblitzen
  let m = moving(host); await join(9); m = await m;
  check(m.max === 0, `Gerät kommt dazu: ${m.max} Karte(n) blitzen neu auf (${m.texts.join(' | ').slice(0, 120)})`);
  m = moving(host); kids.pop().close(); m = await m;
  check(m.max === 0, `Gerät geht: ${m.max} Karte(n) blitzen neu auf`);
  // eine weitere Antwort: nur die neue Karte bewegt sich
  m = moving(host); await say(kids[0], s1, 'Wasser aus der Trinkflasche nicht wegschütten'); m = await m;
  await waitFor(host, `document.querySelectorAll('.wall .wcard').length === 5`, 4000, 'fünfte Antwort');
  check(m.texts.every((t) => /Trinkflasche/.test(t)), `neue Antwort: auch alte Karten blitzen auf (${m.texts.join(' | ').slice(0, 160)})`);
  // Moderation öffnen und schließen: die Karten bleiben stehen
  m = moving(host); await mustClick(host, '[data-action="t:set"][data-k="mod"], [data-action="t:mod"]', 'Moderation'); m = await m;
  check(m.max === 0, `Moderation öffnen: ${m.max} Karte(n) blitzen neu auf`);
  await sleep(300); await shot(host, 'o02-moderation');

  // mit Freigabe: nach „Alle zeigen“ erscheinen die Karten einmal und bleiben
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(host, `document.querySelector('.wall-empty')`, 4000, 'zweite Folie');
  for (let k = 0; k < 3; k++) await say(kids[k], s2, `Idee Nummer ${k + 1}`);
  await waitFor(host, `/nach der Freigabe/.test(document.querySelector('.wall-empty')?.innerText || '')`, 4000, 'Antworten warten auf Freigabe');
  await mustClick(host, '[data-mod="showAll"]', 'Alle zeigen');
  await waitFor(host, `document.querySelectorAll('.wall .wcard').length === 3`, 4000, 'freigegebene Antworten');
  await sleep(1200);
  m = moving(host); await join(10); await say(kids[0], s1, 'x'); m = await m;
  check(m.max === 0, `nach der Freigabe: ${m.max} Karte(n) blitzen neu auf`);
  kids.forEach((s) => s.close());
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
