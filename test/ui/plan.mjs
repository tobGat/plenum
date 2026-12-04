// UI-Test des Jahresplans: Themenserien in einer Reihe. Neuer Plan (unverändert schließen → Rückfrage), Serien hinzufügen,
// Zeitraum eintragen, Reihenfolge per Ziehen und per Knopf, herausnehmen; zugeklappte Karte, „Weiter“, eine Serie im Plan
// aufklappen, Präsentation über die Seriengrenze, Jahresplanung als Tabelle, Menü der Serie, Löschen.
// Aufruf: node main/launch.cjs test/ui/plan.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const post = (w, url, body, method = 'POST') => js(w, `fetch(${JSON.stringify(url)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.json())`);
const get = (w, url) => js(w, `fetch(${JSON.stringify(url)}).then(r=>r.json())`);
const point = (w, sel, fx = 0.5, fy = 0.5, scroll = false) => js(w, `(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; if(${scroll}) el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {x:r.left+r.width*${fx},y:r.top+r.height*${fy}};})()`);
async function dragTo(w, from, to, name, tx = 0.5) {
  await point(w, to, tx, 0.5, true);
  const a = await point(w, from, 0.3, 0.55), b = await point(w, to, tx);
  if (!a || !b) { report(`${name}: Start oder Ziel fehlt (${from} → ${to})`); return; }
  await js(w, `(()=>{const ev=(t,x,y,el)=>(el||document.elementFromPoint(x,y)||document.body).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse',button:0,buttons:t==='pointerup'?0:1,pointerId:1}));
    const a=${JSON.stringify(a)}, b=${JSON.stringify(b)};
    ev('pointerdown',a.x,a.y);
    for(let i=1;i<=8;i++) ev('pointermove',a.x+(b.x-a.x)*i/8,a.y+(b.y-a.y)*i/8,window);
    ev('pointerup',b.x,b.y,window);})()`);
  await sleep(250);
}
// Stapel im aufgeklappten Jahresplan: „Nummer Titel“
const order = (w) => js(w, `[...document.querySelectorAll('.popen .po-item')].map(e=>e.querySelector('.so-nr').textContent+' '+e.querySelector('.sstack h3').textContent)`);
async function closeJoin(w) {
  for (let i = 0; i < 25 && !(await js(w, `!!document.getElementById('ov').innerHTML`)); i++) await sleep(100);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  for (let i = 0; i < 20 && (await js(w, `!!document.getElementById('ov').innerHTML`)); i++) await sleep(100);
}

