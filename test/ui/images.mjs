// UI-Test der Bildsuche in freien Bildbibliotheken: Hinweis beim ersten Mal, suchen, Bild in die Folie übernehmen
// (mit Urheber und Lizenz als Bildunterschrift), Fehlerfall, Bild der Lektionskarte. Die Bilddienste sind nachgestellt –
// der Test braucht kein Internet und sendet nichts nach außen.
// Aufruf: node main/launch.cjs test/ui/images.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAYAAAChS3wfAAAAUklEQVR42u3PMQEAAAgDoJvc6FrAzxMSkJmpzkRAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQOBvAVTaAWGk0GPcAAAAAElFTkSuQmCC', 'base64');
const calls = [];
const page = (n) => ({ ...(n < 2 ? { continue: { gsroffset: 24 } } : {}), query: { pages: Object.fromEntries(Array.from({ length: 3 }, (_, i) => { const id = n * 10 + i; return [id, { pageid: id, title: `File:Wasserkreislauf ${id}.png`, index: i + 1,
  imageinfo: [{ width: 640, height: 480, mime: 'image/png', thumburl: `https://thumb.wikimedia.org/t/330px-W${id}.png`, url: `https://upload.wikimedia.org/o/W${id}.png`, descriptionurl: `https://commons.wikimedia.org/wiki/File:W${id}.png`,
    extmetadata: { Artist: { value: `<a href="#">Eva Muster ${id}</a>` }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] }]; })) } });
const fetchImpl = async (url) => {
  const u = String(url); calls.push(u);
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (u.startsWith('https://commons.wikimedia.org/w/api.php')) { const off = +new URL(u).searchParams.get('gsroffset'); return /nichts/.test(u) ? json({}) : json(page(off / 24 + 1)); }
  if (u.startsWith('https://api.openverse.org/')) throw new Error('offline');
  if (/^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(u)) return new Response(PNG, { headers: { 'content-type': 'image/png' } });
  return new Response('nein', { status: 404 });
};

async function main() {
  const { srv, base } = await startTestServer(3420, { fetchImpl });
  const host = makeWin(1280, 800, 'host', 'Editor');
  const errs = [];
  host.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errs.push(msg); });
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const L = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: { title: 'Bildsuche', slides: [{ type: 'info', title: 'Der Wasserkreislauf', cards: [{ title: 'Kreislauf', text: 'Wasser wandert.' }] }] } }))}}).then(r=>r.json())`);
  await js(host, `location.hash = '#/edit/${L.id}'; location.reload()`);
  await waitFor(host, `document.querySelectorAll('.eslide').length === 1`, 8000, 'Editor');
  await mustClick(host, '.eslide', 'Folie wählen');
  await waitFor(host, `document.querySelector('[data-action="g:pick"]')`, 5000, 'Grafik-Feld');
  await mustClick(host, '[data-action="g:pick"]', 'Grafik hinzufügen');
  await waitFor(host, `document.querySelector('#ov [data-gtab="own"]')`, 4000, 'Dialog „Grafik wählen“');
  await mustClick(host, '#ov [data-gtab="own"]', 'Eigenes Bild');
  await mustClick(host, '#ov [data-gweb]', 'Im Internet suchen');

  // Hinweis beim ersten Mal – vorher geht nichts nach außen
  await waitFor(host, `document.querySelector('.imgs-layer [data-ok]')`, 4000, 'Hinweis zur Internet-Suche');
  check(/Wikimedia Commons/.test(await js(host, `document.querySelector('.imgs-ask').innerText`)) && calls.length === 0, 'Hinweis nennt die Dienste nicht oder es wurde schon gesucht');
  await sleep(200); await shot(host, 'i01-hinweis');
  await mustClick(host, '.imgs-layer [data-ok]', 'Einverstanden');
  await waitFor(host, `document.querySelector('.imgs-form input')`, 3000, 'Suchfeld');
  const search = (q) => js(host, `(()=>{const f=document.querySelector('.imgs-form'); f.querySelector('input').value=${JSON.stringify(q)}; f.requestSubmit();})()`);
  check((await js(host, `document.querySelector('.imgs-form input').value`)) === '', 'das Suchfeld ist vorausgefüllt');
  // Text im Suchfeld markieren und die Maus neben dem Fenster loslassen: Das Fenster bleibt offen
  await js(host, `(()=>{const inp=document.querySelector('.imgs-form input'), lay=document.querySelector('.imgs-layer'); inp.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); lay.dispatchEvent(new MouseEvent('click',{bubbles:true}));})()`);
  check(await js(host, `!!document.querySelector('.imgs-layer .imgs-form')`), 'Markieren im Suchfeld schließt das Suchfenster');
  await search('Wasserkreislauf');
  await waitFor(host, `document.querySelectorAll('.imgs-item').length === 3 && [...document.querySelectorAll('.imgs-item img')].every(i=>i.complete && i.naturalWidth > 0)`, 6000, 'Treffer mit Vorschaubildern');
  check(/Eva Muster 10/.test(await js(host, `document.querySelector('.imgs-item').innerText`)) && /CC BY-SA 4.0/.test(await js(host, `document.querySelector('.imgs-item').innerText`)), 'Urheber und Lizenz fehlen am Treffer');
  check(!!(await js(host, `document.getElementById('ov').innerHTML`)), 'der Bild-Dialog darunter wurde geschlossen');
  await mustClick(host, '.imgs-layer [data-more]', 'Mehr laden');
  await waitFor(host, `document.querySelectorAll('.imgs-item').length === 6 && !document.querySelector('[data-more]')`, 5000, 'zweite Seite, danach kein „Mehr laden“');
  await sleep(300); await shot(host, 'i02-treffer');
  // andere Quelle ohne Verbindung: Meldung statt leerer Liste
  await mustClick(host, '.imgs-layer [data-src="openverse"]', 'Openverse');
  await waitFor(host, `/Keine Verbindung/.test(document.querySelector('.imgs-res').innerText)`, 5000, 'Meldung ohne Verbindung');
  await mustClick(host, '.imgs-layer [data-src="commons"]', 'Commons');
  await waitFor(host, `document.querySelectorAll('.imgs-item').length === 3`, 5000, 'zurück zu Commons');
  // Esc schließt nur die Suche, nicht den Dialog darunter
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
  check(!(await js(host, `!!document.querySelector('.imgs-layer')`)) && !!(await js(host, `document.querySelector('#ov [data-gweb]')`)), 'Esc schließt nicht nur das Suchfenster');
  await mustClick(host, '#ov [data-gweb]', 'Im Internet suchen (zweites Mal)');
  check(!(await js(host, `!!document.querySelector('.imgs-layer [data-ok]')`)), 'Hinweis erscheint erneut');
  await search('Wasserkreislauf');
  await waitFor(host, `document.querySelectorAll('.imgs-item').length === 3`, 5000, 'Treffer');
  // Bild übernehmen
  await mustClick(host, '.imgs-item[data-id="c11"]', 'Treffer wählen');
  await waitFor(host, `!document.querySelector('.imgs-layer') && !document.getElementById('ov').innerHTML && document.querySelector('[data-f="graphic.caption"]')`, 8000, 'Bild eingefügt');
  check((await js(host, `document.querySelector('[data-f="graphic.caption"]').value`)) === 'Bild: Eva Muster 11, CC BY-SA 4.0, Wikimedia Commons', `Bildunterschrift: ${await js(host, `document.querySelector('[data-f="graphic.caption"]').value`)}`);
  check(calls.includes('https://upload.wikimedia.org/o/W11.png'), 'das gewählte Bild wurde nicht geladen');
  await sleep(1500); // speichern lassen
  const saved = await js(host, `fetch('/api/host/lessons/${L.id}').then(r=>r.json())`);
  const g = saved.slides[0].graphic, m = g && saved.media && saved.media[g.src.slice(6)];
  check(g && /^media:/.test(g.src) && m && m.mime === 'image/webp' && m.data.length > 50 && g.caption === 'Bild: Eva Muster 11, CC BY-SA 4.0, Wikimedia Commons', `Bild nicht in der Lektion eingebettet: ${JSON.stringify(g)}`);
  check(!/wikimedia|upload\./.test(JSON.stringify(saved).replace(/Wikimedia Commons/g, '')), 'die Lektion verweist auf eine Adresse im Internet');
  await sleep(300); await shot(host, 'i03-folie');
  // Die Seite selbst hat nichts von außen geladen (alles lief über den eigenen Dienst)
  check(await js(host, `performance.getEntriesByType('resource').every(e=>e.name.startsWith(location.origin) || e.name.startsWith('data:'))`), 'die Editor-Seite hat selbst etwas aus dem Internet geladen');

  // Abgeschaltet in den Einstellungen: Meldung
  await js(host, `fetch('/api/host/settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({imageSearch:false})})`);
  await mustClick(host, '[data-action="g:pick"]', 'Grafik ändern');
  await waitFor(host, `document.querySelector('#ov [data-gtab="own"]')`, 4000, 'Dialog');
  await mustClick(host, '#ov [data-gtab="own"]', 'Eigenes Bild'); await mustClick(host, '#ov [data-gweb]', 'Im Internet suchen');
  await waitFor(host, `document.querySelector('.imgs-form input')`, 3000, 'Suchfeld');
  await search('Wasserkreislauf');
  await waitFor(host, `/abgeschaltet/.test(document.querySelector('.imgs-res').innerText)`, 4000, 'Meldung: Bildsuche abgeschaltet');
  // Hochformatiges Foto auf der Titelfolie: Es füllt die Fläche neben dem Titel, zieht die Folie aber nicht in die Länge
  {
    const tall = await js(host, `(()=>{const cv=document.createElement('canvas'); cv.width=600; cv.height=1700; const x=cv.getContext('2d'); x.fillStyle='#b45309'; x.fillRect(0,0,600,1700); x.fillStyle='#fde68a'; x.beginPath(); x.arc(300,850,220,0,7); x.fill(); return cv.toDataURL('image/png').split(',')[1];})()`);
    for (const layout of ['split', 'center', 'card']) {
      const T = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lesson:{title:'Hochformat ${layout}',media:{hoch:{mime:'image/png',data:${JSON.stringify(tall)},w:600,h:1700,name:'hoch.png'}},slides:[{type:'title',title:'So klingt Barock',subtitle:'Vier Merkmale der Barockmusik',layout:'${layout}',graphic:{src:'media:hoch',caption:'Bild: Test, CC0'}}]}})}).then(r=>r.json())`);
      srv.rooms.stop();
      await js(host, `location.hash = '#/'; location.reload()`);
      await waitFor(host, `document.querySelector('[data-action="present"][data-id="${T.id}"]')`, 8000, 'Übersicht');
      await mustClick(host, `[data-action="present"][data-id="${T.id}"]`, 'Präsentieren');
      await waitFor(host, `document.querySelector('#ov .ovbox')`, 5000, 'Beitritts-Fenster');
      await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
      await waitFor(host, `document.querySelector('.hero h1') && [...document.images].every(i=>i.complete)`, 8000, `Titelfolie ${layout}`);
      await sleep(700);
      const d = await js(host, `(()=>{const h=document.querySelector('.hero h1'), w=document.querySelector('#content .wrap'), z=parseFloat(getComputedStyle(w).zoom)||1, c=document.getElementById('content'), im=document.querySelector('.hero img'); const r=im.getBoundingClientRect(); const cap=document.querySelector('.hero figcaption').getBoundingClientRect(); return { real: Math.round(parseFloat(getComputedStyle(h).fontSize)*z), scroll: c.scrollHeight - c.clientHeight, imgH: Math.round(r.height), imgW: Math.round(r.width), capBelow: cap.top >= r.bottom - 1 && cap.height > 4 }; })()`);
      await shot(host, `i04-titel-${layout}`);
      check(d.real >= 30 && d.scroll <= 2 && d.imgH <= 560 && d.imgW >= 90 && d.capBelow, `Titelfolie (${layout}) mit Hochformat-Foto: ${JSON.stringify(d)}`);
    }
  }
  // Ausschnitt des Titelfotos im Editor wählen: Bild im Rahmen ziehen → gespeichert und in der Präsentation zu sehen
  {
    srv.rooms.stop();
    const tall2 = await js(host, `(()=>{const cv=document.createElement('canvas'); cv.width=600; cv.height=1700; const x=cv.getContext('2d'); x.fillStyle='#1d4ed8'; x.fillRect(0,0,600,1700); x.fillStyle='#fff'; x.fillRect(0,0,600,300); return cv.toDataURL('image/png').split(',')[1];})()`);
    const C = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lesson:{title:'Ausschnitt',media:{hoch:{mime:'image/png',data:${JSON.stringify(tall2)},w:600,h:1700,name:'hoch.png'}},slides:[{type:'title',title:'Ausschnitt',layout:'split',graphic:{src:'media:hoch',focus:{x:50,y:140}}}]}})}).then(r=>r.json())`);
    check(JSON.stringify(C.slides[0].graphic.focus) === '{"x":50,"y":100}', `Ausschnitt wird nicht begrenzt gespeichert: ${JSON.stringify(C.slides[0].graphic)}`);
    await js(host, `location.hash = '#/edit/${C.id}'; location.reload()`);
    await waitFor(host, `document.querySelectorAll('.eslide').length === 1`, 8000, 'Editor');
    await mustClick(host, '.eslide', 'Titelfolie wählen');
    await waitFor(host, `document.querySelector('.gcrop-box img') && document.querySelector('.gcrop-box img').naturalWidth > 0`, 5000, 'Rahmen „Ausschnitt wählen“');
    check((await js(host, `document.querySelector('.gcrop-box img').style.objectPosition`)) === '50% 100%', 'Rahmen zeigt den gespeicherten Ausschnitt nicht');
    // Bild nach unten ziehen: der obere Teil kommt ins Bild
    await js(host, `(()=>{const im=document.querySelector('.gcrop-box img'), r=im.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2; const ev=(t,yy,el)=>el.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:yy,button:0,buttons:t==='pointerup'?0:1,pointerId:1})); ev('pointerdown',y,im); for(let i=1;i<=6;i++) ev('pointermove',y+i*200,window); ev('pointerup',y+1200,window);})()`);
    await waitFor(host, `document.querySelector('.gcrop-box img').style.objectPosition === '50% 0%'`, 3000, 'Ausschnitt nach dem Ziehen oben');
    await sleep(300); await shot(host, 'i05-ausschnitt');
    await sleep(1500);
    let sv = await js(host, `fetch('/api/host/lessons/${C.id}').then(r=>r.json())`);
    check(JSON.stringify(sv.slides[0].graphic.focus) === '{"x":50,"y":0}', `Ausschnitt nicht gespeichert: ${JSON.stringify(sv.slides[0].graphic)}`);
    await mustClick(host, '[data-action="g:center"]', 'Mittig');
    await sleep(1500);
    sv = await js(host, `fetch('/api/host/lessons/${C.id}').then(r=>r.json())`);
    check(sv.slides[0].graphic.focus === undefined, '„Mittig“ setzt den Ausschnitt nicht zurück');
  }
  // Bild auf der Titelfolie wird auch zum Bild der Karte – aber nur, solange die Karte noch keines hat
  {
    await js(host, `fetch('/api/host/settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({imageSearch:true})})`);
    const K = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lesson:{title:'Kartenbild',slides:[{type:'title',title:'Kartenbild'}]}})}).then(r=>r.json())`);
    await js(host, `location.hash = '#/edit/${K.id}'; location.reload()`);
    await waitFor(host, `document.querySelectorAll('.eslide').length === 1`, 8000, 'Editor');
    await mustClick(host, '.eslide', 'Titelfolie wählen');
    const insert = async (id, yes) => {
      await waitFor(host, `document.querySelector('[data-action="g:pick"]')`, 5000, 'Grafik-Feld');
      await mustClick(host, '[data-action="g:pick"]', 'Grafik');
      await waitFor(host, `document.querySelector('#ov [data-gtab="own"]')`, 4000, 'Dialog');
      await mustClick(host, '#ov [data-gtab="own"]', 'Eigenes Bild'); await mustClick(host, '#ov [data-gweb]', 'Im Internet suchen');
      await waitFor(host, `document.querySelector('.imgs-form input')`, 3000, 'Suchfeld');
      await search('Wasserkreislauf');
      await waitFor(host, `document.querySelectorAll('.imgs-item').length === 3`, 5000, 'Treffer');
      await mustClick(host, `.imgs-item[data-id="${id}"]`, 'Treffer wählen');
      await waitFor(host, `!document.querySelector('.imgs-layer') && document.querySelector('.gcrop-box img')`, 8000, 'Bild auf der Titelfolie');
      await waitFor(host, `document.querySelector('#ov [data-r="1"]') && /Karte/.test(document.getElementById('ov').innerText)`, 4000, 'Rückfrage: Bild auch für die Karte?');
      const text = await js(host, `document.getElementById('ov').innerText`);
      await mustClick(host, `#ov [data-r="${yes ? 1 : 0}"]`, yes ? 'Ja, übernehmen' : 'Nein');
      await sleep(1800);
      return text;
    };
    // Nein: die Karte bleibt ohne Bild
    let asked = await insert('c11', false);
    check(!/ersetzt/.test(asked), 'Rückfrage spricht vom Ersetzen, obwohl die Karte kein Bild hat');
    const meta = async () => (await js(host, `fetch('/api/host/lessons').then(r=>r.json())`)).find((x) => x.id === K.id).card;
    const m0 = await meta();
    check(!m0 || !m0.imgv, `Karte hat trotz „Nein“ ein Bild: ${JSON.stringify(m0)}`);
    await insert('c10', true);
    const m1 = await meta();
    check(m1 && m1.imgv && !m1.graphic, `Karte hat das Bild der Titelfolie nicht übernommen: ${JSON.stringify(m1)}`);
    check((await js(host, `fetch('/api/host/lessons/${K.id}/cardimage').then(r=>r.status + ' ' + r.headers.get('content-type'))`)) === '200 image/webp', 'Kartenbild wird nicht ausgeliefert');
    // Die Karte hat schon ein Bild: Es wird trotzdem gefragt – „Nein“ lässt sie unverändert
    asked = await insert('c12', false);
    check(/ersetzt/.test(asked), 'Rückfrage erwähnt nicht, dass das Bild der Karte ersetzt wird');
    const m2 = await meta();
    check(m2 && m2.imgv === m1.imgv, `Karte wurde trotz „Nein“ überschrieben: ${JSON.stringify([m1, m2])}`);
  }
  check(!errs.filter((e) => !/403/.test(e)).length, `Fehler in der Konsole: ${errs.slice(0, 3).join(' | ')}`);
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
