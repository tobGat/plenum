// UI-Test der Website-Folie: Adresse und QR-Code am Beamer, Knopf auf den Geräten der Klasse (neuer Tab),
// mit „direkt in der Folie anzeigen“ die eingebettete Seite über die Rahmen-Seite /web/<Folie>.
// Anfragen nach außen werden auf eine lokale Datei umgeleitet – der Test läuft ohne Internet.
// Aufruf: node main/launch.cjs test/ui/web.mjs [Ausgabeordner]
import { app, session } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Website-Test', subject: 'Informatik', grade: '6. Schulstufe', sections: [{ name: 'Programmieren', color: 'orange', icon: 'puzzle' }], slides: [
  { type: 'web', section: 'Programmieren', title: 'Programmieren mit Scratch', url: 'scratch.mit.edu/projects/editor', label: 'Scratch öffnen', intro: 'Öffne Scratch und baue dein erstes Programm.', tasks: ['Lass die Katze 10 Schritte gehen.', 'Füge einen Klang hinzu.'], discussion: 'Was war schwierig?' },
  { type: 'website', section: 'Programmieren', title: 'Übung in der Folie', url: 'https://example.org/uebung', embed: true, intro: 'Bearbeite die Übung.' },
  { type: 'web', section: 'Programmieren', title: 'Noch offen' },
  { type: 'poll', section: 'Programmieren', title: 'Mit Link', question: 'Lies zuerst [die Anleitung](https://example.org/anleitung) – wie schwer war das?', hint: 'Hilfe: www.example.org/hilfe.', options: ['leicht', 'schwer'], discussion: 'Mehr unter https://example.org/mehr' },
] };
const frames = (win) => win.webContents.mainFrame.framesInSubtree.map((f) => f.url);

