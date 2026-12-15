// UI-Test der Fernbedienung: am Computer koppeln (QR-Schlüssel bzw. Code), am Smartphone blättern, Notizen lesen,
// Auswertung umschalten, trennen. Ein zweites Gerät mit demselben Schlüssel bleibt draußen.
// Danach die erweiterte Steuerung: Video, Timer, Diagramm, Lücken, Website, Fenster am Computer, Stand – und der Tafelmodus.
// Aufruf: node main/launch.cjs test/ui/remote.mjs [Ausgabeordner]
import { app, session } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish, fullState } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const NET = process.env.REMOTE_NET === '1'; // mit echtem YouTube-Player prüfen (braucht Internet)
const LESSON = { title: 'Fernbedienung', sections: [{ name: 'Teil', color: 'teal' }], slides: [
  { type: 'title', title: 'Willkommen', notes: 'Zuerst die Hausübung einsammeln.' },
  { type: 'mc', title: 'Frage', question: 'Was ist 2 + 2?', options: [{ text: 'vier', correct: true }, { text: 'fünf', correct: false }] },
  { type: 'open', title: 'Deine Idee', question: 'Was fällt dir ein?', approval: true },
] };

const LESSON2 = { title: 'Steuerung', sections: [{ name: 'Teil', color: 'indigo' }], slides: [
  { type: 'video', title: 'Film als Datei', url: 'https://example.org/film.mp4' },
  { type: 'video', title: 'Film von YouTube', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
  { type: 'task', title: 'Im Heft', tasks: [{ text: 'Schreibe drei Sätze.' }], minutes: 2 },
  { type: 'poll', title: 'Umfrage', question: 'Welche Farbe magst du?', options: ['Rot', 'Blau', 'Grün'] },
  { type: 'gap', title: 'Lücken', text: 'Die [[Sonne]] scheint am [[Tag]].' },
  { type: 'web', title: 'Seite', url: 'https://example.org/seite', embed: true, minutes: 3 },
  { type: 'scale', title: 'Skala', statements: ['Ich lese gern.', 'Ich rechne gern.'], steps: 4, minLabel: 'nein', maxLabel: 'ja' },
  { type: 'wordcloud', title: 'Wolke', question: 'Ein Wort zum Sommer?', maxWords: 2 },
] };
const NAMES = ['Amalia', 'Benedikt', 'Cosima', 'Dietmar'];

async function main() {
  const { srv, base } = await startTestServer(3410);
  // der Test läuft ohne Internet: Anfragen nach außen landen bei einer lokalen Datei
  session.fromPartition('host').webRequest.onBeforeRequest({ urls: NET ? ['https://example.org/*'] : ['https://*.youtube-nocookie.com/*', 'https://*.youtube.com/*', 'https://*.ytimg.com/*', 'https://example.org/*'] }, (d, cb) => cb({ redirectURL: `${base}/license.txt` }));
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

  // ---------- Erweiterte Steuerung (mit Geräten) ----------
  const leave = async () => { await mustClick(host, '[data-action="exit"]', 'Beenden'); await waitFor(host, `document.querySelector('#ov [data-r="1"]')`, 3000, 'Rückfrage Beenden'); await mustClick(host, '#ov [data-r="1"]', 'Beenden bestätigen'); await waitFor(host, `document.querySelector('.lcard')`, 6000, 'zurück in der Bibliothek'); };
  const pairAgain = async (first) => {
    await mustClick(host, '[data-action="remote"]', 'Fernbedienung');
    await waitFor(host, `document.querySelector('#ov .rccode')`, 5000, 'Kopplungs-Dialog');
    const code = await js(host, `document.querySelector('#ov .rccode').textContent.replace(/\\s/g,'')`);
    await phone.loadURL(`${base}/remote`);
    await waitFor(phone, `document.querySelector('.rc-code')`, 6000, 'Code-Eingabe');
    await type(phone, code);
    await waitFor(phone, `document.querySelector('.rc-nav') && ${JSON.stringify(first)} === document.querySelector('.rc-card h1').innerText`, 6000, `gekoppelt, Folie „${first}“`);
  };
  const pText = () => js(phone, 'document.body.innerText');
  const cmd = (c, arg) => mustClick(phone, `[data-cmd="${c}"]${arg === undefined ? '' : `[data-arg="${arg}"]`}`, `Smartphone: ${c}${arg === undefined ? '' : ' ' + arg}`);
  const pNext = async (title) => { await mustClick(phone, '[data-action="next"]', 'Weiter'); await waitFor(phone, `document.querySelector('.rc-card h1').innerText === ${JSON.stringify(title)}`, 4000, `Smartphone auf „${title}“`); await sleep(350); };
  await leave();
  const L2 = await js(host, `fetch('/api/host/lessons',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: LESSON2 }))}}).then(r=>r.json())`);
  check(L2.slides && L2.slides.length === 8, `Lektion 2: ${L2.slides ? L2.slides.length : 0} statt 8 Folien`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L2.id}"]')`, 8000, 'Lektion 2');
  await mustClick(host, `[data-action="present"][data-id="${L2.id}"]`, 'Präsentieren');
  await waitFor(host, `document.querySelector('#joinov')`, 4000, 'Beitritts-Fenster');
  // Link über Teams oder Classroom verteilen: Es wird nur die Teilen-Seite des Dienstes mit dem Link geöffnet (hier abgefangen)
  const shared = await js(host, `(()=>{ const o = window.open, got = []; window.open = (u) => { got.push(u); return null; };
    document.querySelectorAll('[data-action="share"]').forEach((b) => b.click()); window.open = o;
    return { got, url: document.querySelector('.urlbox .url').innerText.replace(/\\s/g, '') }; })()`);
  check(shared.got.length === 2, `Teilen-Knöpfe: ${shared.got.length} statt 2 Aufrufe`);
  check((shared.got[0] || '').startsWith('https://teams.microsoft.com/share?href=' + encodeURIComponent(shared.url)), `Teams-Link falsch: ${shared.got[0]}`);
  check((shared.got[1] || '').startsWith('https://classroom.google.com/share?url=' + encodeURIComponent(shared.url)), `Classroom-Link falsch: ${shared.got[1]}`);
  await shot(host, 'r04b-teilen');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await sleep(300);
  // Spione im Präsentationsfenster: was wird am Video ausgelöst, was geht an den YouTube-Player?
  await js(host, `(()=>{ window.__v = []; const P = HTMLMediaElement.prototype, play = P.play, pause = P.pause;
    P.play = function(){ window.__v.push('play'); return play.call(this); }; P.pause = function(){ window.__v.push('pause'); return pause.call(this); };
    const ct = Object.getOwnPropertyDescriptor(P, 'currentTime'); Object.defineProperty(P, 'currentTime', { get(){ return ct.get.call(this); }, set(x){ window.__v.push('seek:' + x); ct.set.call(this, x); } });
    window.__pm = []; if (${!NET}) Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get(){ return { postMessage: (m, o) => window.__pm.push([m, o]) }; } }); })()`);
  await pairAgain('Film als Datei');

  // Video als Datei
  check(await js(phone, `!!document.querySelector('[data-ctl="video"] [data-cmd="videoPlay"]') && !document.querySelector('[data-cmd="videoPause"]')`), 'Video: „Abspielen“ fehlt am Smartphone');
  await sleep(200); await shot(phone, 'r05-video-start');
  await cmd('videoPlay');
  await waitFor(host, `document.querySelector('video.vframe')`, 4000, 'Video startet am Beamer');
  await waitFor(phone, `document.querySelector('[data-cmd="videoPause"]') && document.querySelector('[data-cmd="videoStop"]')`, 4000, 'Smartphone zeigt die Video-Steuerung');
  await js(host, `document.querySelector('video.vframe').dataset.mark = 'x'`);
  await cmd('videoMute');
  await waitFor(host, `document.querySelector('video.vframe').muted === true`, 3000, 'Ton aus am Beamer');
  await waitFor(phone, `/Ton ist aus/.test(document.body.innerText)`, 3000, 'Smartphone zeigt „Ton ist aus“');
  await sleep(200); await shot(phone, 'r06-video-laeuft');
  await cmd('videoSeek', 10); await cmd('videoSeek', -10); await cmd('videoPause');
  await waitFor(host, `window.__v.some(x=>/^seek:10/.test(x)) && window.__v.includes('seek:0') && window.__v.some(x=>x==='play'||x==='pause')`, 3000, 'Springen und Pause kommen beim Video an');
  check(await js(host, `document.querySelector('video.vframe').dataset.mark === 'x'`), 'Das Video wurde beim Steuern neu geladen');
  await cmd('videoStop');
  await waitFor(host, `!document.querySelector('.vframe') && document.querySelector('.vposter')`, 3000, 'Video geschlossen');
  await waitFor(phone, `document.querySelector('[data-cmd="videoPlay"]')`, 3000, 'Smartphone zeigt wieder „Abspielen“');

  // Video von YouTube: Befehle gehen als Nachrichten an den eingebetteten Player
  await pNext('Film von YouTube');
  check(/von YouTube/.test(await js(phone, `document.querySelector('[data-ctl="video"]').innerText`)), 'Hinweis „lädt von YouTube“ fehlt');
  await cmd('videoPlay');
  await waitFor(host, `document.querySelector('iframe.vframe')`, 4000, 'YouTube-Rahmen am Beamer');
  check(/youtube-nocookie\.com\/embed\/jNQXAC9IVRw\?.*enablejsapi=1/.test(await js(host, `document.querySelector('iframe.vframe').getAttribute('src')`)), 'YouTube-Einbettung ohne Fernsteuerung');
  await waitFor(phone, `document.querySelector('[data-cmd="videoPause"]')`, 4000, 'Steuerung für YouTube');
  if (NET) { // echter Player: Er meldet selbst, ob er läuft und ob der Ton aus ist
    await waitFor(phone, `/Pause/.test(document.querySelector('[data-cmd="videoPause"]').innerText) && document.querySelector('[data-cmd="videoPause"].on')`, 15000, 'YouTube läuft');
    await sleep(3000);
    await cmd('videoPause');
    await waitFor(phone, `/Abspielen/.test(document.querySelector('[data-cmd="videoPause"]').innerText)`, 6000, 'YouTube pausiert');
    await sleep(1500); await shot(host, 'r06b-youtube-pause');
    await cmd('videoMute');
    await waitFor(phone, `/Ton ist aus/.test(document.body.innerText)`, 6000, 'YouTube ohne Ton');
    await cmd('videoPause');
    await waitFor(phone, `/Pause/.test(document.querySelector('[data-cmd="videoPause"]').innerText)`, 6000, 'YouTube läuft weiter');
    await cmd('videoSeek', 10); await sleep(1500);
  } else {
    await waitFor(host, `window.__pm.some(m=>/"event":"listening"/.test(m[0]))`, 4000, 'Anmeldung beim Player');
    await cmd('videoPause'); await cmd('videoMute'); await cmd('videoSeek', 10);
    await waitFor(host, `['pauseVideo','mute','seekTo'].every(f=>window.__pm.some(m=>m[0].includes('"func":"'+f+'"')))`, 3000, 'Pause, Ton aus und Springen gehen an den Player');
    check(await js(host, `window.__pm.every(m=>m[1]==='https://www.youtube-nocookie.com')`), 'Nachrichten an den Player haben kein festes Ziel');
  }
  await cmd('videoStop');
  await waitFor(host, `!document.querySelector('.vframe')`, 3000, 'YouTube geschlossen');

  // Timer beim Arbeitsauftrag
  await pNext('Im Heft');
  await mustClick(phone, '[data-action="timer"][data-t="start"]', 'Timer starten');
  await waitFor(host, `document.querySelector('.timerbar [data-t="stop"]')`, 3000, 'Timer läuft am Beamer');
  await waitFor(phone, `document.querySelector('[data-end]') && /^[12]:\\d\\d$/.test(document.querySelector('[data-end]').innerText)`, 3000, 'Restzeit am Smartphone');
  await mustClick(phone, '[data-action="timer"][data-t="add"]', '+1 Minute');
  await waitFor(phone, `/^(2:5\\d|3:00)$/.test(document.querySelector('[data-end]').innerText)`, 3000, 'eine Minute mehr');
  await sleep(200); await shot(phone, 'r07-timer');
  await mustClick(phone, '[data-action="timer"][data-t="stop"]', 'Timer beenden');
  await waitFor(host, `document.querySelector('.timerbar [data-t="start"]')`, 3000, 'Timer am Beamer beendet');
  await waitFor(phone, `!document.querySelector('[data-end]')`, 3000, 'Timer am Smartphone beendet');

  // Umfrage: Diagrammart
  await pNext('Umfrage');
  await waitFor(phone, `document.querySelector('[data-ctl="poll"] [data-arg="bar"].on')`, 3000, 'Smartphone kennt die Diagrammart');
  await cmd('chart', 'pie');
  await waitFor(host, `/Kreis/.test((document.querySelector('.toolbar .segctl .on')||{}).innerText||'')`, 3000, 'Kreisdiagramm am Beamer');
  await waitFor(phone, `document.querySelector('[data-ctl="poll"] [data-arg="pie"].on')`, 3000, 'Smartphone zeigt „Kreis“ als aktiv');
  check(await js(phone, `document.querySelector('[data-cmd="pct"]').disabled && !document.querySelector('[data-cmd="cut"]')`), 'Prozent ohne Stimmen nicht gesperrt bzw. „y-Achse kürzen“ beim Kreis');
  await cmd('chart', 'hbar');
  await waitFor(host, `/Balken/.test(document.querySelector('.toolbar .segctl .on').innerText)`, 3000, 'Balken am Beamer');
  await sleep(200); await shot(phone, 'r08-umfrage');

  // Lückentext
  await pNext('Lücken');
  await cmd('gapNext');
  await waitFor(host, `document.querySelectorAll('.filltext .gap.open').length === 1`, 3000, 'erste Lücke aufgedeckt');
  await waitFor(phone, `/1 von 2 aufgedeckt/.test(document.body.innerText)`, 3000, 'Smartphone zählt die Lücken');
  await cmd('gapAll');
  await waitFor(host, `document.querySelectorAll('.filltext .gap.open').length === 2`, 3000, 'alle Lücken aufgedeckt');
  await waitFor(phone, `/Wieder verdecken/.test(document.body.innerText)`, 3000, '„Wieder verdecken“');
  await cmd('gapAll');
  await waitFor(host, `document.querySelectorAll('.filltext .gap.open').length === 0`, 3000, 'Lücken wieder verdeckt');

  // Website
  await pNext('Seite');
  check(await js(phone, `!!document.querySelector('[data-ctl="timer"]')`), 'Timer fehlt bei der Website');
  await cmd('webShow');
  await waitFor(host, `document.querySelector('iframe.wframe')`, 4000, 'Website am Beamer');
  await waitFor(phone, `document.querySelector('[data-cmd="webHide"]')`, 3000, '„Website schließen“');
  await cmd('webHide');
  await waitFor(host, `!document.querySelector('iframe.wframe')`, 3000, 'Website geschlossen');

  // „Mehr“: Fenster am Computer, Stand, Zurücksetzen
  await mustClick(phone, '[data-action="more"]', 'Mehr');
  await waitFor(phone, `document.querySelector('[data-ctl="more"]')`, 2000, '„Mehr“ aufgeklappt');
  await cmd('join');
  await waitFor(host, `document.querySelector('#joinov')`, 4000, 'Beitreten-Fenster am Beamer');
  await waitFor(phone, `document.querySelector('[data-cmd="join"].on')`, 3000, 'Smartphone: Beitreten ist offen');
  await sleep(200); await shot(phone, 'r09-mehr');
  await cmd('join');
  await waitFor(host, `!document.querySelector('#joinov')`, 3000, 'Beitreten-Fenster geschlossen');
  await waitFor(phone, `!document.querySelector('[data-cmd="join"].on')`, 3000, 'Smartphone: Beitreten ist zu');
  await cmd('full');
  await waitFor(phone, `document.querySelector('[data-cmd="full"].on')`, 3000, 'Vollbild ein');
  check(fullState.on === true, 'Vollbild wurde am Computer nicht eingeschaltet');
  await cmd('full');
  await waitFor(phone, `!document.querySelector('[data-cmd="full"].on')`, 3000, 'Vollbild aus');
  await js(phone, `(()=>{const f=document.querySelector('form[data-action="save"]'); f.querySelector('input').value='Klasse 2b'; f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
  await waitFor(host, `/Klasse 2b/.test(document.querySelector('[data-action="states"]').innerText)`, 4000, 'Stand am Computer gespeichert');
  await waitFor(phone, `/Gespeichert als „Klasse 2b“/.test(document.body.innerText)`, 3000, 'Rückmeldung am Smartphone');
  check(await js(phone, `!!document.querySelector('[data-action="reset"]')`) === false, 'Zurücksetzen wird bei einer Folie ohne Antworten angeboten');
  await mustClick(phone, '[data-action="prev"]', 'Zurück'); await waitFor(phone, `document.querySelector('.rc-card h1').innerText === 'Lücken'`, 3000, 'zurück zu den Lücken');
  await mustClick(phone, '[data-action="reset"]', 'Folie zurücksetzen');
  await waitFor(phone, `document.querySelector('.rc-warn [data-action="resetYes"]')`, 2000, 'Rückfrage vor dem Löschen');
  await sleep(200); await shot(phone, 'r10-zuruecksetzen');
  check(await js(phone, `document.querySelector('.rc-main').scrollWidth <= document.querySelector('.rc-main').clientWidth`), '„Mehr“ ist breiter als das Display');
  await mustClick(phone, '[data-action="resetNo"]', 'Abbrechen');
  await mustClick(phone, '[data-action="reset"]', 'Folie zurücksetzen'); await mustClick(phone, '[data-action="resetYes"]', 'Ja, löschen');
  await waitFor(phone, `!document.querySelector('.rc-warn') && document.querySelector('[data-action="reset"]')`, 3000, 'Rückfrage weg');
  check(await js(phone, `document.documentElement.scrollWidth <= innerWidth && document.querySelector('.rc-main').scrollWidth <= document.querySelector('.rc-main').clientWidth`), 'Erweiterte Fernbedienung ist breiter als das Display');

  // ---------- Zwischenfrage ----------
  const kid = makeWin(400, 780, 'k1', 'Schülergerät');
  await kid.loadURL(base);
  await waitFor(kid, `/Lücken/.test(document.querySelector('#content') ? document.querySelector('#content').innerText : '')`, 8000, 'Schülergerät auf der Lücken-Folie');
  await js(kid, `(()=>{ const i = document.querySelector('#ov input'); if (!i) return; i.value = 'Luna'; const f = i.closest('form'); if (f) f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); else document.querySelector('#ov button').click(); })(); 0`);
  await waitFor(kid, `!document.querySelector('#ov input')`, 4000, 'Spitzname gewählt');
  const quick = (q, kind) => mustClick(phone, `[data-action="quick"][data-q="${q}"]${kind ? `[data-kind="${kind}"]` : ''}`, `Zwischenfrage: ${q} ${kind || ''}`);
  await quick('start', 'yesmaybe');
  await waitFor(kid, `document.querySelectorAll('.vopt').length === 3 && /Zwischenfrage/.test(document.querySelector('#content').innerText)`, 4000, 'Antwortknöpfe am Schülergerät');
  check(await js(kid, `document.getElementById('nav').hidden`), 'Schülergerät: Blättern ist während der Zwischenfrage möglich');
  await waitFor(host, `!document.getElementById('quicklayer').hidden && document.querySelectorAll('#quicklayer .qk-opt').length === 3`, 4000, 'Zwischenfrage am Beamer');
  check(await js(host, `!document.querySelector('#quicklayer .qk-bar')`), 'Beamer zeigt das Ergebnis, bevor es freigegeben ist');
  await sleep(500); await shot(kid, 'r14-zwischenfrage-kind'); await shot(host, 'r15-zwischenfrage-beamer-verdeckt');
  await mustClick(kid, '.vopt', 'Kind tippt „Ja“');
  await waitFor(phone, `document.querySelector('.rc-quick .rc-prog b') && document.querySelector('.rc-quick .rc-prog b').innerText === '1'`, 4000, 'Smartphone zählt die Antwort');
  await waitFor(host, `/1\\s*von 1 haben geantwortet/.test(document.getElementById('quicklayer').innerText.replace(/\\n/g, ' '))`, 4000, 'Beamer zählt mit');
  check(await js(host, `!document.querySelector('#quicklayer .qk-bar')`), 'Beamer zeigt das Ergebnis nach einer Antwort, obwohl es verdeckt ist');
  check(await js(phone, `document.querySelector('.rc-main').scrollWidth <= document.querySelector('.rc-main').clientWidth`), 'Zwischenfrage ist am Smartphone breiter als das Display');
  await sleep(300); await shot(phone, 'r16-zwischenfrage-smartphone');
  await quick('show');
  await waitFor(host, `document.querySelectorAll('#quicklayer .qk-bar').length === 3`, 4000, 'Ergebnis am Beamer');
  await waitFor(phone, `document.querySelector('[data-action="quick"][data-q="hide"]')`, 3000, 'Smartphone: Ergebnis ist sichtbar');
  await sleep(700); await shot(host, 'r17-zwischenfrage-beamer-ergebnis');
  await quick('stop');
  await waitFor(host, `document.getElementById('quicklayer').hidden`, 4000, 'Zwischenfrage am Beamer beendet');
  await waitFor(kid, `/Lücken/.test(document.querySelector('#content').innerText) && !/Zwischenfrage/.test(document.querySelector('#content').innerText)`, 4000, 'Schülergerät wieder auf der Folie');
  await waitFor(phone, `document.querySelector('[data-action="quick"][data-q="start"]')`, 4000, 'Smartphone bietet wieder eine Zwischenfrage an');
  await quick('start', 'scale5');
  await waitFor(kid, `document.querySelectorAll('.vopt').length === 5 && !document.querySelector('.vopt.sel')`, 4000, 'Skala am Schülergerät, ohne alte Auswahl');
  await js(kid, `document.querySelectorAll('.vopt')[3].click()`);
  await waitFor(phone, `/Durchschnitt\\s*4/.test((document.querySelector('.rc-quick') || document.body).innerText.replace(/\\n/g, ' '))`, 4000, 'Durchschnitt am Smartphone');
  await quick('show');
  await waitFor(host, `document.querySelector('#quicklayer .qk-mean') && /4/.test(document.querySelector('#quicklayer .qk-mean').innerText)`, 4000, 'Durchschnitt am Beamer');
  await sleep(600); await shot(host, 'r18-zwischenfrage-skala');
  await mustClick(host, '#quicklayer [data-action="quickStop"]', 'Beenden am Computer');
  await waitFor(phone, `document.querySelector('[data-action="quick"][data-q="start"]')`, 4000, 'Smartphone: Zwischenfrage beendet');
  check(await js(host, `/Lücken/.test(document.querySelector('#content').innerText)`), 'Beamer ist nach der Zwischenfrage nicht mehr auf der Folie');
  kid.destroy();

  // ---------- Tafelmodus ----------
  await leave();
  await mustClick(host, `[data-action="presentBoard"][data-id="${L2.id}"]`, 'Tafel');
  await waitFor(host, `document.getElementById('bsText')`, 5000, 'Dialog „An der Tafel präsentieren“');
  await js(host, `document.getElementById('bsName').value='2b'; document.getElementById('bsText').value=${JSON.stringify(NAMES.join('\n'))}`);
  await mustClick(host, '#ov [data-b="apply"]', 'Liste übernehmen');
  await waitFor(host, `document.querySelectorAll('.bs-name').length === 4`, 4000, 'Namensliste');
  await mustClick(host, '#ov [data-b="start"]', 'Starten');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('.boardbadge')`, 8000, 'Präsentation im Tafelmodus');
  await pairAgain('Film als Datei');
  await js(phone, `(()=>{const s=document.querySelector('.rc-sel'); s.value=${JSON.stringify(L2.slides[3].id)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor(phone, `document.querySelectorAll('[data-ctl="board"] .rc-crow').length === 3 && document.querySelector('[data-cmd="wheel"]')`, 4000, 'Handzeichen und Glücksrad am Smartphone');
  await mustClick(phone, '.rc-crow:nth-child(1) .plus', '+ Rot'); await mustClick(phone, '.rc-crow:nth-child(1) .plus', '+ Rot'); await mustClick(phone, '.rc-crow:nth-child(3) .plus', '+ Grün');
  await waitFor(host, `[...document.querySelectorAll('.bcount .bc-n')].map(b=>b.innerText).join() === '2,0,1'`, 4000, 'gezählte Handzeichen am Beamer');
  await mustClick(phone, '.rc-crow:nth-child(1) [data-d="-1"]', '− Rot');
  await waitFor(host, `[...document.querySelectorAll('.bcount .bc-n')].map(b=>b.innerText).join() === '1,0,1'`, 4000, 'eine Stimme weniger');
  await waitFor(phone, `[...document.querySelectorAll('.rc-step b')].map(b=>b.innerText).join() === '1,0,1'`, 3000, 'Smartphone zeigt den Stand');
  await sleep(200); await shot(phone, 'r11-tafel-zaehlen'); await shot(host, 'r12-tafel-beamer');
  await cmd('wheel');
  await waitFor(host, `document.querySelector('#ov .wheelbox')`, 4000, 'Glücksrad am Beamer');
  await sleep(600);
  check(!(await pText()).match(new RegExp(NAMES.join('|'))), 'Am Smartphone steht ein Name aus der Klassenliste');
  await js(host, `document.querySelector('#ov [data-w="close"]').click()`); await sleep(300);
  // Skala: eine Aussage nach der anderen
  await js(phone, `(()=>{const s=document.querySelector('.rc-sel'); s.value=${JSON.stringify(L2.slides[6].id)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor(phone, `/Aussage 1 von 2/i.test(document.body.innerText) && document.querySelectorAll('.rc-crow').length === 4`, 4000, 'Skala am Smartphone');
  await mustClick(phone, '.rc-crow:nth-child(4) .plus', '+ Stufe 4');
  await waitFor(host, `[...document.querySelectorAll('.bsteps .bc-n')].map(b=>b.innerText).join() === '0,0,0,1'`, 4000, 'Skala gezählt');
  await cmd('scaleStep', 'next');
  await waitFor(host, `/Aussage 2 von 2/.test(document.querySelector('.bstep').innerText)`, 3000, 'nächste Aussage am Beamer');
  await waitFor(phone, `/Aussage 2 von 2/i.test(document.body.innerText) && /Ich rechne gern/.test(document.body.innerText)`, 3000, 'nächste Aussage am Smartphone');
  await cmd('scaleStep', 'result');
  await waitFor(host, `document.querySelector('[data-action="bscale"][data-v="count"]')`, 3000, 'Auswertung der Skala am Beamer');
  await waitFor(phone, `document.querySelector('[data-arg="count"]')`, 3000, '„Weiter zählen“ am Smartphone');
  // Wortwolke: Begriff eintippen
  await pNext('Wolke');
  await js(phone, `(()=>{const f=document.querySelector('form[data-action="add"]'); f.querySelector('input').value='Sonne'; f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
  await waitFor(host, `/Sonne/.test(document.querySelector('#content').textContent)`, 4000, 'Begriff vom Smartphone in der Wortwolke');
  check(await js(phone, `document.querySelector('[data-keep="add"]').value === ''`), 'Eingabefeld wurde nicht geleert');
  await sleep(300); await shot(phone, 'r13-tafel-wolke');
  // Zwischenfrage an der Tafel: Handzeichen am Smartphone zählen
  await mustClick(phone, '[data-action="quick"][data-q="start"][data-kind="yesno"]', 'Zwischenfrage an der Tafel');
  await waitFor(phone, `document.querySelectorAll('.rc-quick [data-action="qcount"]').length === 4`, 4000, 'Zähler der Zwischenfrage');
  for (let k = 0; k < 2; k++) { await mustClick(phone, '.rc-quick [data-action="qcount"][data-i="0"][data-d="1"]', 'Ja +1'); await sleep(150); }
  await waitFor(host, `/2\\s*Stimmen gezählt/.test(document.getElementById('quicklayer').innerText.replace(/\\n/g, ' '))`, 4000, 'Beamer: zwei Stimmen gezählt');
  await sleep(300); await shot(phone, 'r19-zwischenfrage-tafel');
  await mustClick(phone, '[data-action="quick"][data-q="stop"]', 'Zwischenfrage beenden');
  await waitFor(host, `document.getElementById('quicklayer').hidden`, 4000, 'Zwischenfrage an der Tafel beendet');

  check(!(await pText()).match(new RegExp(NAMES.join('|'))), 'Am Smartphone steht ein Name aus der Klassenliste');
  check(!errs.length, `Fehler in der Konsole des Smartphones: ${errs.slice(0, 3).join(' | ')}`);
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
