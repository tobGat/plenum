// UI-Test des Diagramm-Labors: y-Achse als genaue Zahl und per Regler, Ende der y-Achse, Zeitraum von beiden Seiten,
// einzelne Werte weglassen, Säulen/Linie, Farbe, Form, fertige Einstellungen – und die Folie läuft dabei nicht über.
// Aufruf: node main/launch.cjs test/ui/lab.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Labor-Test', subject: 'Mathematik', grade: '7. Schulstufe', sections: [{ name: 'Diagramme', color: 'indigo', icon: 'bars' }], slides: [
  { type: 'lab', section: 'Diagramme', title: 'Manipulations-Labor', task: 'Stellt ein möglichst alarmierendes und ein beruhigendes Diagramm ein.',
    chart: { type: 'bar', title: 'Besucherzahlen', labels: ['2019', '2020', '2021', '2022', '2023', '2024'], series: [{ name: 'Besuche', values: [402, 395, 410, 432, 425, 447] }], source: 'Beispieldaten (fiktiv)' } },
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
  check(r.lesson && r.lesson.slides.length === 1, `Import: ${JSON.stringify(r.errors)}`);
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
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
