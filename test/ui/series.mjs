// UI-Test der Themenserien: Die Serie wird direkt in der Übersicht geplant (aufgeklappter Stapel im Bearbeiten-Modus).
// Neue Serie, Lektionen und Platzhalter hinzufügen, Reihenfolge per Ziehen und per Knopf ändern, zwei Themen zur Wahl
// stellen („3a / 3b“) und wieder trennen, Rückgängig, Titel; danach Stapel, „Weiter“, Präsentation mit Wahl des Weges,
// Planung als PDF, Planung mit KI, Import einer älteren Serie (freie Matrix).
// Aufruf: node main/launch.cjs test/ui/series.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const post = (w, url, body, method = 'POST') => js(w, `fetch(${JSON.stringify(url)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.json())`);
// Zeiger-Ereignisse wie eine Maus: drücken, in Schritten bewegen, loslassen. fx/tx: Stelle in der Breite des Elements (0…1)
const point = (w, sel, fx = 0.5, fy = 0.5, scroll = false) => js(w, `(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; if(${scroll}) el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {x:r.left+r.width*${fx},y:r.top+r.height*${fy}};})()`);
async function dragTo(w, from, to, name, tx = 0.5) {
  const b0 = await point(w, to, tx, 0.5, true); // erst das Ziel in den Blick holen, dann beide messen (ohne weiter zu schieben)
  const a = await point(w, from, 0.3, 0.4), b = await point(w, to, tx);
  if (!a || !b || !b0) { report(`${name}: Start oder Ziel fehlt (${from} → ${to})`); return; }
  await js(w, `(()=>{const ev=(t,x,y,el)=>(el||document.elementFromPoint(x,y)||document.body).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse',button:0,buttons:t==='pointerup'?0:1,pointerId:1}));
    const a=${JSON.stringify(a)}, b=${JSON.stringify(b)};
    ev('pointerdown',a.x,a.y);
    for(let i=1;i<=8;i++) ev('pointermove',a.x+(b.x-a.x)*i/8,a.y+(b.y-a.y)*i/8,window);
    ev('pointerup',b.x,b.y,window);})()`);
  await sleep(250);
}
// Abfolge im aufgeklappten Stapel: „Nummer Titel“ je Karte
const order = (w) => js(w, `[...document.querySelectorAll('.sopen .so-item')].map(e=>e.querySelector('.so-nr').textContent+' '+e.querySelector('h3').textContent)`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const item = (t) => `.sopen .so-item[data-card="${t}"]`;
async function closeJoin(w) {
  for (let i = 0; i < 25 && !(await js(w, `!!document.getElementById('ov').innerHTML`)); i++) await sleep(100);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  for (let i = 0; i < 20 && (await js(w, `!!document.getElementById('ov').innerHTML`)); i++) await sleep(100);
}

async function main() {
  const { srv, base } = await startTestServer(3380);
  const w = makeWin(1366, 768, 'host', 'Themenserien');
  await w.loadURL(`${base}/host`);
  await waitFor(w, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const mk = (title, subject, grade) => ({ lesson: { title, subject, grade, sections: [{ name: 'A' }], slides: [{ type: 'title', title }, { type: 'poll', title: 'Frage', question: 'A oder B?', options: ['A', 'B'] }] } });
  const ids = {};
  for (const [t, s, g, card] of [['Bruchrechnen', 'Mathematik', '6. Schulstufe', { color: 'blue', graphic: 'lib:rechner' }], ['Prozente', 'Mathematik', '7. Schulstufe', { color: 'violet' }], ['Zinsen', 'Mathematik', '7. Schulstufe', { color: 'orange' }], ['Zellen', 'Biologie', '6. Schulstufe', { color: 'teal', graphic: 'lib:mikroskop' }]]) {
    const L = await post(w, '/api/host/lessons', mk(t, s, g));
    ids[t] = L.id;
    await post(w, `/api/host/lessons/${L.id}/card`, card, 'PUT');
  }
  await js(w, 'location.reload()');
  await waitFor(w, `document.querySelectorAll('.lcard').length === 5 && document.querySelector('.libbtns [data-action="newSeries"]')`, 6000, 'Übersicht mit „Neue Serie“');

  // ---------- Neu angelegt und nichts verändert: speichern oder verwerfen? ----------
  const lessonCount = () => js(w, `fetch('/api/host/lessons').then(r=>r.json()).then(l=>l.length)`);
  const openNew = async () => { await mustClick(w, '.libbtns [data-action="new"]', 'Neue Lektion'); await waitFor(w, `/^#\\/edit\\//.test(location.hash) && document.querySelector('[data-action="back"]') && document.querySelectorAll('.eslide').length >= 1`, 8000, 'Editor der neuen Lektion'); await sleep(400); };
  await openNew();
  check((await lessonCount()) === 6, 'Die neue Lektion ist nicht angelegt');
  await mustClick(w, '[data-action="back"]', 'Zurück ohne Änderung');
  await waitFor(w, `document.querySelector('#ov [data-k="drop"]') && document.querySelector('#ov [data-k="keep"]')`, 3000, 'Frage: speichern oder verwerfen');
  check(/Neue Lektion speichern\?/.test(await js(w, `document.getElementById('ov').innerText`)), 'Die Frage nennt die neue Lektion nicht');
  await sleep(200); await shot(w, 't00-speichern-oder-verwerfen');
  await mustClick(w, '#ov [data-k=""]', 'Weiter bearbeiten');
  check(/^#\/edit\//.test(await js(w, 'location.hash')), '„Weiter bearbeiten“ schließt den Editor');
  await mustClick(w, '[data-action="back"]', 'Zurück');
  await mustClick(w, '#ov [data-k="drop"]', 'Verwerfen');
  await waitFor(w, `location.hash === '#/' && document.querySelectorAll('.lcard').length === 5`, 6000, 'Übersicht ohne die verworfene Lektion');
  check((await lessonCount()) === 5, 'Die verworfene Lektion liegt noch im Ordner');
  // „Speichern“ behält sie; nach einer Änderung wird nicht mehr gefragt
  await openNew();
  await mustClick(w, '[data-action="back"]', 'Zurück');
  await mustClick(w, '#ov [data-k="keep"]', 'Speichern');
  await waitFor(w, `location.hash === '#/' && document.querySelectorAll('.lcard').length === 6`, 6000, 'Übersicht mit der behaltenen Lektion');
  await openNew();
  await js(w, `(()=>{const i=document.querySelector('input[data-f="title"]'); i.value='Geändert'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await mustClick(w, '[data-action="back"]', 'Zurück nach einer Änderung');
  await waitFor(w, `location.hash === '#/' && document.querySelectorAll('.lcard').length === 7`, 6000, 'Nach einer Änderung wird ohne Frage gespeichert');
  check(!(await js(w, `document.getElementById('ov').innerHTML`)), 'Nach einer Änderung wird trotzdem gefragt');
  for (const l of await js(w, `fetch('/api/host/lessons').then(r=>r.json())`)) if (!Object.values(ids).includes(l.id) && /^Neue Lektion|^Geändert/.test(l.title)) await js(w, `fetch('/api/host/lessons/${l.id}',{method:'DELETE'}).then(r=>r.json())`);
  await js(w, 'location.reload()');
  await waitFor(w, `document.querySelectorAll('.lcard').length === 5`, 6000, 'Übersicht wie zuvor');
  // dasselbe für eine neue Themenserie
  await mustClick(w, '.libbtns [data-action="newSeries"]', 'Neue Serie');
  await waitFor(w, `document.querySelector('.sopen.editing [data-action="seDone"]')`, 6000, 'Neue Serie in der Planungsansicht');
  await mustClick(w, '.so-btns [data-action="seDone"]', 'Fertig ohne Änderung');
  await waitFor(w, `document.querySelector('#ov [data-k="drop"]')`, 3000, 'Frage bei der neuen Serie');
  check(/Neue Themenserie speichern\?/.test(await js(w, `document.getElementById('ov').innerText`)), 'Die Frage nennt die neue Serie nicht');
  await mustClick(w, '#ov [data-k="drop"]', 'Verwerfen');
  await waitFor(w, `!document.querySelector('.sopen, .sstack') && document.querySelectorAll('.lcard').length === 5`, 6000, 'Die verworfene Serie ist weg');
  check((await js(w, `fetch('/api/host/series').then(r=>r.json()).then(l=>l.length)`)) === 0, 'Die verworfene Serie liegt noch im Ordner');

  // ---------- Neue Serie: öffnet sich gleich in der Übersicht zum Bearbeiten ----------
  await mustClick(w, '.libbtns [data-action="newSeries"]', 'Neue Serie');
  await waitFor(w, `document.querySelector('.sopen.editing [data-se="title"]') && document.querySelector('.sopen.editing .so-add')`, 6000, 'Planungsansicht in der Übersicht');
  check((await js(w, 'location.hash')) === '#/' && !(await js(w, `document.querySelector('.sgrid, .serside')`)), 'Es gibt noch eine eigene Matrix-Seite');
  check(await js(w, `document.activeElement === document.querySelector('[data-se="title"]')`), 'Der Titel der neuen Serie ist nicht gleich zum Überschreiben bereit');
  await js(w, `(()=>{for(const [k,v] of [['title','Mathe 1. Semester'],['subject','Mathematik'],['grade','6. Schulstufe'],['description','Von Brüchen zu Prozenten.']]){const i=document.querySelector('[data-se="'+k+'"]'); i.value=v; i.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await sleep(200);
  check(await js(w, `document.activeElement && !!document.querySelector('.sopen.editing')`), 'Tippen im Kopf zeichnet die Ansicht neu');

  // Vorhandene Lektionen hinzufügen: Liste mit Suche, mehrere hintereinander
  await mustClick(w, '.sopen .so-add', '+ Thema hinzufügen');
  await mustClick(w, '#ov [data-action="seAddLesson"]', 'Vorhandene Lektion');
  await waitFor(w, `document.querySelectorAll('#sePickList .sitem').length === 5`, 3000, 'Liste der Lektionen');
  await js(w, `(()=>{const i=document.getElementById('sePickQ'); i.value='zell'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  check(same(await js(w, `[...document.querySelectorAll('#sePickList .si-t')].map(e=>e.textContent)`), ['Zellen']), 'Suche in der Lektionsliste filtert nicht');
  await js(w, `(()=>{const i=document.getElementById('sePickQ'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  for (const t of ['Bruchrechnen', 'Prozente', 'Zinsen', 'Zellen']) await mustClick(w, `#sePickList [data-add="${ids[t]}"]`, `${t} hinzufügen`);
  check((await js(w, `document.querySelectorAll('#sePickList .sitem.used').length`)) === 4, 'Hinzugefügte Lektionen sind in der Liste nicht markiert');
  await mustClick(w, '#ov [data-x="close"]', 'Fertig (Liste)');
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozente', '3 Zinsen', '4 Zellen']), `Lektionen hinzugefügt: ${await order(w)}`);
  check(!(await js(w, `[...document.querySelectorAll('#libresults .lgrid:not(.so-grid) > .lcard h3')].some(e=>['Bruchrechnen','Prozente','Zinsen','Zellen'].includes(e.textContent))`)), 'Lektionen der Serie stehen zusätzlich einzeln in der Übersicht');
  check(!(await js(w, `document.querySelector('.sopen.editing .so-item [data-action="present"]')`)), 'In der Planungsansicht haben die Karten noch ihre Präsentieren-Knöpfe');

  // Platzhalter
  await mustClick(w, '.so-btns [data-action="seAdd"]', 'Thema hinzufügen (Kopf)');
  await mustClick(w, '#ov [data-action="seAddFree"]', 'Platzhalter');
  await waitFor(w, `document.getElementById('fcTitle')`, 3000, 'Dialog Platzhalter');
  await js(w, `(()=>{document.getElementById('fcTitle').value='Schularbeit'; document.getElementById('fcNote').value='Termin im Jänner'; document.querySelector('#ov [data-col="rose"]').click();})()`);
  check((await js(w, `document.getElementById('fcTitle').value`)) === 'Schularbeit', 'Farbwahl löscht die Eingaben');
  await mustClick(w, '#ov [data-x="ok"]', 'Platzhalter hinzufügen');
  await waitFor(w, `document.querySelectorAll('.sopen .so-item').length === 5 && document.querySelector('.sopen .lcard.sfree [data-action="seFree"]')`, 3000, 'Platzhalter in der Abfolge');
  const card = async (t) => (await js(w, `(()=>{const e=[...document.querySelectorAll('.sopen .so-item')].find(x=>x.querySelector('h3').textContent===${JSON.stringify(t)}); return e?e.dataset.card:'';})()`));
  const [cB, cP, cZi, cZe, cS] = [await card('Bruchrechnen'), await card('Prozente'), await card('Zinsen'), await card('Zellen'), await card('Schularbeit')];
  await sleep(300); await shot(w, 't01-planung');

  // ---------- Reihenfolge: ziehen (davor / dahinter), Knöpfe, Rückgängig ----------
  await dragTo(w, item(cS), item(cP), 'Schularbeit vor Prozente', 0.1);
  check(same(await order(w), ['1 Bruchrechnen', '2 Schularbeit', '3 Prozente', '4 Zinsen', '5 Zellen']), `Ziehen „davor“: ${await order(w)}`);
  await dragTo(w, item(cS), item(cZe), 'Schularbeit hinter Zellen', 0.92);
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozente', '3 Zinsen', '4 Zellen', '5 Schularbeit']), `Ziehen „dahinter“: ${await order(w)}`);
  await mustClick(w, `${item(cZe)} [data-action="seStep"][data-d="-1"]`, 'Zellen eine Stelle nach vorne');
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozente', '3 Zellen', '4 Zinsen', '5 Schularbeit']), `Knopf „nach vorne“: ${await order(w)}`);
  check(await js(w, `document.querySelector('${item(cB)} [data-action="seStep"][data-d="-1"]').disabled && document.querySelector('${item(cS)} [data-action="seStep"][data-d="1"]').disabled`), 'Am Anfang und Ende lassen sich die Knöpfe drücken');
  await mustClick(w, '.so-btns [data-action="seUndo"]', 'Rückgängig');
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozente', '3 Zinsen', '4 Zellen', '5 Schularbeit']), `Rückgängig: ${await order(w)}`);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true}))`); await sleep(150);
  check((await order(w))[2] === '3 Zellen', 'Strg+Y wiederholt nicht');
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))`); await sleep(150);
  check((await order(w))[2] === '3 Zinsen', 'Strg+Z nimmt nicht zurück');

  // ---------- Zwei Themen zur Wahl: auf die Mitte ziehen ----------
  await dragTo(w, item(cZi), item(cP), 'Zinsen auf die Mitte von Prozente', 0.5);
  check(same(await order(w), ['1 Bruchrechnen', '2a Prozente', '2b Zinsen', '3 Zellen', '4 Schularbeit']), `Paar bilden: ${await order(w)}`);
  check((await js(w, `document.querySelectorAll('.sopen .so-pair').length`)) === 1 && (await js(w, `document.querySelector('.sopen .so-pair .so-or').textContent`)) === 'oder', 'Das Paar hat kein „oder“');
  check(await js(w, `(()=>{const p=document.querySelector('.so-pair').getBoundingClientRect(), a=document.querySelector('.so-grid>.so-item').getBoundingClientRect(); return p.width > a.width*1.7;})()`), 'Das Paar nimmt nicht zwei Plätze der Reihe ein');
  await sleep(300); await shot(w, 't02-paar');
  // ein drittes Thema passt nicht dazu: es landet davor oder dahinter
  await dragTo(w, item(cZe), item(cP), 'Zellen auf das Paar', 0.6);
  check((await js(w, `document.querySelectorAll('.sopen .so-pair .so-item').length`)) === 2, 'An einer Stelle stehen mehr als zwei Themen');
  await mustClick(w, '.so-btns [data-action="seUndo"]', 'Rückgängig');
  check(same(await order(w), ['1 Bruchrechnen', '2a Prozente', '2b Zinsen', '3 Zellen', '4 Schularbeit']), `Nach Rückgängig: ${await order(w)}`);
  // im Paar tauschen (auf den Partner ziehen), Paar auflösen, mit dem Knopf wieder bilden
  await dragTo(w, item(cZi), item(cP), 'Zinsen vor Prozente im Paar', 0.2);
  check(same((await order(w)).slice(1, 3), ['2a Zinsen', '2b Prozente']), `Tauschen im Paar: ${await order(w)}`);
  await mustClick(w, `${item(cP)} [data-action="seUnpair"]`, 'Wahl auflösen');
  check(same(await order(w), ['1 Bruchrechnen', '2 Zinsen', '3 Prozente', '4 Zellen', '5 Schularbeit']), `Paar auflösen: ${await order(w)}`);
  await mustClick(w, `${item(cP)} [data-action="sePair"]`, 'Zur Wahl mit der Stelle davor');
  check(same(await order(w), ['1 Bruchrechnen', '2a Zinsen', '2b Prozente', '3 Zellen', '4 Schularbeit']), `Paar per Knopf: ${await order(w)}`);
  check(await js(w, `document.querySelector('${item(cB)} [data-action="sePair"]').disabled && document.querySelector('${item(cZe)} [data-action="sePair"]').disabled`), '„Zur Wahl“ ist auch dort möglich, wo es nicht geht (erste Karte, nach einem Paar)');
  // ganze Stelle verschieben; Platzhalter bearbeiten; entfernen
  await mustClick(w, `${item(cZe)} [data-action="seStep"][data-d="1"]`, 'Zellen nach hinten');
  check(same(await order(w), ['1 Bruchrechnen', '2a Zinsen', '2b Prozente', '3 Schularbeit', '4 Zellen']), `Stelle verschieben: ${await order(w)}`);
  await mustClick(w, `${item(cS)} [data-action="seFree"]`, 'Platzhalter bearbeiten');
  await waitFor(w, `document.getElementById('fcTitle') && document.getElementById('fcTitle').value === 'Schularbeit' && document.getElementById('fcNote').value === 'Termin im Jänner'`, 3000, 'Dialog mit den Angaben des Platzhalters');
  await js(w, `document.getElementById('fcTitle').value='1. Schularbeit'`);
  await mustClick(w, '#ov [data-x="ok"]', 'Übernehmen');
  check((await order(w))[3] === '3 1. Schularbeit', 'Platzhalter wurde nicht umbenannt');
  await waitFor(w, `/Gespeichert/.test(document.getElementById('sestatus').textContent)`, 5000, 'gespeichert');
  let S = (await post(w, '/api/host/series', null, 'GET').catch(() => null)) || await js(w, `fetch('/api/host/series').then(r=>r.json())`);
  const sid = S[0].id;
  S = await js(w, `fetch('/api/host/series/${sid}').then(r=>r.json())`);
  check(S.title === 'Mathe 1. Semester' && S.subject === 'Mathematik' && S.description === 'Von Brüchen zu Prozenten.' && S.layout === 'rows', `Angaben der Serie nicht gespeichert: ${JSON.stringify([S.title, S.subject, S.description, S.layout])}`);
  check(same(S.cards.map((c) => [c.title, c.col, c.row]), [['Bruchrechnen', 0, 0], ['Zinsen', 0, 1], ['Prozente', 1, 1], ['1. Schularbeit', 0, 2], ['Zellen', 0, 3]]) && S.links.length === 5, `Gespeicherte Abfolge: ${JSON.stringify(S.cards.map((c) => [c.title, c.col, c.row]))}, ${S.links.length} Verbindungen`);

  // ---------- Fertig: Stapel wie gewohnt, Paar bleibt sichtbar ----------
  await mustClick(w, '.so-btns [data-action="seDone"]', 'Fertig');
  await waitFor(w, `document.querySelector('.sopen:not(.editing)') && document.querySelectorAll('.sopen .so-item [data-action="present"]').length === 4`, 5000, 'Aufgeklappter Stapel nach „Fertig“');
  check(same(await order(w), ['1 Bruchrechnen', '2a Zinsen', '2b Prozente', '3 1. Schularbeit', '4 Zellen']) && (await js(w, `document.querySelectorAll('.sopen .so-pair').length`)) === 1, `Stapel nach „Fertig“: ${await order(w)}`);
  check(/Mathe 1\. Semester/.test(await js(w, `document.querySelector('.sopen h2').textContent`)) && /4 von 5 Themen mit Präsentation/.test(await js(w, `document.querySelector('.sopen').innerText`)), 'Kopf des Stapels zeigt Titel oder Fortschritt nicht');
  check(/Starten mit „Bruchrechnen“/.test(await js(w, `document.querySelector('.sopen .st-next').innerText`)) && (await js(w, `document.querySelectorAll('.sopen [data-action="fillCard"]').length`)) === 1, '„Starten mit“ oder „Thema erstellen“ fehlt');
  await sleep(500); await shot(w, 't03-stapel-offen');
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await waitFor(w, `document.querySelector('.sstack .smini svg') && !document.querySelector('.sopen')`, 3000, 'Esc klappt die Serie zu; Deckblatt zeigt die Abfolge');
  check((await js(w, `document.querySelectorAll('.sstack .smini svg rect').length`)) === 10 && /Themenserie · 5 Themen/.test(await js(w, `document.querySelector('.sstack .st-badge').textContent`)), 'Vorschau der Abfolge auf dem Deckblatt stimmt nicht');
  await sleep(400); await shot(w, 't04-stapel');

  // ---------- Präsentieren: nach Bruchrechnen stehen zwei Wege zur Wahl ----------
  await mustClick(w, '.sstack [data-action="openStack"]', 'Aufklappen');
  await waitFor(w, `document.querySelector('.sopen .so-item [data-action="present"]')`, 3000, 'Stapel offen');
  await mustClick(w, `${item(cB)} [data-action="present"]`, 'Bruchrechnen präsentieren');
  await waitFor(w, `location.hash === '#/present'`, 6000, 'Präsentation aus der Serie');
  await closeJoin(w);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await waitFor(w, `/Nächstes Thema/.test(document.getElementById('next').innerText) && !document.getElementById('next').disabled`, 4000, '„Nächstes Thema“ auf der letzten Folie');
  await mustClick(w, '#next', 'Nächstes Thema');
  await waitFor(w, `document.querySelectorAll('#ov .nextmenu [data-next]').length === 2`, 3000, 'Auswahl aus zwei Wegen');
  check(/welchen Weg geht ihr/.test(await js(w, `document.getElementById('ov').innerText`)) && same(await js(w, `[...document.querySelectorAll('#ov .nextmenu [data-next]')].map(b=>b.dataset.next)`), [ids.Zinsen, ids.Prozente]), 'Die Auswahl nennt nicht beide Themen der Stelle');
  await sleep(300); await shot(w, 't05-welcher-weg');
  await mustClick(w, `#ov [data-next="${ids.Prozente}"]`, 'Weg: Prozente');
  const t1 = Date.now();
  while (Date.now() - t1 < 6000 && !(srv.rooms.room && srv.rooms.room.lesson.id === ids.Prozente)) await sleep(150);
  check(!!srv.rooms.room && srv.rooms.room.lesson.id === ids.Prozente, 'Der gewählte Weg wurde nicht gestartet');
  await waitFor(w, `location.hash === '#/present' && /Prozente/.test(document.body.innerText)`, 5000, 'Präsentation des gewählten Themas');
  await closeJoin(w);
  // nach dem gewählten Weg geht es mit der nächsten Stelle weiter (Platzhalter übersprungen) – nicht mit dem anderen Weg
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await waitFor(w, `/Nächstes Thema/.test(document.getElementById('next').innerText)`, 4000, '„Nächstes Thema“ nach dem gewählten Weg');
  await mustClick(w, '#next', 'Nächstes Thema');
  await waitFor(w, `document.querySelectorAll('#ov .nextmenu [data-next]').length === 1`, 3000, 'Ein nächstes Thema');
  check(same(await js(w, `[...document.querySelectorAll('#ov .nextmenu [data-next]')].map(b=>b.dataset.next)`), [ids.Zellen]) && /1\. Schularbeit/.test(await js(w, `document.getElementById('ov').innerText`)), 'Nach dem gewählten Weg kommt nicht die nächste Stelle');
  await mustClick(w, '#ov [data-next="_back"]', 'Zurück zur Themenserie');
  await waitFor(w, `location.hash === '#/' && document.querySelectorAll('.sopen .so-item').length === 5`, 8000, 'Zurück in der Übersicht – die Serie ist aufgeklappt');
  check(/Weiter mit „Zellen“/.test(await js(w, `document.querySelector('.sopen .st-next').innerText`)), `„Weiter mit“ nach dem Paar: ${await js(w, `document.querySelector('.sopen .st-next').innerText`)}`);

  // ---------- Planung als Tabelle (PDF): Nummern der Abfolge, „Zur Wahl“ ----------
  const pl = makeWin(1123, 794, 'host', 'Planung');
  await pl.loadURL(`${base}/print?series=${sid}&plan=1`);
  const pres = await pl.webContents.executeJavaScript('window.printReady', true);
  check(pres && pres.ok && pres.slides === 5, `Planung: ${JSON.stringify(pres)}`);
  const rows = await js(pl, `[...document.querySelectorAll('.ptable tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.replace(/\\s+/g,' ').trim()))`);
  check(same(rows.map((r) => [r[0], r[1].split(' ')[0], r[4]]), [['1', 'Bruchrechnen', ''], ['2a', 'Zinsen', 'oder 2b'], ['2b', 'Prozente', 'oder 2a'], ['3', '1.', ''], ['4', 'Zellen', '']]), `Planungstabelle: ${JSON.stringify(rows.map((r) => [r[0], r[1], r[4]]))}`);
  check((await js(pl, `[...document.querySelectorAll('.ptable th')].map(t=>t.textContent)`)).includes('Zur Wahl') && await js(pl, `document.documentElement.scrollWidth <= 1123`), 'Kopf der Planung stimmt nicht oder die Tabelle ist zu breit');
  await sleep(300); await shot(pl, 't06-planung');
  pl.destroy();

  // ---------- Ältere Serie (freie Matrix mit Pfeilen) importieren: wird zur Abfolge, Verzweigung zum Paar ----------
  const old = { format: 'plenum-serie', version: 1, id: 'T-alt-1', title: 'Alte Matrix', cards: [{ id: 'a', col: 3, row: 2, title: 'Anfang' }, { id: 'b', col: 4, row: 1, title: 'Weg eins' }, { id: 'c', col: 4, row: 3, title: 'Weg zwei' }, { id: 'd', col: 6, row: 2, title: 'Ende' }],
    links: [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'b', to: 'd' }, { from: 'c', to: 'd' }] };
  const imp = await post(w, '/api/host/series', { series: old });
  await js(w, 'location.reload()');
  await waitFor(w, `document.querySelectorAll('.sstack, .sopen').length === 2`, 8000, 'Zwei Serien in der Übersicht');
  await mustClick(w, `.sstack[data-stack="${imp.id}"] [data-action="openStack"]`, 'Alte Serie aufklappen');
  await waitFor(w, `document.querySelector('.sopen[data-open="${imp.id}"]')`, 4000, 'Alte Serie offen');
  check(same(await order(w), ['1 Anfang', '2a Weg eins', '2b Weg zwei', '3 Ende']), `Ältere Serie umgestellt: ${await order(w)}`);
  // „Reihenfolge bearbeiten“ aus dem aufgeklappten Stapel; entfernen schließt die Lücke und löst das Paar
  await mustClick(w, '.sopen [data-action="openSeries"]', 'Reihenfolge bearbeiten');
  await waitFor(w, `document.querySelector('.sopen.editing .so-tools')`, 4000, 'Planungsansicht der alten Serie');
  const cW = await card('Weg eins');
  await mustClick(w, `${item(cW)} [data-action="seRemove"]`, 'Weg eins entfernen');
  check(same(await order(w), ['1 Anfang', '2 Weg zwei', '3 Ende']) && !(await js(w, `document.querySelector('.sopen .so-pair')`)), `Entfernen: ${await order(w)}`);
  await dragTo(w, item(await card('Anfang')), '.sopen .so-add', 'Anfang ans Ende ziehen');
  check(same(await order(w), ['1 Weg zwei', '2 Ende', '3 Anfang']), `Ans Ende ziehen: ${await order(w)}`);
  for (let i = 0; i < 3 && (await js(w, `document.querySelectorAll('#libresults .lgrid:not(.so-grid)').length`)) > 0; i++) { // Folie läuft bei 1366×768 nicht über den Rand
    const over = await js(w, `document.documentElement.scrollWidth - document.documentElement.clientWidth`); check(over <= 1, `Die Übersicht ist breiter als das Fenster (${over}px)`); break;
  }
  await mustClick(w, '.so-btns [data-action="seDone"]', 'Fertig');
  await waitFor(w, `document.querySelector('.sopen:not(.editing)')`, 5000, 'Fertig');

  // ---------- Mit KI planen: einfache Abfolge, keine Verzweigungen ----------
  await mustClick(w, '.libbtns [data-action="aiMenu"]', 'Mit KI erstellen');
  await mustClick(w, '#ov [data-action="aiSeries"]', 'Eine Themenserie planen');
  await waitFor(w, `document.getElementById('asTopic')`, 4000, 'Dialog Themenserie planen');
  check(!(await js(w, `document.getElementById('asBranch')`)), 'Der Schalter „Verzweigungen zulassen“ ist noch da');
  await js(w, `(()=>{const i=document.getElementById('asTopic'); i.value='Die Zelle'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await mustClick(w, '#ov [data-ai="next"]', 'Prompt erstellen');
  await waitFor(w, `document.getElementById('asAnswer')`, 3000, 'Schritt 2');
  const sprompt = await js(w, `document.querySelector('.aiprompt textarea').value`);
  check(/Thema der Serie: Die Zelle/.test(sprompt) && /ohne Verzweigungen/.test(sprompt) && !/"nach"/.test(sprompt) && /Abfolge von Themenkarten/.test(sprompt), 'Prompt für die Serie stimmt nicht');
  const sanswer = '```json\n' + JSON.stringify({ titel: 'Die Zelle', fach: 'Biologie', beschreibung: 'Vom Aufbau bis zur Teilung.', themen: [{ nr: 1, titel: 'Was ist eine Zelle?', nach: [] }, { nr: 2, titel: 'Pflanzenzelle', nach: [1] }, { nr: 3, titel: 'Tierzelle', nach: [1] }] }) + '\n```';
  await js(w, `document.getElementById('asAnswer').value = ${JSON.stringify(sanswer)}`);
  await mustClick(w, '#ov [data-ai="parse"]', 'Antwort prüfen');
  await waitFor(w, `/3 Themen als Platzhalter – in dieser Reihenfolge/.test(document.getElementById('ov').innerText)`, 4000, 'Prüfung der Antwort');
  await mustClick(w, '#ov [data-ai="create"]', 'Themenserie anlegen');
  await waitFor(w, `document.querySelector('.sopen') && /Die Zelle/.test(document.querySelector('.sopen h2').textContent)`, 8000, 'Die KI-Serie ist in der Übersicht aufgeklappt');
  check(same(await order(w), ['1 Was ist eine Zelle?', '2 Pflanzenzelle', '3 Tierzelle']) && (await js(w, `document.querySelectorAll('.sopen [data-action="fillCard"]').length`)) === 3, `KI-Serie: ${await order(w)}`);
  await sleep(500); await shot(w, 't07-ki-serie');
  // alte Adresse einer Serie führt in die Übersicht
  await js(w, `location.hash = '#/serie/${sid}'; location.reload()`);
  await waitFor(w, `document.querySelector('.sopen[data-open="${sid}"]')`, 8000, 'Alte Adresse #/serie/… klappt die Serie in der Übersicht auf');
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
