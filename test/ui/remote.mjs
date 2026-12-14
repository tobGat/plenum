// UI-Test der Fernbedienung: am Computer koppeln (QR-Schlüssel bzw. Code), am Smartphone blättern, Notizen lesen,
// Auswertung umschalten, trennen. Ein zweites Gerät mit demselben Schlüssel bleibt draußen.
// Aufruf: node main/launch.cjs test/ui/remote.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Fernbedienung', sections: [{ name: 'Teil', color: 'teal' }], slides: [
  { type: 'title', title: 'Willkommen', notes: 'Zuerst die Hausübung einsammeln.' },
  { type: 'mc', title: 'Frage', question: 'Was ist 2 + 2?', options: [{ text: 'vier', correct: true }, { text: 'fünf', correct: false }] },
  { type: 'open', title: 'Deine Idee', question: 'Was fällt dir ein?', approval: true },
] };

async function main() {
  const { srv, base } = await startTestServer(3410);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const L = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: LESSON }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await sleep(300);

  // Ohne Kopplung: Seite zeigt die Code-Eingabe; falscher Code wird abgelehnt
  const phone = makeWin(400, 780, 'p1', 'Smartphone');
  const errs = [];
  phone.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errs.push(msg); });
  await phone.loadURL(`${base}/remote`);
  await waitFor(phone, `document.querySelector('.rc-code')`, 6000, 'Code-Eingabe am Smartphone');
  await sleep(300); await shot(phone, 'r01-koppeln');

  // Kopplung am Computer öffnen
  await mustClick(host, '[data-action="remote"]', 'Fernbedienung');
  await waitFor(host, `document.querySelector('#ov .rccode') && document.querySelector('#ov .qrimg')`, 5000, 'Kopplungs-Dialog');
  const offer = await js(host, `({ code: document.querySelector('#ov .rccode').textContent.replace(/\\s/g,''), src: decodeURIComponent(document.querySelector('#ov .qrimg').getAttribute('src')), loaded: document.querySelector('#ov .qrimg').complete && document.querySelector('#ov .qrimg').naturalWidth > 0 })`);
  const key = (/remote#k=([\w-]+)$/.exec(offer.src) || [])[1];
  check(/^\d{6}$/.test(offer.code) && key && key.length >= 20, `Kopplung: Code oder Schlüssel fehlt (${JSON.stringify(offer)})`);
  await sleep(500);
  check(await js(host, `document.querySelector('#ov .qrimg').naturalWidth > 0`), 'QR-Code wird nicht angezeigt');
  await shot(host, 'r02-dialog');
  const type = (w, v) => js(w, `(()=>{document.querySelector('.rc-code').value=${JSON.stringify(v)}; document.querySelector('[data-action="pairBtn"]').click();})()`);
  await type(phone, offer.code === '111111' ? '222222' : '111111');
  await waitFor(phone, `/stimmt nicht/.test(document.body.innerText)`, 4000, 'falscher Code abgelehnt');
  // mit dem QR-Schlüssel koppeln
  await phone.loadURL(`${base}/remote#k=${key}`);
  await waitFor(phone, `document.querySelector('.rc-nav') && /Willkommen/.test(document.body.innerText)`, 6000, 'Fernbedienung gekoppelt');
  check(!/k=/.test(await js(phone, 'location.href')), 'der Schlüssel bleibt in der Adresszeile stehen');
  check(/Hausübung einsammeln/.test(await js(phone, `document.querySelector('.rc-notes').innerText`)), 'Notizen fehlen am Smartphone');
  await waitFor(host, `!document.querySelector('#ov .rccode') && /verbunden/.test(document.querySelector('[data-action="remote"]').innerText)`, 4000, 'Computer zeigt „verbunden“');
  await sleep(300); await shot(phone, 'r03-fernbedienung');
  check(await js(phone, `document.documentElement.scrollWidth <= innerWidth`), 'Fernbedienung ist breiter als das Display');

  // zweites Gerät mit demselben Schlüssel
  const other = makeWin(400, 780, 'p2', 'Fremdes Handy');
  await other.loadURL(`${base}/remote#k=${key}`);
  await waitFor(other, `document.querySelector('.rc-code') && /abgelaufen/.test(document.body.innerText)`, 6000, 'zweites Gerät abgewiesen');
  other.destroy();

  // blättern
  await mustClick(phone, '[data-action="next"]', 'Weiter');
  await waitFor(host, `/Was ist 2 \\+ 2/.test(document.body.innerText)`, 4000, 'Beamer folgt der Fernbedienung');
  await waitFor(phone, `/Folie 2 von 3/i.test(document.body.innerText) && document.querySelector('[data-action="eval"]')`, 4000, 'Smartphone zeigt Folie 2 mit Auswertung');
  await mustClick(phone, '[data-action="eval"]', 'Auswertung');
  await waitFor(host, `document.querySelector('.evalbox')`, 4000, 'Auswertung am Beamer eingeschaltet');
  await mustClick(phone, '[data-action="eval"]', 'Auswertung');
  await waitFor(host, `!document.querySelector('.evalbox')`, 4000, 'Auswertung am Beamer ausgeschaltet');
  await mustClick(phone, '[data-action="sol"]', 'Lösung');
  await waitFor(host, `document.querySelector('#content.solview .opt.ok') && !document.querySelector('.evalbox')`, 4000, 'Lösung am Beamer eingeschaltet');
  await mustClick(phone, '[data-action="sol"]', 'Lösung');
  await waitFor(host, `!document.querySelector('#content.solview')`, 4000, 'Lösung am Beamer ausgeschaltet');
  // am Computer blättern: das Smartphone zieht nach
  await mustClick(host, '[data-action="next"]', 'Weiter am Computer');
  await waitFor(phone, `/Folie 3 von 3/i.test(document.body.innerText) && document.querySelector('[data-mod="showAll"]')`, 4000, 'Smartphone folgt dem Computer; Freigabe sichtbar');
  check(await js(phone, `document.querySelector('[data-action="next"]').disabled`), '„Weiter“ ist auf der letzten Folie nicht gesperrt');
  await js(phone, `(()=>{const s=document.querySelector('.rc-sel'); s.value=${JSON.stringify(L.slides[0].id)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor(host, `/Willkommen/.test(document.querySelector('#content').innerText)`, 4000, 'Springen zu einer Folie');
  await sleep(300); await shot(phone, 'r04-letzte');

  // neu laden: bleibt gekoppelt
  await phone.loadURL(`${base}/remote`);
  await waitFor(phone, `document.querySelector('.rc-nav')`, 6000, 'nach Neuladen weiter gekoppelt');
  // trennen am Computer
  await mustClick(host, '[data-action="remote"]', 'Fernbedienung (trennen)');
  await waitFor(host, `document.querySelector('#ov [data-r="1"]')`, 3000, 'Rückfrage');
  await mustClick(host, '#ov [data-r="1"]', 'Trennen');
  await waitFor(phone, `/Getrennt/.test(document.body.innerText)`, 4000, 'Smartphone zeigt „Getrennt“');
  await waitFor(host, `!/verbunden/.test(document.querySelector('[data-action="remote"]').innerText)`, 3000, 'Computer zeigt nicht mehr „verbunden“');
  check(!errs.length, `Fehler in der Konsole des Smartphones: ${errs.slice(0, 3).join(' | ')}`);
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