async function main() {
  const { srv, base } = await startTestServer(3360);
  const seen = [];
  for (const part of ['host', 'persist:w']) session.fromPartition(part).webRequest.onBeforeRequest({ urls: ['https://example.org/*', 'https://scratch.mit.edu/*'] }, (d, cb) => { seen.push(`${part} ${d.url}`); cb({ redirectURL: `${base}/license.txt` }); });
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const r = await js(host, `fetch('/api/host/import/parse',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ text: JSON.stringify(LESSON) }))}}).then(r=>r.json())`);
  check(r.lesson && r.lesson.slides.length === 4 && r.lesson.slides.slice(0, 3).every((s) => s.type === 'web'), `Import: ${JSON.stringify(r.errors)}`);
  const L = await js(host, `fetch('/api/host/import/commit',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: r.lesson, mode: 'new' }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion in der Bibliothek');
  check(/1 Folie ist noch unvollständig/.test(await js(host, `document.querySelector('.lcard .lc-todo')?.innerText || ''`)), 'Folie ohne Adresse wird nicht als unvollständig markiert');

  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#ov [data-t="go"]')`, 4000, 'Rückfrage wegen der unvollständigen Folie');
  check(/Adresse der Website fehlt/.test(await js(host, `document.getElementById('ov').innerText`)), 'Rückfrage nennt die fehlende Adresse nicht');
  await mustClick(host, '#ov [data-t="go"]', 'Trotzdem starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('#ov .ovbox')`, 4000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);

  // Beamer: Adresse, QR-Code, Aufträge – nichts wird von außen geladen
  await waitFor(host, `document.querySelector('.wposter img.wqr') && document.querySelector('.wposter img.wqr').naturalWidth > 0`, 5000, 'QR-Code am Beamer');
  const h1 = await js(host, `({ text: document.getElementById('content').innerText, link: document.querySelector('.wposter a.btn')?.href || '', frame: !!document.querySelector('iframe'), tasks: document.querySelectorAll('.vtasks li').length })`);
  check(/Scratch öffnen/.test(h1.text) && /scratch\.mit\.edu\/projects\/editor/.test(h1.text), `Beamer nennt Beschriftung oder Adresse nicht: ${h1.text}`);
  check(h1.link === 'https://scratch.mit.edu/projects/editor' && !h1.frame && h1.tasks === 2, `Beamer: ${JSON.stringify(h1)}`);
  for (let i = 0; i < 3; i++) { const o = await js(host, `(()=>{const m=document.getElementById('content'); return m.scrollHeight-m.clientHeight;})()`); check(o <= 2, `Website-Folie läuft über (${o}px)`); }
  await sleep(600); await shot(host, 'w01-beamer');

  // Gerät der Klasse: Auftrag und Knopf, der die Seite in einem neuen Tab öffnet
  const tab = makeWin(1180, 820, 'persist:w', 'Tablet');
  await tab.loadURL(`${base}/`);
  await waitFor(tab, `document.querySelector('a.wopen')`, 8000, 'Knopf am Gerät');
  const t1 = await js(tab, `(()=>{const a=document.querySelector('a.wopen'); return { href: a.href, target: a.target, rel: a.rel, text: a.innerText.trim(), frame: !!document.querySelector('iframe'), tasks: document.querySelectorAll('.vtasks li').length, body: document.getElementById('content').innerText };})()`);
  check(t1.href === 'https://scratch.mit.edu/projects/editor' && t1.target === '_blank' && /noopener/.test(t1.rel) && t1.text === 'Scratch öffnen' && !t1.frame && t1.tasks === 2, `Gerät: ${JSON.stringify(t1)}`);
  check(/Öffne Scratch und baue/.test(t1.body) && /neuen Tab/.test(t1.body), 'Gerät zeigt Auftrag oder Hinweis nicht');
  await sleep(500); await shot(tab, 'w02-geraet-knopf');
  check(seen.length === 0, `Ohne Klick wurde etwas von außen geladen: ${seen.join(', ')}`);

  // Zweite Folie: direkt in der Folie. Am Beamer erst nach dem Klick, am Gerät sofort – beide über die Rahmen-Seite
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(host, `document.querySelector('[data-action="t:show"]')`, 3000, '„Hier anzeigen“ am Beamer');
  check(!(await js(host, `document.querySelector('iframe')`)), 'Beamer bettet ohne Klick ein');
  await waitFor(tab, `document.querySelector('iframe.wframe')`, 5000, 'eingebettete Website am Gerät');
  const sid = srv.rooms.room.slideId;
  const t2 = await js(tab, `(()=>{const f=document.querySelector('iframe.wframe'); const r=f.getBoundingClientRect(); return { src: f.getAttribute('src'), h: Math.round(r.height), w: Math.round(r.width), out: document.querySelector('.wembed a.vopen')?.href || '' };})()`);
  check(t2.src === `/web/${sid}?u=https%3A%2F%2Fexample.org%2Fuebung` && t2.h >= 400 && t2.w >= 600 && t2.out === 'https://example.org/uebung', `Gerät (eingebettet): ${JSON.stringify(t2)}`);
  await waitFor(tab, `true`, 100); await sleep(700);
  check(frames(tab).length === 3 && frames(tab).some((u) => u.includes(`/web/${sid}?`)), `Gerät: Rahmen ${JSON.stringify(frames(tab))}`);
  check(seen.some((x) => x === 'persist:w https://example.org/uebung'), `Gerät hat die Website nicht geladen: ${seen.join(', ')}`);
  const csp = await js(tab, `Promise.all(['/','/web/${sid}'].map(u=>fetch(u).then(r=>r.headers.get('content-security-policy'))))`);
  check(!/https:/.test(csp[0]) && /frame-src https: http:/.test(csp[1]), `Sicherheitsrichtlinie: ${JSON.stringify(csp)}`);
  await shot(tab, 'w03-geraet-eingebettet');
  // Neuer Abgleich mit dem Dienst (z. B. nach kurzer Funkstille): die eingebettete Seite bleibt stehen und lädt nicht neu
  await js(tab, `document.querySelector('iframe.wframe').dataset.mark = '1'`);
  const before = seen.length;
  srv.rooms.setSync(true); await sleep(500);
  check((await js(tab, `document.querySelector('iframe.wframe')?.dataset.mark`)) === '1' && seen.length === before, 'Eingebettete Website wird beim Abgleich neu geladen');

  await mustClick(host, '[data-action="t:show"]', 'Hier anzeigen');
  await waitFor(host, `document.querySelector('iframe.wframe')`, 3000, 'eingebettete Website am Beamer');
  await sleep(700);
  check(frames(host).some((u) => u.includes(`/web/${sid}?`)) && seen.some((x) => x === 'host https://example.org/uebung'), `Beamer: Rahmen ${JSON.stringify(frames(host))}`);
  await shot(host, 'w04-beamer-eingebettet');
  await mustClick(host, '[data-action="t:hide"]', 'Website schließen');
  await waitFor(host, `!document.querySelector('iframe.wframe') && document.querySelector('[data-action="t:show"]')`, 3000, 'Startbild nach dem Schließen');

  // Dritte Folie: Platzhalter ohne Adresse
  await mustClick(host, '[data-action="next"]', 'Weiter');
  await waitFor(host, `document.querySelector('.vposter.hold')`, 3000, 'Platzhalter am Beamer');
  check(/Noch keine Adresse/.test(await js(host, `document.querySelector('.vposter.hold').innerText`)), 'Platzhalter nennt die fehlende Adresse nicht');
  await waitFor(tab, `!document.querySelector('iframe') && /Website fehlt noch/.test(document.getElementById('content').innerText)`, 4000, 'Platzhalter am Gerät');

  // Vierte Folie: Links im Text einer Aufgabe – am Beamer und am Gerät anklickbar
  await mustClick(host, '[data-action="next"]', 'Weiter');
  const links = `[...document.querySelectorAll('#content a.tlink')].map(a=>[a.textContent, a.href, a.target, a.rel].join('|'))`;
  const A1 = 'die Anleitung|https://example.org/anleitung|_blank|noopener noreferrer';
  await waitFor(host, `document.querySelectorAll('#content a.tlink').length >= 2`, 4000, 'Links am Beamer');
  const hl = await js(host, links);
  check(hl[0] === A1 && hl.includes('example.org/mehr|https://example.org/mehr|_blank|noopener noreferrer'), `Links am Beamer: ${JSON.stringify(hl)}`);
  await waitFor(tab, `document.querySelectorAll('#content a.tlink').length === 2`, 4000, 'Links am Gerät');
  const tl = await js(tab, links);
  check(tl[0] === A1 && tl[1] === 'example.org/hilfe|https://www.example.org/hilfe|_blank|noopener noreferrer', `Links am Gerät: ${JSON.stringify(tl)}`);
  await sleep(400); await shot(tab, 'w06-geraet-link');

  // Editor: neue Website-Folie beginnt ohne Adresse; Vorschau für Beamer und Gerät
  await mustClick(host, '[data-action="exit"]', 'Beenden');
  await mustClick(host, '#ov [data-r="1"]', 'Beenden bestätigen');
  await waitFor(host, `document.querySelector('.lcard')`, 6000, 'zurück in der Bibliothek');
  await mustClick(host, '.lcard .lc-todo', 'Markierung öffnet den Editor');
  await waitFor(host, `document.querySelectorAll('.eslide').length === 4 && document.querySelector('input[data-f="url"]')`, 8000, 'Editor mit der unvollständigen Folie');
  await mustClick(host, '.etodobar', 'Zur unvollständigen Folie');
  await waitFor(host, `document.querySelector('.ftodo') && /Adresse der Website fehlt/.test(document.querySelector('.ftodo').innerText)`, 3000, 'Hinweis im Formular');
  await js(host, `(()=>{const i=document.querySelector('input[data-f="url"]'); i.value='https://www.geogebra.org/classic'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor(host, `!document.querySelector('.eslide.todo') && !document.querySelector('.etodobar')`, 4000, 'Markierung verschwindet mit der Adresse');
  check(!!(await js(host, `document.querySelector('input[data-f="embed"]')`)), 'Schalter „direkt in der Folie anzeigen“ fehlt');
  await sleep(900); await shot(host, 'w05-editor');

  // PDF: Adresse und QR-Code statt der Knöpfe
  await waitFor(host, `/Gespeichert/.test(document.getElementById('savestate').innerText)`, 6000, 'gespeichert');
  const pw = makeWin(1280, 720, 'host', 'Druck');
  await pw.loadURL(`${base}/print?lesson=${L.id}`);
  const res = await Promise.race([js(pw, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
  check(res && res.ok && res.slides === 4 && !(res.over || []).length, `Druckseite: ${JSON.stringify(res)}`);
  if (res && res.ok) {
    const d = await js(pw, `(()=>{const f=document.querySelector('iframe').contentDocument; return { url: f.querySelector('.vurl')?.textContent || '', qr: !!f.querySelector('img.wqr'), frames: f.querySelectorAll('iframe').length };})()`);
    check(/scratch\.mit\.edu\/projects\/editor/.test(d.url) && d.qr && d.frames === 0, `Druck: ${JSON.stringify(d)}`);
  }
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