async function main() {
  const { srv, base } = await startTestServer(3390);
  const w = makeWin(1366, 768, 'host', 'Jahresplan');
  await w.loadURL(`${base}/host`);
  await waitFor(w, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  check(!(await js(w, `document.querySelector('.libbtns [data-action="plNew"]')`)), '„Jahresplan“ wird angeboten, obwohl es noch keine Themenserie gibt');
  const mk = (title) => ({ lesson: { title, subject: 'Mathematik', grade: '6. Schulstufe', sections: [{ name: 'A' }], slides: [{ type: 'title', title }, { type: 'poll', title: 'Frage', question: 'A oder B?', options: ['A', 'B'] }] } });
  const ids = {}, sid = {};
  for (const t of ['Brüche 1', 'Brüche 2', 'Prozente 1', 'Prozente 2', 'Zinsen 1']) ids[t] = (await post(w, '/api/host/lessons', mk(t))).id;
  const ser = async (title, color, cards) => { const S = await post(w, '/api/host/series', { series: { title, subject: 'Mathematik', grade: '6. Schulstufe', layout: 'rows', cards } }); await post(w, `/api/host/series/${S.id}/look`, { color }, 'PUT'); sid[title] = S.id; };
  await ser('Bruchrechnen', 'blue', [{ col: 0, row: 0, title: 'Brüche 1', lesson: ids['Brüche 1'] }, { col: 0, row: 1, title: 'Brüche 2', lesson: ids['Brüche 2'] }]);
  await ser('Prozentrechnen', 'violet', [{ col: 0, row: 0, title: 'Wiederholung' }, { col: 0, row: 1, title: 'Prozente 1', lesson: ids['Prozente 1'] }, { col: 1, row: 1, title: 'Prozente 2', lesson: ids['Prozente 2'] }]);
  await ser('Zinsrechnen', 'teal', [{ col: 0, row: 0, title: 'Zinsen 1', lesson: ids['Zinsen 1'] }]);
  await js(w, 'location.reload()');
  await waitFor(w, `document.querySelectorAll('.sstack').length === 3 && document.querySelector('.libbtns [data-action="plNew"]')`, 8000, 'Drei Serien und der Knopf „Jahresplan“');
  check(await js(w, `(()=>{const b=document.querySelector('.libbtns').getBoundingClientRect(); return b.right <= document.documentElement.clientWidth + 1;})()`), 'Die Knöpfe oben laufen über den Rand');

  // ---------- Neuer Jahresplan: unverändert „Fertig“ → speichern oder verwerfen? ----------
  await mustClick(w, '.libbtns [data-action="plNew"]', 'Jahresplan');
  await waitFor(w, `document.querySelector('.popen.editing [data-pl="title"]') && document.querySelector('.popen.editing .so-add')`, 6000, 'Neuer Jahresplan zum Bearbeiten');
  check(await js(w, `document.activeElement === document.querySelector('[data-pl="title"]')`), 'Der Titel ist nicht gleich zum Überschreiben bereit');
  await mustClick(w, '.popen [data-action="plDone"]', 'Fertig ohne Änderung');
  await waitFor(w, `document.querySelector('#ov [data-k="drop"]')`, 3000, 'Frage: speichern oder verwerfen');
  check(/Neuen Jahresplan speichern\?/.test(await js(w, `document.getElementById('ov').innerText`)), 'Die Frage nennt den Jahresplan nicht');
  await mustClick(w, '#ov [data-k=""]', 'Weiter bearbeiten');
  await js(w, `(()=>{for(const [k,v] of [['title','Mathematik 2b – Schuljahr 2026/27'],['subject','Mathematik'],['grade','6. Schulstufe'],['description','Was wir heuer vorhaben.']]){const i=document.querySelector('[data-pl="'+k+'"]'); i.value=v; i.dispatchEvent(new Event('input',{bubbles:true}));}})()`);

  // Themenserien hinzufügen: die Liste bleibt offen, bis keine mehr übrig ist
  await mustClick(w, '.popen .so-add', '+ Themenserie hinzufügen');
  await waitFor(w, `document.querySelectorAll('#ov [data-action="plAddGo"]').length === 3`, 3000, 'Liste der Themenserien');
  for (const t of ['Prozentrechnen', 'Bruchrechnen', 'Zinsrechnen']) { await mustClick(w, `#ov [data-action="plAddGo"][data-id="${sid[t]}"]`, `${t} hinzufügen`); await sleep(150); }
  check(!(await js(w, `document.getElementById('ov').innerHTML`)), 'Die Liste schließt sich nicht, wenn alle Serien vergeben sind');
  check(same(await order(w), ['1 Prozentrechnen', '2 Bruchrechnen', '3 Zinsrechnen']), `Hinzugefügt: ${await order(w)}`);
  check((await js(w, `document.querySelectorAll('#libresults > .lgrid > .sstack').length`)) === 0, 'Themenserien des Plans stehen zusätzlich einzeln in der Übersicht');
  const entry = async (t) => js(w, `(()=>{const e=[...document.querySelectorAll('.popen .po-item')].find(x=>x.querySelector('.sstack h3').textContent===${JSON.stringify(t)}); return e?e.dataset.entry:'';})()`);
  const [eP, eB, eZ] = [await entry('Prozentrechnen'), await entry('Bruchrechnen'), await entry('Zinsrechnen')];
  const it = (e) => `.popen .po-item[data-entry="${e}"]`;

  // Reihenfolge: ziehen und Knöpfe; Zeitraum eintragen
  await dragTo(w, it(eB), it(eP), 'Bruchrechnen vor Prozentrechnen', 0.2);
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozentrechnen', '3 Zinsrechnen']), `Ziehen: ${await order(w)}`);
  await mustClick(w, `${it(eZ)} [data-action="plStep"][data-d="-1"]`, 'Zinsrechnen nach vorne');
  check(same(await order(w), ['1 Bruchrechnen', '2 Zinsrechnen', '3 Prozentrechnen']), `Knopf: ${await order(w)}`);
  await dragTo(w, it(eZ), it(eP), 'Zinsrechnen hinter Prozentrechnen', 0.85);
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozentrechnen', '3 Zinsrechnen']), `Ziehen „dahinter“: ${await order(w)}`);
  await js(w, `(()=>{for(const [e,v] of [[${JSON.stringify(eB)},'Sept.–Okt.'],[${JSON.stringify(eP)},'Nov.–Jän.']]){const i=document.querySelector('[data-plspan="'+e+'"]'); i.value=v; i.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  check(!!(await js(w, `document.querySelector('.popen.editing')`)), 'Tippen zeichnet die Ansicht neu');
  await sleep(300); await shot(w, 'p01-bearbeiten');
  await waitFor(w, `/Gespeichert/.test(document.getElementById('plstatus').textContent)`, 5000, 'gespeichert');
  const P = (await get(w, '/api/host/plans'))[0];
  check(P.title === 'Mathematik 2b – Schuljahr 2026/27' && same(P.items.map((x) => [x.series, x.span || '']), [[sid.Bruchrechnen, 'Sept.–Okt.'], [sid.Prozentrechnen, 'Nov.–Jän.'], [sid.Zinsrechnen, '']]), `Gespeicherter Plan: ${JSON.stringify(P)}`);

  // ---------- Fertig: aufgeklappter Plan mit Stapeln, Zeitraum und „Starten mit“ ----------
  await mustClick(w, '.popen [data-action="plDone"]', 'Fertig');
  await waitFor(w, `document.querySelector('.popen:not(.editing)') && document.querySelectorAll('.popen .po-item .sstack').length === 3`, 5000, 'Aufgeklappter Jahresplan');
  check(!(await js(w, `document.getElementById('ov').innerHTML`)), 'Nach Änderungen wird trotzdem gefragt');
  check(same(await js(w, `[...document.querySelectorAll('.popen .po-span:not(.none)')].map(e=>e.textContent.trim())`), ['Sept.–Okt.', 'Nov.–Jän.']) && /3 Themenserien · 6 Themen · 5 mit Präsentation/.test(await js(w, `document.querySelector('.popen .so-tt').innerText`)), `Kopf oder Zeiträume: ${await js(w, `document.querySelector('.popen .so-tt').innerText`)}`);
  check(/Starten mit „Brüche 1“/.test(await js(w, `document.querySelector('.popen > .so-head .st-next').innerText`)), '„Starten mit“ nennt nicht das erste Thema des Plans');
  await sleep(500); await shot(w, 'p02-aufgeklappt');
  // eine Serie im Plan aufklappen: Sie öffnet sich im Plan in voller Breite; Esc klappt erst die Serie, dann den Plan zu
  await mustClick(w, `.popen .sstack[data-stack="${sid.Bruchrechnen}"] [data-action="openStack"]`, 'Serie im Plan aufklappen');
  await waitFor(w, `document.querySelector('.popen .sopen[data-open="${sid.Bruchrechnen}"] .so-item [data-action="present"]')`, 4000, 'Serie im Plan aufgeklappt');
  check(await js(w, `(()=>{const s=document.querySelector('.popen .sopen').getBoundingClientRect(), p=document.querySelector('.popen').getBoundingClientRect(); return s.width > p.width*0.9 && s.left >= p.left;})()`), 'Die aufgeklappte Serie nimmt nicht die Breite des Plans ein');
  await sleep(600); await shot(w, 'p03-serie-im-plan');

  // ---------- Präsentieren: nach dem letzten Thema der Serie geht es mit der nächsten Serie weiter ----------
  await mustClick(w, `.popen .sopen .so-item [data-action="present"][data-id="${ids['Brüche 2']}"]`, 'Brüche 2 präsentieren');
  await waitFor(w, `location.hash === '#/present'`, 6000, 'Präsentation');
  await closeJoin(w);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await waitFor(w, `/Nächstes Thema/.test(document.getElementById('next').innerText) && !document.getElementById('next').disabled`, 4000, '„Nächstes Thema“ am Ende der Serie');
  await mustClick(w, '#next', 'Nächstes Thema');
  await waitFor(w, `document.querySelectorAll('#ov .nextmenu [data-next]').length === 2`, 3000, 'Auswahl aus der nächsten Serie');
  const txt = await js(w, `document.getElementById('ov').innerText`);
  check(/letzte Thema von „Bruchrechnen“/.test(txt) && /Jahresplan „Mathematik 2b – Schuljahr 2026\/27“/.test(txt) && /Themenserie „Prozentrechnen“/.test(txt) && /Wiederholung/.test(txt), `Die Frage nennt Plan und nächste Serie nicht: ${txt}`);
  await sleep(300); await shot(w, 'p04-naechste-serie');
  await mustClick(w, `#ov [data-next="${ids['Prozente 1']}"]`, 'Weiter mit Prozente 1');
  const t1 = Date.now();
  while (Date.now() - t1 < 6000 && !(srv.rooms.room && srv.rooms.room.lesson.id === ids['Prozente 1'])) await sleep(150);
  check(!!srv.rooms.room && srv.rooms.room.lesson.id === ids['Prozente 1'], 'Das erste Thema der nächsten Serie wurde nicht gestartet');
  await waitFor(w, `location.hash === '#/present' && /Prozente 1/.test(document.body.innerText)`, 5000, 'Präsentation der nächsten Serie');
  await closeJoin(w);
  await mustClick(w, '[data-action="exit"]', 'Beenden');
  await mustClick(w, '#ov [data-r="1"]', 'Beenden bestätigen');
  await waitFor(w, `document.querySelector('#ov [data-next="_back"]')`, 4000, 'Frage beim Beenden');
  await mustClick(w, '#ov [data-next="_back"]', 'Zurück');
  await waitFor(w, `location.hash === '#/' && document.querySelector('.popen .sopen[data-open="${sid.Prozentrechnen}"]')`, 8000, 'Zurück im Plan – die zuletzt gezeigte Serie ist aufgeklappt');
  // Brüche 2 war das letzte Thema mit gespeichertem Stand: Es geht mit der nächsten Serie weiter – dort stehen zwei Themen zur Wahl
  check(/Weiter: „Prozente 1“ oder „Prozente 2“/.test(await js(w, `document.querySelector('.popen > .so-head .st-next').innerText`)), `„Weiter“ im Plan: ${await js(w, `document.querySelector('.popen > .so-head .st-next').innerText`)}`);
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await waitFor(w, `!document.querySelector('.sopen') && document.querySelector('.popen')`, 3000, 'Esc klappt zuerst die Serie zu');
  await js(w, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await waitFor(w, `!document.querySelector('.popen') && document.querySelector('.pstack')`, 4000, 'Esc klappt dann den Plan zu');
  check(/Jahresplan · 3 Serien/.test(await js(w, `document.querySelector('.pstack .st-badge').textContent`)) && (await js(w, `document.querySelectorAll('.pstack .pstrip i').length`)) === 3 && !(await js(w, `document.querySelector('#libresults .sstack:not(.pstack)')`)), 'Zugeklappte Karte des Jahresplans stimmt nicht');
  await sleep(500); await shot(w, 'p05-karte');

  // ---------- Jahresplanung als Tabelle (PDF) ----------
  const pl = makeWin(1123, 794, 'host', 'Jahresplanung');
  await pl.loadURL(`${base}/print?yearplan=${P.id}`);
  const pres = await pl.webContents.executeJavaScript('window.printReady', true);
  check(pres && pres.ok && pres.slides === 6 && pres.groups === 3, `Jahresplanung: ${JSON.stringify(pres)}`);
  const rows = await js(pl, `[...document.querySelectorAll('.ptable tbody tr')].map(r=>(r.className==='pgroup'?'# ':'')+[...r.cells].map(c=>c.innerText.replace(/\\s+/g,' ').trim()).slice(0,2).join(' | '))`);
  check(same(rows.map((r) => r.replace(/ \| Mathematik.*$/, '')), ['# 1 · BruchrechnenSept.–Okt. · 2 Themen', '1.1 | Brüche 1', '1.2 | Brüche 2', '# 2 · ProzentrechnenNov.–Jän. · 3 Themen', '2.1 | Wiederholung Platzhalter – noch ohne Präsentation', '2.2a | Prozente 1', '2.2b | Prozente 2', '# 3 · Zinsrechnen1 Thema', '3.1 | Zinsen 1']), `Tabelle der Jahresplanung: ${JSON.stringify(rows)}`);
  check(/Jahresplanung/.test(await js(pl, `document.querySelector('.pkick').textContent`)) && /Mathematik 2b/.test(await js(pl, `document.querySelector('.phead h1').textContent`)) && await js(pl, `document.documentElement.scrollWidth <= 1123`), 'Kopf der Jahresplanung fehlt oder die Tabelle ist zu breit');
  const pdf = await pl.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  check(pdf.subarray(0, 4).toString() === '%PDF', 'Die Jahresplanung lässt sich nicht als PDF drucken');
  await sleep(300); await shot(pl, 'p06-jahresplanung');
  pl.destroy();

  // ---------- Menü einer Serie: aus dem Plan nehmen und wieder hinzufügen; Plan löschen ----------
  await mustClick(w, '.pstack [data-action="plOpen"]', 'Plan aufklappen');
  await waitFor(w, `document.querySelectorAll('.popen .po-item').length === 3`, 5000, 'Plan offen');
  await mustClick(w, `.popen .sstack[data-stack="${sid.Zinsrechnen}"] [data-action="moreSeries"]`, 'Menü der Serie');
  await mustClick(w, '#ov [data-action="fromPlan"]', 'Aus dem Jahresplan nehmen');
  await waitFor(w, `document.querySelectorAll('.popen .po-item').length === 2 && document.querySelector('#libresults > .lgrid .sstack[data-stack="${sid.Zinsrechnen}"]')`, 5000, 'Serie steht wieder einzeln in der Übersicht');
  await mustClick(w, `#libresults > .lgrid .sstack[data-stack="${sid.Zinsrechnen}"] [data-action="moreSeries"]`, 'Menü der einzelnen Serie');
  await mustClick(w, '#ov [data-action="toPlan"]', 'Zu Jahresplan hinzufügen');
  await mustClick(w, `#ov [data-action="toPlanGo"][data-plan="${P.id}"]`, 'Plan wählen');
  await waitFor(w, `document.querySelectorAll('.popen .po-item').length === 3`, 5000, 'Serie liegt wieder im Plan');
  check(same(await order(w), ['1 Bruchrechnen', '2 Prozentrechnen', '3 Zinsrechnen']), `Wieder hinzugefügt: ${await order(w)}`);
  await mustClick(w, '.popen > .so-head [data-action="plEdit"]', 'Plan bearbeiten');
  await waitFor(w, `document.querySelector('.popen.editing .so-tools')`, 4000, 'Plan im Bearbeiten-Modus');
  await mustClick(w, `${it(eP)} [data-action="plRemove"]`, 'Prozentrechnen herausnehmen');
  check(same(await order(w), ['1 Bruchrechnen', '2 Zinsrechnen']), `Herausnehmen: ${await order(w)}`);
  await mustClick(w, '.popen [data-action="plDone"]', 'Fertig');
  await waitFor(w, `document.querySelector('.popen:not(.editing)')`, 5000, 'Fertig');
  await mustClick(w, '.popen > .so-head [data-action="plMore"]', 'Menü des Plans');
  await mustClick(w, '#ov [data-action="plDel"]', 'Löschen');
  await mustClick(w, '#ov [data-r="1"]', 'Löschen bestätigen');
  await waitFor(w, `!document.querySelector('.popen, .pstack') && document.querySelectorAll('#libresults .sstack').length === 3`, 6000, 'Plan gelöscht – die drei Serien stehen wieder einzeln da');
  check((await get(w, '/api/host/plans')).length === 0 && (await get(w, '/api/host/series')).length === 3, 'Löschen des Plans hat Serien mitgenommen oder den Plan nicht entfernt');
  // neuer Plan ohne Änderung verwerfen
  await mustClick(w, '.libbtns [data-action="plNew"]', 'Jahresplan');
  await waitFor(w, `document.querySelector('.popen.editing')`, 5000, 'Neuer Plan');
  await mustClick(w, '.popen [data-action="plDone"]', 'Fertig');
  await mustClick(w, '#ov [data-k="drop"]', 'Verwerfen');
  await waitFor(w, `!document.querySelector('.popen, .pstack')`, 5000, 'Verworfener Plan ist weg');
  check((await get(w, '/api/host/plans')).length === 0, 'Der verworfene Plan liegt noch im Ordner');
  // ---------- Jahresplan mit KI planen: Auftrag mit Lehrplanbezug, Antwort prüfen, anlegen ----------
  await mustClick(w, '.libbtns [data-action="aiMenu"]', 'Mit KI erstellen');
  await mustClick(w, '#ov [data-action="aiPlan"]', 'Einen Jahresplan planen');
  await waitFor(w, `document.getElementById('apSubject') && document.getElementById('apGrade')`, 4000, 'Dialog Jahresplan planen');
  // Schulstufe: Auswahl 1. bis 13.
  check(same(await js(w, `[...document.querySelectorAll('#apGrade option')].map(o=>o.value)`), ['', ...Array.from({ length: 13 }, (_, i) => `${i + 1}. Schulstufe`)]), 'Die Schulstufe ist keine Auswahl von 1 bis 13');
  await mustClick(w, '#ov [data-ai="next"]', 'Prompt erstellen (ohne Fach)');
  check(!!(await js(w, `document.getElementById('apSubject')`)), 'Ohne Fach geht es trotzdem weiter');
  await js(w, `(()=>{const set=(id,v)=>{const i=document.getElementById(id); i.value=v; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));}; set('apSubject','Biologie'); set('apGrade','5. Schulstufe'); set('apSchool','Mittelschule'); set('apHours','2');})()`);
  await sleep(200); await shot(w, 'p07-ki-jahresplan');
  await mustClick(w, '#ov [data-ai="next"]', 'Prompt erstellen');
  await waitFor(w, `document.getElementById('apAnswer')`, 3000, 'Schritt 2');
  const yp = await js(w, `document.querySelector('.aiprompt textarea').value`);
  check(/Fach: Biologie/.test(yp) && /Schulstufe: 5\. Schulstufe/.test(yp) && /Schulart: Mittelschule/.test(yp) && /aktuell gültigen Lehrplan/.test(yp) && /hängt den Lehrplan/.test(yp) && /"lehrplan"/.test(yp) && /Wochenstunden: 2/.test(yp), 'Der Auftrag für den Jahresplan stimmt nicht');
  check(/den Lehrplan anhängen/.test(await js(w, `document.getElementById('ov').innerText`)), 'Schritt 2 erinnert nicht ans Anhängen des Lehrplans');
  const ya = '```json\n' + JSON.stringify({ titel: 'Biologie 1. Klasse', beschreibung: 'Vom Lebewesen zum Lebensraum.', hinweis: 'Am angehängten Lehrplan geprüft.', serien: [
    { titel: 'Kennzeichen des Lebens', zeitraum: 'Sept.–Okt.', lehrplan: 'Tiere und Pflanzen: Bau und Funktion', beschreibung: 'Was Lebewesen ausmacht.', themen: [{ titel: 'Was lebt?', notiz: 'Einstieg', inhalte: ['Merkmale'] }, { titel: 'Zellen im Mikroskop' }] },
    { titel: 'Der Wald', zeitraum: 'Nov.–Jän.', lehrplan: 'Ökologie und Umwelt: Ökosystem Wald', themen: ['Stockwerke', 'Nahrungsketten', 'Der Wald im Jahr'] }] }) + '\n```';
  await js(w, `document.getElementById('apAnswer').value = ${JSON.stringify(ya)}`);
  await mustClick(w, '#ov [data-ai="parse"]', 'Antwort prüfen');
  await waitFor(w, `/2 Themenserien mit zusammen 5 Themen/.test(document.getElementById('ov').innerText)`, 4000, 'Prüfung der Antwort');
  const yt = await js(w, `document.getElementById('ov').innerText`);
  check(/Hinweis der KI zum Lehrplan: Am angehängten Lehrplan geprüft/.test(yt) && /Lehrplan: Ökologie und Umwelt/.test(yt) && /Sept\.–Okt\./.test(yt) && /mit dem Lehrplan ab/.test(yt), `Die Vorschau zeigt Lehrplanbezug, Zeitraum oder den Prüfhinweis nicht: ${yt}`);
  await sleep(300); await shot(w, 'p08-ki-vorschau');
  await mustClick(w, '#ov [data-ai="create"]', 'Jahresplan anlegen');
  await waitFor(w, `document.querySelector('.popen:not(.editing)') && document.querySelectorAll('.popen .po-item .sstack').length === 2`, 8000, 'Der KI-Jahresplan ist in der Übersicht aufgeklappt');
  check(same(await order(w), ['1 Kennzeichen des Lebens', '2 Der Wald']) && same(await js(w, `[...document.querySelectorAll('.popen .po-span:not(.none)')].map(e=>e.textContent.trim())`), ['Sept.–Okt.', 'Nov.–Jän.']) && /Biologie 1\. Klasse/.test(await js(w, `document.querySelector('.popen h2').textContent`)), `KI-Jahresplan: ${await order(w)}`);
  const made = await get(w, '/api/host/series');
  check(made.filter((s) => ['Kennzeichen des Lebens', 'Der Wald'].includes(s.title)).every((s) => s.subject === 'Biologie' && s.grade === '5. Schulstufe') && /Lehrplan: Ökologie und Umwelt/.test(made.find((s) => s.title === 'Der Wald').description), 'Die Themenserien tragen Fach, Schulstufe oder Lehrplanbezug nicht');
  await sleep(500); await shot(w, 'p09-ki-plan');
  // Schulstufe als Auswahl auch beim Bearbeiten des Plans und der Serie; ein anderer vorhandener Eintrag bleibt wählbar
  await mustClick(w, '.popen > .so-head [data-action="plEdit"]', 'Plan bearbeiten');
  await waitFor(w, `document.querySelector('.popen.editing select[data-pl="grade"]')`, 4000, 'Schulstufe des Plans als Auswahl');
  check((await js(w, `document.querySelector('select[data-pl="grade"]').value`)) === '5. Schulstufe' && (await js(w, `document.querySelectorAll('select[data-pl="grade"] option').length`)) === 14, 'Auswahl der Schulstufe im Plan stimmt nicht');
  await js(w, `(()=>{const s=document.querySelector('select[data-pl="grade"]'); s.value='6. Schulstufe'; s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor(w, `/Gespeichert/.test(document.getElementById('plstatus').textContent)`, 5000, 'gespeichert');
  check((await get(w, '/api/host/plans'))[0].grade === '6. Schulstufe', 'Die gewählte Schulstufe wurde nicht gespeichert');
  await mustClick(w, '.popen [data-action="plDone"]', 'Fertig');
  await waitFor(w, `document.querySelector('.popen:not(.editing)')`, 5000, 'Fertig');
  const old = await post(w, '/api/host/series', { series: { title: 'Alt', grade: '2. Klasse AHS', layout: 'rows', cards: [] } });
  await js(w, 'location.reload()');
  await waitFor(w, `document.querySelector('.sstack[data-stack="${old.id}"]')`, 8000, 'Serie mit altem Eintrag');
  await mustClick(w, `.sstack[data-stack="${old.id}"] [data-action="moreSeries"]`, 'Menü');
  await mustClick(w, '#ov [data-action="openSeries"]', 'Reihenfolge bearbeiten');
  await waitFor(w, `document.querySelector('.sopen.editing select[data-se="grade"]')`, 5000, 'Schulstufe der Serie als Auswahl');
  check((await js(w, `document.querySelector('select[data-se="grade"]').value`)) === '2. Klasse AHS' && (await js(w, `document.querySelectorAll('select[data-se="grade"] option').length`)) === 15, 'Ein vorhandener anderer Eintrag der Schulstufe geht verloren');
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
