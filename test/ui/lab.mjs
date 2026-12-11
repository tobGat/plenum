// UI-Test des Diagramm-Labors: y-Achse als genaue Zahl und per Regler, Ende der y-Achse, Zeitraum von beiden Seiten,
// einzelne Werte weglassen, Säulen/Linie, Farbe, Form, fertige Einstellungen – und die Folie läuft dabei nicht über.
// Danach: Geräte stellen selbst ein und geben ab – Galerie, groß zeigen, vergleichen, ausblenden, „Im Labor öffnen“.
// Aufruf: node main/launch.cjs test/ui/lab.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Labor-Test', subject: 'Mathematik', grade: '7. Schulstufe', sections: [{ name: 'Diagramme', color: 'indigo', icon: 'bars' }], slides: [
  { type: 'lab', section: 'Diagramme', title: 'Manipulations-Labor', task: 'Stellt ein möglichst alarmierendes und ein beruhigendes Diagramm ein.',
    chart: { type: 'bar', title: 'Besucherzahlen', labels: ['2019', '2020', '2021', '2022', '2023', '2024'], series: [{ name: 'Besuche', values: [402, 395, 410, 432, 425, 447] }], source: 'Beispieldaten (fiktiv)' } },
  { type: 'lab', section: 'Diagramme', title: 'Nur vorne', task: 'Schaut gemeinsam nach vorne.', devices: false,
    chart: { type: 'bar', title: 'Besucherzahlen', labels: ['2021', '2022', '2023'], series: [{ name: 'Besuche', values: [410, 432, 425] }] } },
  { type: 'lab', section: 'Diagramme', title: 'Zwei Fassungen', task: 'Stelle einmal dramatisch, einmal beruhigend ein.', count: 2,
    chart: { type: 'bar', title: 'Besucherzahlen', labels: ['2021', '2022', '2023', '2024'], series: [{ name: 'Besuche', values: [410, 432, 425, 447] }] } },
] };
const setVal = (id, v) => `(()=>{const r=document.getElementById('${id}'); r.value='${v}'; r.dispatchEvent(new Event('change',{bubbles:true}));})()`;
const state = `(()=>{const q=(s)=>[...document.querySelectorAll(s)].map(e=>e.textContent.trim()); return { x: q('.labchart .cl tspan, .labchart .cl:not(:has(tspan))'), bars: document.querySelectorAll('.labchart path.br').length, line: !!document.querySelector('.labchart .cline'),
  ax0: (document.querySelector('.labchart .ax')||{}).textContent, axes: q('.labchart .ax'), tricks: q('.labtricks span'), fair: !!document.querySelector('.labtricks .fair'), kpi: q('.kpi b'), ymin: document.getElementById('lab_yminN').value, ymax: document.getElementById('lab_ymax').value,
  fill: [...document.querySelectorAll('.labchart path.br')].map(p=>p.getAttribute('fill'))[0] || (document.querySelector('.labchart .cline')||{getAttribute(){}}).getAttribute('stroke'), over: (()=>{const m=document.getElementById('content'); return m.scrollHeight-m.clientHeight;})() };})()`;

async function main() {
  const { srv, base } = await startTestServer(3370);
  const host = makeWin(1280, 720, 'host', 'Beamer');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const r = await js(host, `fetch('/api/host/import/parse',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ text: JSON.stringify(LESSON) }))}}).then(r=>r.json())`);
  check(r.lesson && r.lesson.slides.length === 3, `Import: ${JSON.stringify(r.errors)}`);
  const L = await js(host, `fetch('/api/host/import/commit',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify({ lesson: r.lesson, mode: 'new' }))}}).then(r=>r.json())`);
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="present"][data-id="${L.id}"]')`, 8000, 'Lektion in der Bibliothek');
  await mustClick(host, `[data-action="present"][data-id="${L.id}"]`, 'Präsentieren');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('#ov .ovbox')`, 5000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await waitFor(host, `document.querySelector('.ctl.lab') && document.querySelectorAll('.labchart path.br').length === 6`, 5000, 'Labor mit sechs Säulen');
  let st = await js(host, state);
  check(st.fair && st.x.join() === '2019,2020,2021,2022,2023,2024' && st.kpi[1] === 'echtes Verhältnis' && st.ymin === '0' && st.ymax === '', `Ausgangslage: ${JSON.stringify(st)}`);
  check(st.over <= 2, `Labor läuft über (${st.over}px)`);
  await sleep(500); await shot(host, 'l01-ehrlich');

  // y-Achse: genaue Zahl eintippen (mit dem Regler nicht einstellbar), zu große Werte werden begrenzt
  await js(host, setVal('lab_yminN', '385.5')); await sleep(250);
  st = await js(host, state);
  check(st.ymin === '385.5' && /385,5/.test(st.ax0) && st.tricks.some((t) => /beginnt bei 385,5/.test(t)) && /-mal so hoch/.test(st.kpi[1]), `y-Achse als Zahl: ${JSON.stringify(st)}`);
  await js(host, setVal('lab_yminN', '9999')); await sleep(250);
  st = await js(host, state);
  check(+st.ymin < 395 && +st.ymin > 380, `y-Achse über den Werten nicht begrenzt: ${st.ymin}`);
  await js(host, setVal('lab_ymin', '200')); await sleep(250);
  check((await js(host, state)).ymin === '200', 'Regler und Zahlenfeld gehören nicht zusammen');
  // Ende der y-Achse: weit über den Werten wirkt alles flach
  await js(host, setVal('lab_yminN', '0')); await js(host, setVal('lab_ymax', '2000')); await sleep(250);
  st = await js(host, state);
  check(st.axes.some((a) => /^2\D?000$/.test(a)) && /flach/.test(st.kpi[1]) && st.tricks.some((t) => /reicht bis 2\D?000/.test(t)), `Ende der y-Achse: ${JSON.stringify(st)}`);
  await js(host, setVal('lab_ymax', '')); await sleep(200);

  // Zeitraum: ältere und neuere Werte ausblenden; die Regler lassen immer zwei Werte übrig
  await js(host, setVal('lab_from', '2')); await js(host, setVal('lab_to', '4')); await sleep(250);
  st = await js(host, state);
  check(st.x.join() === '2021,2022,2023' && st.tricks.includes('2 ältere Werte fehlen') && st.tricks.includes('1 neuerer Wert fehlt') && st.kpi[0] === '-1,6 %', `Zeitraum: ${JSON.stringify(st)}`);
  await js(host, setVal('lab_to', '1')); await sleep(250);
  st = await js(host, state);
  check(st.x.join() === '2019,2020', `Regler lassen weniger als zwei Werte übrig: ${st.x.join()}`);
  await js(host, setVal('lab_from', '0')); await js(host, setVal('lab_to', '5')); await sleep(200);

  // Einzelne Werte weglassen (Rosinenpicken) und wieder zeigen
  for (const i of [1, 4]) await mustClick(host, `.labchip[data-i="${i}"]`, `Wert ${i} weglassen`);
  await sleep(250);
  st = await js(host, state);
  check(st.x.join() === '2019,2021,2022,2024' && st.tricks.includes('2 Werte dazwischen weggelassen'), `Werte weglassen: ${JSON.stringify(st)}`);
  await mustClick(host, '.labchip.off[data-i="1"]', 'Wert wieder zeigen');
  await sleep(200);
  check((await js(host, state)).x.join() === '2019,2020,2021,2022,2024', 'Weggelassener Wert kommt nicht zurück');

  // Linie, Farbe, Form
  await mustClick(host, '[data-action="t:labOpt"][data-k="kind"][data-v="line"]', 'Linie');
  await mustClick(host, '[data-action="t:labOpt"][data-k="color"][data-v="green"]', 'Grün');
  await mustClick(host, '[data-action="t:labOpt"][data-k="shape"][data-v="flat"]', 'Gestaucht');
  await sleep(300);
  st = await js(host, state);
  check(st.line && st.bars === 0 && st.fill === '#16a34a' && st.tricks.includes('Beruhigungsfarbe') && st.tricks.includes('gestaucht'), `Linie/Farbe/Form: ${JSON.stringify(st)}`);
  check(st.over <= 2, `Labor läuft über (${st.over}px)`);
  await sleep(600); await shot(host, 'l02-linie-gruen');

  // Fertige Einstellungen
  await mustClick(host, '[data-action="t:labPreset"][data-p="alarm"]', 'Dramatisch');
  await sleep(350);
  st = await js(host, state);
  check(st.bars > 0 && st.fill === '#dc2626' && +st.ymin > 300 && st.tricks.includes('Alarmfarbe') && st.tricks.includes('gestreckt'), `Dramatisch: ${JSON.stringify(st)}`);
  check(st.over <= 2, `Labor läuft über (${st.over}px)`);
  await sleep(700); await shot(host, 'l03-dramatisch');
  await mustClick(host, '[data-action="t:labPreset"][data-p="calm"]', 'Beruhigend');
  await sleep(350);
  st = await js(host, state);
  check(st.line && st.ymin === '0' && +st.ymax > 1000 && /flach/.test(st.kpi[1]), `Beruhigend: ${JSON.stringify(st)}`);
  await sleep(700); await shot(host, 'l04-beruhigend');
  await mustClick(host, '[data-action="t:labReset"]', 'Ehrlich');
  await sleep(300);
  st = await js(host, state);
  check(st.fair && st.x.length === 6 && st.bars === 6 && st.ymax === '', `Ehrlich: ${JSON.stringify(st)}`);
  // ---------- Die Klasse stellt am eigenen Gerät ein und gibt ab ----------
  check(await js(host, `!!document.querySelector('.labtabs [data-v="lab"].on') && /Abgaben \\(0\\)/.test(document.querySelector('.labtabs').textContent)`), 'Umschalter Abgaben/Labor fehlt oder startet nicht im Labor');
  const A = makeWin(1180, 820, 'persist:lab1', 'Tablet A'), B = makeWin(390, 800, 'persist:lab2', 'Handy B');
  await A.loadURL(`${base}/`); await B.loadURL(`${base}/`);
  for (const w of [A, B]) await waitFor(w, `document.querySelector('.labdev .ctl.lab') && document.querySelectorAll('.labchart path.br').length === 6`, 8000, 'Labor am Gerät');
  check(!(await js(A, `!!document.querySelector('[data-action="t:labPreset"]')`)), 'Gerät zeigt die fertigen Einstellungen (Lösung)');
  check(/Stellt ein möglichst alarmierendes/.test(await js(A, `document.querySelector('.labtask').textContent`)), 'Auftrag fehlt am Gerät');
  const overX = `document.documentElement.scrollWidth - innerWidth`;
  check((await js(B, overX)) <= 1, `Handy: Labor ist breiter als der Bildschirm (${await js(B, overX)}px)`);
  await sleep(500); await shot(A, 'l05-geraet-tablet'); await shot(B, 'l06-geraet-handy');
  // Gerät A: y-Achse abschneiden, rot, gestreckt – Schlagzeile – abgeben
  await js(A, setVal('lab_yminN', '380')); await sleep(200);
  await mustClick(A, '[data-action="t:labOpt"][data-k="color"][data-v="red"]', 'A rot');
  await mustClick(A, '[data-action="t:labOpt"][data-k="shape"][data-v="tall"]', 'A gestreckt');
  await sleep(200);
  const typeHead = (t) => `(()=>{const i=document.getElementById('lab_head'); i.value=${JSON.stringify(t)}; i.form.requestSubmit(); })()`;
  await js(A, `document.getElementById('lab_head').form.requestSubmit()`); await sleep(300);
  check(await js(host, `/Abgaben \\(0\\)/.test(document.querySelector('.labtabs').textContent)`), 'Abgabe ohne Schlagzeile wurde angenommen');
  await js(A, `document.getElementById('lab_head').value='Besucher'`); await mustClick(A, '[data-action="t:labOpt"][data-k="kind"][data-v="bar"]', 'A Säulen'); await sleep(200);
  check((await js(A, `document.getElementById('lab_head').value`)) === 'Besucher', 'Schlagzeile geht beim Verstellen verloren');
  await js(A, typeHead('Besucherzahlen explodieren!'));
  await waitFor(A, `/Abgegeben/.test(document.querySelector('.labform small').textContent)`, 4000, 'A: abgegeben');
  await waitFor(host, `/Abgaben \\(1\\)/.test(document.querySelector('.labtabs').textContent)`, 4000, 'Beamer zählt die Abgabe');
  check(await js(host, `!!document.querySelector('.ctl.lab')`), 'Eine Abgabe reißt die Lehrkraft aus dem Labor');
  // Vorzeigen im Labor bleibt ungestört: ein Zahlenfeld behält Fokus und Eingabe, wenn eine Abgabe eintrifft
  await js(host, `(()=>{const f=document.getElementById('lab_ymax'); f.focus(); f.value='12'; window.__labEl=f; })()`);
  // Gerät B: Linie, grün, y-Achse bis 2000
  await js(B, setVal('lab_ymax', '2000')); await sleep(200);
  await mustClick(B, '[data-action="t:labOpt"][data-k="kind"][data-v="line"]', 'B Linie');
  await mustClick(B, '[data-action="t:labOpt"][data-k="color"][data-v="green"]', 'B grün');
  await sleep(200);
  await js(B, typeHead('Alles bleibt   ruhig'));
  await waitFor(host, `/Abgaben \\(2\\)/.test(document.querySelector('.labtabs').textContent)`, 4000, 'zweite Abgabe');
  check(await js(host, `window.__labEl === document.getElementById('lab_ymax') && document.activeElement === window.__labEl && window.__labEl.value === '12'`), 'Eine Abgabe unterbricht die Eingabe der Lehrkraft im Labor');
  await js(host, `document.getElementById('lab_ymax').value=''`);
  await mustClick(host, '[data-action="t:labTab"][data-v="subs"]', 'Abgaben zeigen');
  await waitFor(host, `document.querySelectorAll('.labtile').length === 2`, 3000, 'zwei Kacheln');
  const tiles = `[...document.querySelectorAll('.labtile')].map(t=>({ no: t.querySelector('.labno').textContent, head: t.querySelector('.labhead').textContent, fill: (t.querySelector('path.br')||{getAttribute(){}}).getAttribute('fill') || (t.querySelector('.cline')||{getAttribute(){}}).getAttribute('stroke'), line: !!t.querySelector('.cline') }))`;
  let tl = await js(host, tiles);
  check(tl[0].no === '1' && tl[0].head === '„Besucherzahlen explodieren!“' && tl[0].fill === '#dc2626' && !tl[0].line && tl[1].head === '„Alles bleibt ruhig“' && tl[1].line && tl[1].fill === '#16a34a', `Galerie: ${JSON.stringify(tl)}`);
  check(!(await js(host, `/Tablet|Handy|Gast/.test(document.getElementById('content').textContent)`)), 'Galerie nennt Namen');
  const over = `(()=>{const m=document.getElementById('content'); return m.scrollHeight-m.clientHeight;})()`;
  check((await js(host, over)) <= 2, `Galerie läuft über (${await js(host, over)}px)`);
  await sleep(600); await shot(host, 'l07-galerie');
  // groß zeigen
  await mustClick(host, '.labtile', 'Kachel groß');
  await waitFor(host, `document.querySelector('.labbig') && document.querySelectorAll('.labtricks span').length >= 3`, 3000, 'große Ansicht mit Tricks');
  let big = await js(host, `({ tricks: [...document.querySelectorAll('.labtricks span')].map(e=>e.textContent), kpi: [...document.querySelectorAll('.kpi b')].map(e=>e.textContent), head: document.querySelector('.labbig .labhead').textContent, nav: document.querySelector('.labnav span').textContent })`);
  check(big.tricks.includes('y-Achse beginnt bei 380') && big.tricks.includes('Alarmfarbe') && big.tricks.includes('gestreckt') && /-mal so hoch/.test(big.kpi[1]) && big.nav === '1 von 2', `Große Ansicht: ${JSON.stringify(big)}`);
  check((await js(host, over)) <= 2, `Große Ansicht läuft über (${await js(host, over)}px)`);
  await sleep(600); await shot(host, 'l08-gross');
  await mustClick(host, '.labnav [data-action="t:labShow"]:last-of-type', 'Nächstes'); await sleep(300);
  check((await js(host, `document.querySelector('.labbig .labhead').textContent`)) === '„Alles bleibt ruhig“', 'Weiter zeigt nicht die nächste Abgabe');
  // Im Labor öffnen: Einstellungen der Abgabe übernehmen
  await mustClick(host, '[data-action="t:labAdopt"]', 'Im Labor öffnen'); await sleep(300);
  st = await js(host, state);
  check(st.line && st.ymax === '2000' && st.fill === '#16a34a', `Im Labor öffnen: ${JSON.stringify(st)}`);
  // vergleichen
  await mustClick(host, '[data-action="t:labTab"][data-v="subs"]', 'zurück zu den Abgaben');
  await mustClick(host, '[data-action="t:labBack"]', 'Alle Abgaben');
  await mustClick(host, '[data-action="t:labPick"]', 'Zwei vergleichen');
  for (const k of [0, 1]) await js(host, `document.querySelectorAll('.labtile')[${k}].click()`);
  await waitFor(host, `document.querySelectorAll('.labcmp .labbig').length === 2`, 3000, 'Vergleich nebeneinander');
  check((await js(host, over)) <= 2, `Vergleich läuft über (${await js(host, over)}px)`);
  await sleep(700); await shot(host, 'l09-vergleich');
  await mustClick(host, '[data-action="t:labBack"]', 'Alle Abgaben');
  // erneut abgeben ändert die Kachel, die Nummer bleibt
  await mustClick(A, '[data-action="t:labOpt"][data-k="color"][data-v="green"]', 'A grün'); await sleep(200);
  check(/noch nicht abgegeben/.test(await js(A, `document.querySelector('.labform small').textContent`)), 'Gerät zeigt die Änderung nicht an');
  await js(A, typeHead('Doch alles gut'));
  await waitFor(host, `document.querySelector('.labtile .labhead').textContent === '„Doch alles gut“'`, 4000, 'geänderte Abgabe in der Galerie');
  tl = await js(host, tiles);
  check(tl.length === 2 && tl[0].no === '1' && tl[0].fill === '#16a34a', `Erneut abgeben: ${JSON.stringify(tl)}`);
  // Neu laden: das Gerät zeigt wieder die eigene Abgabe
  await A.loadURL(`${base}/`);
  await waitFor(A, `document.getElementById('lab_head') && document.getElementById('lab_head').value === 'Doch alles gut' && document.getElementById('lab_yminN').value === '380'`, 8000, 'eigene Abgabe nach dem Neuladen');
  // ausblenden und über die Moderation zurückholen
  await mustClick(host, '.labtile', 'Kachel groß'); await sleep(200);
  await mustClick(host, '.labnav [data-action="moderate"][data-mod="hide"]', 'Ausblenden');
  await waitFor(host, `document.querySelectorAll('.labtile').length === 1 && /Abgaben \\(1\\)/.test(document.querySelector('.labtabs').textContent)`, 3000, 'ausgeblendete Abgabe verschwindet');
  await mustClick(host, '[data-action="t:labMod"]', 'Moderation');
  await mustClick(host, '.modchip:not(.vis)', 'wieder anzeigen');
  await waitFor(host, `document.querySelectorAll('.labtile').length === 2`, 3000, 'Abgabe wieder sichtbar');
  // auffällige Schlagzeile: wartet auf die Freigabe
  await js(B, typeHead('So ein Scheiß'));
  await waitFor(host, `document.querySelectorAll('.labtile').length === 1 && !!document.querySelector('.modchip.flag')`, 4000, 'beanstandete Schlagzeile zurückgehalten');
  await mustClick(host, '.modchip.flag', 'freigeben');
  await waitFor(host, `document.querySelectorAll('.labtile').length === 2`, 3000, 'freigegebene Abgabe');
  // Folie ohne Geräte: wie bisher
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))`);
  await waitFor(A, `!!document.querySelector('.lookfront')`, 4000, 'Gerät: Schaut nach vorne');
  check(!(await js(host, `!!document.querySelector('.labtabs')`)) && (await js(host, `!!document.querySelector('.ctl.lab')`)), 'Folie ohne Geräte zeigt den Umschalter');
  // ---------- Zwei Diagramme pro Kind ----------
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))`);
  await waitFor(A, `document.querySelectorAll('.labslots [data-action="t:labSlot"]').length === 2 && /0 von 2/.test(document.querySelector('.labslots').textContent)`, 5000, 'Gerät: zwei Plätze');
  await mustClick(A, '[data-action="t:labOpt"][data-k="color"][data-v="red"]', 'A rot'); await sleep(150);
  await js(A, typeHead('Dramatisch!'));
  await waitFor(A, `/1 von 2/.test(document.querySelector('.labslots').textContent) && document.querySelector('.labslots .on').textContent.trim() === 'Diagramm 2' && document.getElementById('lab_head').value === ''`, 4000, 'nach dem Abgeben weiter zu Diagramm 2');
  check((await js(A, `(document.querySelector('.labchart path.br')||{getAttribute(){}}).getAttribute('fill')`)) !== '#dc2626', 'Diagramm 2 übernimmt die Einstellung von Diagramm 1');
  await mustClick(A, '[data-action="t:labOpt"][data-k="color"][data-v="green"]', 'A grün'); await sleep(150);
  await js(A, typeHead('Beruhigend.'));
  await waitFor(A, `/2 von 2/.test(document.querySelector('.labslots').textContent)`, 4000, 'beide abgegeben');
  await mustClick(host, '[data-action="t:labTab"][data-v="subs"]', 'Abgaben zeigen');
  await waitFor(host, `document.querySelectorAll('.labtile').length === 2`, 4000, 'zwei Diagramme eines Kindes in der Galerie');
  tl = await js(host, tiles);
  check(tl[0].head === '„Dramatisch!“' && tl[0].fill === '#dc2626' && tl[1].head === '„Beruhigend.“' && tl[1].fill === '#16a34a', `Zwei Diagramme: ${JSON.stringify(tl)}`);
  await mustClick(A, '.labslots [data-i="0"]', 'zurück zu Diagramm 1'); await sleep(200);
  check((await js(A, `document.getElementById('lab_head').value + '|' + document.querySelector('.labchart path.br').getAttribute('fill')`)) === 'Dramatisch!|#dc2626', 'Diagramm 1 zeigt nicht die eigene Abgabe');
  check((await js(B, overX)) <= 1, `Handy mit zwei Plätzen ist zu breit`);
  await sleep(400); await shot(A, 'l10-zwei-diagramme');
  // ---------- Ganze Klasse: 25 Kinder mit je zwei Diagrammen = 50 Kacheln ----------
  const { io: ioc } = await import('socket.io-client');
  const socks = [], kinds = ['bar', 'line'], colors = ['red', 'green', 'std'], shapes = ['tall', 'flat', 'normal'];
  for (let k = 0; k < 24; k++) {
    const so = ioc(base, { transports: ['websocket'], forceNew: true }); socks.push(so);
    const r = await new Promise((res) => so.emit('join', { cid: `ctestklasse${String(k).padStart(2, '0')}x`, proto: 1 }, res));
    if (!r || !r.ok) { report(`Gerät ${k} kann nicht beitreten: ${JSON.stringify(r)}`); break; }
    for (const slot of [0, 1]) {
      const s = await new Promise((res) => so.emit('submit', { slideId: r.slide.id, data: { slot, L: { ymin: slot ? 0 : 380 + k, ymax: slot ? 900 + 60 * k : 0, from: k % 3 === 0 ? 1 : 0, kind: kinds[(k + slot) % 2], color: colors[(k + slot) % 3], shape: shapes[(k + slot) % 3] }, head: slot ? `Kein Grund zur Sorge, sagt Gruppe ${k + 1}` : `Besucherzahlen explodieren – Rekord Nr. ${k + 1}!` } }, res));
      if (!s || !s.ok) report(`Abgabe ${k}/${slot} abgelehnt`);
    }
  }
  const tW = Date.now();
  await waitFor(host, `/Abgaben \\(50\\)/.test(document.querySelector('.labtabs').textContent) && document.querySelectorAll('.labtile').length === 10 && /Seite 1 von 5/.test((document.querySelector('.labpager')||{}).textContent)`, 6000, '50 Abgaben in fünf Seiten');
  console.log(`  Beamer zeigt 50 Abgaben nach ${Date.now() - tW} ms`); await sleep(900);
  const wall = await js(host, `(()=>{const m=document.getElementById('content'), ts=[...document.querySelectorAll('.labtile')], r=(e)=>e.getBoundingClientRect(), ws=r(document.querySelector('.labwall'));
    return { over: m.scrollHeight-m.clientHeight, overX: m.scrollWidth-m.clientWidth, minW: Math.min(...ts.map(t=>r(t).width)), minChart: Math.min(...ts.map(t=>r(t.querySelector('.labchart')).height)), head: Math.min(...ts.map(t=>parseFloat(getComputedStyle(t.querySelector('.labhead')).fontSize)*(r(t).width/t.offsetWidth))), bottom: Math.max(...ts.map(t=>r(t).bottom)) - r(m).bottom, rows: new Set(ts.map(t=>Math.round(r(t).top))).size, cls: document.querySelector('.labwall').className, cut: ts.filter(t=>r(t).right > ws.right + 1).length }; })()`);
  console.log(`  50 Kacheln: ${JSON.stringify(wall)}`);
  check(wall.over <= 2 && wall.overX <= 2 && wall.bottom <= 1 && !wall.cut, `Galerie mit 50 Kacheln läuft über: ${JSON.stringify(wall)}`);
  check(wall.minChart >= 60 && wall.minW >= 110, `Kacheln mit 50 Abgaben zu klein: ${JSON.stringify(wall)}`);
  check(wall.head >= 11.5, `Schlagzeilen mit 50 Abgaben zu klein (${wall.head}px)`);
  await shot(host, 'l11-klasse-50');
  for (const p of [2, 3, 4, 5]) await mustClick(host, '.labpager [data-d="1"]', `Seite ${p}`); await sleep(300);
  const last = await js(host, `({ n: document.querySelectorAll('.labtile').length, first: document.querySelector('.labtile .labno').textContent, next: document.querySelector('.labpager [data-d="1"]').disabled, over: (()=>{const m=document.getElementById('content'); return m.scrollHeight-m.clientHeight;})() })`);
  check(last.n === 10 && last.first === '41' && last.next && last.over <= 2, `Letzte Seite: ${JSON.stringify(last)}`);
  await shot(host, 'l11b-klasse-seite4');
  await mustClick(host, '.labtile', 'Kachel 46 groß');
  await waitFor(host, `document.querySelector('.labbig') && /von 50/.test(document.querySelector('.labnav span').textContent)`, 3000, 'große Ansicht aus 50');
  await mustClick(host, '[data-action="t:labBack"]', 'Alle Abgaben');
  await mustClick(host, '[data-action="t:labMod"]', 'Moderation'); await sleep(400);
  const modOver = await js(host, `(()=>{const m=document.getElementById('content'); return { n: document.querySelectorAll('.modchip').length, over: m.scrollHeight-m.clientHeight, scroll: getComputedStyle(m).overflowY }; })()`);
  console.log(`  Moderation mit 50: ${JSON.stringify(modOver)}`);
  check(modOver.n === 50 && modOver.over <= 2, `Moderation zeigt nicht alle Abgaben: ${JSON.stringify(modOver)}`);
  await shot(host, 'l12-klasse-moderation');
  // Vollbild-Beamer (1920 × 1080)
  host.setContentSize(1920, 1080); await mustClick(host, '[data-action="t:labMod"]', 'Moderation zu'); await sleep(900);
  const wall2 = await js(host, `(()=>{const m=document.getElementById('content'), ts=[...document.querySelectorAll('.labtile')], r=(e)=>e.getBoundingClientRect(); return { over: m.scrollHeight-m.clientHeight, minChart: Math.min(...ts.map(t=>r(t.querySelector('.labchart')).height)), minW: Math.min(...ts.map(t=>r(t).width)) }; })()`);
  console.log(`  50 Kacheln bei 1920×1080: ${JSON.stringify(wall2)}`);
  check(wall2.over <= 2, `Galerie bei 1920×1080 läuft über: ${JSON.stringify(wall2)}`);
  await shot(host, 'l13-klasse-50-full');
  socks.forEach((so) => so.close());
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
