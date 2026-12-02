// UI-Test: Merkblatt für Schüler:innen – Druckseite (A5 doppelt auf A4 quer, A4 einzeln, Schwarzweiß, zu langes Merkblatt,
// Entwurf aus den Folien, Merkblätter einer Serie), Dialog in der Übersicht und Bearbeiten im Editor.
// Aufruf: node main/launch.cjs test/ui/merkblatt.mjs [Ausgabeordner]
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, startTestServer, finish, OUT, pdfCalls } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const pageCount = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
const mediaBox = (buf) => { const m = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(buf.toString('latin1')); return m ? [Math.round(+m[3] - +m[1]), Math.round(+m[4] - +m[2])] : null; };

const LESSON = { title: 'Der Wasserkreislauf', subject: 'Biologie', grade: '6. Schulstufe', description: 'Wie Wasser wandert.', sections: [{ name: 'Einstieg', color: 'teal', icon: 'cloud' }], slides: [
  { type: 'title', section: 'Einstieg', title: 'Der Wasserkreislauf' },
  { type: 'info', section: 'Einstieg', title: 'Stationen', graphic: { src: 'lib:wetter' }, cards: [{ title: 'Verdunsten', text: 'Die Sonne erwärmt Wasser.' }, { title: 'Kondensieren', text: 'Dampf wird zu Tropfen.' }, { title: 'Niederschlag', text: 'Regen, Schnee oder Hagel fallen.' }] },
  { type: 'mc', section: 'Einstieg', title: 'Verbrauch', question: 'Wofür brauchen wir am meisten Wasser?', options: [{ text: 'Duschen', correct: true }, { text: 'Trinken', correct: false }], explanation: 'Duschen und Baden brauchen am meisten.',
    chart: { type: 'bar', title: 'Wasser pro Tag', labels: ['Duschen', 'WC', 'Trinken'], series: [{ name: 'Liter', values: [44, 34, 3] }], unit: 'l', source: 'Beispieldaten (fiktiv)' } },
  { type: 'gap', section: 'Einstieg', title: 'Lücken', text: 'Das Wasser [[verdunstet]]. Dann fällt [[Regen]].' },
  { type: 'summary', section: 'Einstieg', title: 'Das Wichtigste', items: [{ icon: 'cloud', title: 'Kreislauf', text: 'Verdunsten, Wolken, Regen' }, { icon: 'star', title: 'Antrieb', text: 'Die Sonne' }] },
] };
const HANDOUT = { title: 'Der Wasserkreislauf', intro: 'Wasser geht nie verloren – es wandert im **Kreis**.', blocks: [
  { kind: 'memo', text: 'Die **Sonne** treibt den Wasserkreislauf an.' },
  { kind: 'list', heading: 'Die drei Stationen', slide: 2, items: ['**Verdunsten** – Wasser steigt als Dampf auf', '**Kondensieren** – Dampf wird zu Wolken', '**Niederschlag** – Regen, Schnee, Hagel'] },
  { kind: 'terms', heading: 'Wichtige Begriffe', items: [{ term: 'Verdunstung', text: 'Flüssiges Wasser wird zu Wasserdampf' }, { term: 'Kondensation', text: 'Wasserdampf wird wieder flüssig' }] },
  { kind: 'text', heading: 'Unser Verbrauch', slide: 3, text: 'Am meisten Wasser brauchen wir beim Duschen und für das WC.' },
  { kind: 'image', graphic: { src: 'media:foto1', caption: 'Ein Regentropfen' } },
] };

async function printPage(base, query, file) {
  const w = makeWin(1280, 800, 'host', `Druck ${file}`);
  await w.loadURL(`${base}/print?${query}`);
  const res = await Promise.race([js(w, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
  let pdf = null, dom = null;
  if (res && res.ok) {
    dom = await js(w, `(()=>{const sh=[...document.querySelectorAll('.mk-sheet')]; return { sheets: sh.length, pages: document.querySelectorAll('.mk-a4page, .mk-single').length, text: sh[0] ? sh[0].innerText : '',
      same: sh.length > 1 && document.querySelector('.mk-a4page') ? sh[0].innerHTML === sh[1].innerHTML : null, sameLines: sh.length > 1 && document.querySelector('.mk-a4page') ? JSON.stringify([...sh[0].querySelectorAll('.mk-b')].map(b=>Math.round(b.getBoundingClientRect().height))) === JSON.stringify([...sh[1].querySelectorAll('.mk-b')].map(b=>Math.round(b.getBoundingClientRect().height))) : null, over: sh.some((s)=>{const m=s.querySelector('.mk-body'), f=s.querySelector('.mk-foot').getBoundingClientRect(); return m.scrollHeight > m.clientHeight + 1 || [...m.children].some((c)=>c.getBoundingClientRect().bottom > f.top + 1);}),
      font: sh[0] ? sh[0].style.getPropertyValue('--mf') : '', imgs: sh[0] ? [...sh[0].querySelectorAll('img')].map((i)=>i.naturalWidth) : [], charts: sh[0] ? sh[0].querySelectorAll('svg.chart').length : 0, gfx: sh[0] ? sh[0].querySelectorAll('svg.gfx').length : 0,
      memo: sh[0] ? !!sh[0].querySelector('.mk-mbox') : false, bw: sh[0] ? sh[0].classList.contains('bw') : false, foot: sh[0] ? sh[0].querySelector('.mk-foot').innerText : '' }; })()`);
    await sleep(300); await shot(w, file.replace('.pdf', ''));
    pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
    fs.writeFileSync(path.join(OUT, file), pdf);
  }
  w.destroy();
  return { res, pdf, dom };
}

async function main() {
  const { srv, base } = await startTestServer(3376);
  fs.mkdirSync(OUT, { recursive: true });
  const host = makeWin(1280, 760, 'host', 'Lehrkraft');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Übersicht');
  const post = (url, body, method = 'POST') => js(host, `fetch(${JSON.stringify(url)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.json())`);
  // eigenes Bild (kleines PNG, über den Browser erzeugt)
  const png = await js(host, `(()=>{const cv=document.createElement('canvas'); cv.width=320; cv.height=200; const x=cv.getContext('2d'); x.fillStyle='#0d9488'; x.fillRect(0,0,320,200); x.fillStyle='#fff'; x.beginPath(); x.arc(160,100,60,0,7); x.fill(); return cv.toDataURL('image/png').split(',')[1];})()`);
  const L = await post('/api/host/lessons', { lesson: { ...LESSON, media: { foto1: { mime: 'image/png', data: png, w: 320, h: 200, name: 'tropfen.png' } }, handout: HANDOUT } });
  check(L.handout && L.handout.blocks.length === 5 && L.media && L.media.foto1, `Merkblatt oder Bild nach dem Speichern: ${JSON.stringify(L.handout).slice(0, 200)}`);
  check(L.handout.blocks[1].slide === L.slides[1].id && L.handout.blocks[3].slide === L.slides[2].id, 'Folienverweise (Nummern) wurden nicht zu IDs');

  // 1. A5 doppelt auf A4 quer
  let p = await printPage(base, `lesson=${L.id}&format=merkblatt`, 'merk-a5.pdf');
  check(p.res && p.res.ok, `Druckseite A5: ${JSON.stringify(p.res)}`);
  if (p.dom) {
    check(p.dom.sheets === 2 && p.dom.pages === 1 && p.dom.same === true, `A5: zwei gleiche Blätter auf einer Seite erwartet (${JSON.stringify({ s: p.dom.sheets, p: p.dom.pages, same: p.dom.same })})`);
    check(/Merkblatt · Biologie · 6\. Schulstufe/i.test(p.dom.text) && /Die drei Stationen/.test(p.dom.text) && /Verdunstung/.test(p.dom.text) && /Ein Regentropfen/.test(p.dom.text), 'A5: Inhalte fehlen');
    check(p.dom.memo && p.dom.imgs.length === 1 && p.dom.imgs[0] === 320 && p.dom.charts === 1 && p.dom.gfx === 1, `A5: Merksatz, eigenes Bild, Diagramm oder Illustration fehlt (${JSON.stringify({ i: p.dom.imgs, c: p.dom.charts, g: p.dom.gfx })})`);
    check(!p.dom.over, 'A5: Inhalt läuft über das Blatt hinaus');
    check(pageCount(p.pdf) === 1, `A5: ${pageCount(p.pdf)} statt 1 PDF-Seite`);
    const mb = mediaBox(p.pdf); check(mb && mb[0] > mb[1] && Math.abs(mb[0] - 842) <= 2, `A5: Seite ist nicht A4 quer (${mb})`);
  }
  // 2. A4 einzeln, schwarzweiß
  p = await printPage(base, `lesson=${L.id}&format=merkblatt&size=a4&bw=1`, 'merk-a4-sw.pdf');
  if (p.dom) {
    check(p.dom.sheets === 1 && p.dom.pages === 1 && p.dom.bw, `A4: ein Blatt in Schwarzweiß erwartet (${JSON.stringify(p.dom).slice(0, 160)})`);
    const mb = mediaBox(p.pdf); check(mb && mb[1] > mb[0] && Math.abs(mb[0] - 595) <= 2, `A4: Seite ist nicht A4 hoch (${mb})`);
  } else report(`Druckseite A4: ${JSON.stringify(p.res)}`);

  // 2b. Arbeitsblatt: die Aufgaben der Lektion zum Ausfüllen – und dasselbe mit Lösungen
  const WL = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Aufgabenblatt', slides: [...LESSON.slides,
    { type: 'sort', section: 'Einstieg', title: 'Zuordnen', question: 'Fest oder flüssig?', categories: [{ name: 'fest', items: ['Eis', 'Schnee'] }, { name: 'flüssig', items: ['Regen', 'Tau', 'Nebel'] }] },
    { type: 'truefalse', section: 'Einstieg', title: 'Stimmt das?', question: 'Richtig oder falsch?', items: [{ text: 'Wolken bestehen aus Wasser.', correct: true }, { text: 'Regen fällt nach oben.', correct: false }] },
    { type: 'open', section: 'Einstieg', title: 'Deine Idee', question: 'Wie kannst du Wasser sparen?' }] } });
  const task = (w, sel) => js(w, sel);
  for (const [sheet, file] of [['work', 'arbeitsblatt.pdf'], ['solution', 'arbeitsblatt-loesung.pdf']]) {
    const w = makeWin(1280, 800, 'host', `Druck ${file}`);
    await w.loadURL(`${base}/print?lesson=${WL.id}&format=merkblatt&size=a4&sheet=${sheet}`);
    const res = await Promise.race([js(w, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
    if (!res || !res.ok) { report(`Druckseite ${file}: ${JSON.stringify(res)}`); w.destroy(); continue; }
    const d = await task(w, `(()=>{const sh=[...document.querySelectorAll('.mk-sheet')], all=sh.map(s=>s.innerText).join('\\n'); return { text: all, tasks: document.querySelectorAll('.mk-task').length, nrs: [...document.querySelectorAll('.mk-nr')].map(e=>e.textContent).join(','),
      gaps: document.querySelectorAll('.mk-gap').length, filled: document.querySelectorAll('.mk-gap.on').length, bank: [...document.querySelectorAll('.mk-wgap .mk-bank span')].map(e=>e.textContent), boxes: document.querySelectorAll('.mk-box').length, crossed: document.querySelectorAll('.mk-box.on').length,
      cells: [...document.querySelectorAll('.mk-tab td')].map(e=>e.textContent).filter(Boolean), pool: [...document.querySelectorAll('.mk-wsort .mk-bank span')].map(e=>e.textContent), name: !!document.querySelector('.mk-name'), lines: document.querySelectorAll('.mk-lines').length,
      over: sh.some((s)=>{const m=s.querySelector('.mk-body'); return m.scrollHeight > m.clientHeight + 1;}) }; })()`);
    await sleep(300); await shot(w, file.replace('.pdf', ''));
    fs.writeFileSync(path.join(OUT, file), await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } }));
    w.destroy();
    check(d.tasks === 5 && d.nrs === '1,2,3,4,5' && !d.over, `${file}: fünf nummerierte Aufgaben erwartet (${JSON.stringify({ t: d.tasks, n: d.nrs, over: d.over })})`);
    check(d.gaps === 2 && d.boxes === 2 + 4 && d.lines === 1, `${file}: Lücken, Kästchen oder Schreiblinien stimmen nicht (${JSON.stringify({ g: d.gaps, b: d.boxes, l: d.lines })})`);
    if (sheet === 'work') {
      check(/ARBEITSBLATT · BIOLOGIE/i.test(d.text) && !/Lösungen/i.test(d.text) && d.name, 'Arbeitsblatt: Kopf oder Zeile für Name und Datum fehlt');
      check(d.filled === 0 && d.crossed === 0 && d.cells.length === 0, `Arbeitsblatt ist nicht leer (${JSON.stringify({ f: d.filled, c: d.crossed, cells: d.cells })})`);
      check(JSON.stringify(d.bank) === JSON.stringify(['Regen', 'verdunstet']) && JSON.stringify(d.pool) === JSON.stringify(['Eis', 'Nebel', 'Regen', 'Schnee', 'Tau']), `Arbeitsblatt: Wortkasten oder Begriffe zum Zuordnen fehlen (${JSON.stringify({ bank: d.bank, pool: d.pool })})`);
      check(!/Das Wasser verdunstet/.test(d.text), 'Arbeitsblatt verrät die Lösung des Lückentexts');
    } else {
      check(/Lösungen/i.test(d.text) && !d.name, 'Lösungsblatt: Kennzeichnung fehlt');
      check(d.filled === 2 && d.crossed === 1 + 2 && d.cells.length === 5 && d.bank.length === 0, `Lösungsblatt ist nicht ausgefüllt (${JSON.stringify({ f: d.filled, c: d.crossed, cells: d.cells })})`);
      check(/Das Wasser\s+verdunstet/.test(d.text), 'Lösungsblatt zeigt die Lücken nicht gefüllt');
    }
  }
  // Lektion ohne Aufgaben: klare Meldung statt eines leeren Blatts
  const NL = await post('/api/host/lessons', { lesson: { title: 'Nur Infos', slides: [{ type: 'title', title: 'Nur Infos' }] } });
  p = await printPage(base, `lesson=${NL.id}&format=merkblatt&sheet=work`, 'arbeitsblatt-leer.pdf');
  check(p.res && !p.res.ok && /keine Aufgaben/.test(p.res.error || ''), `Arbeitsblatt ohne Aufgaben: ${JSON.stringify(p.res)}`);

  // 2c. Merkblatt mit Übungen: Merktexte und Aufgaben der Lektion (leer) wechseln einander ab – zum Informieren und Wiederholen
  {
    const w = makeWin(1280, 800, 'host', 'Druck Merkblatt mit Übungen');
    await w.loadURL(`${base}/print?lesson=${WL.id}&format=merkblatt&size=a4&sheet=mix`);
    const res = await Promise.race([js(w, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
    if (!res || !res.ok) report(`Druckseite Merkblatt mit Übungen: ${JSON.stringify(res)}`);
    else {
      const d = await js(w, `(()=>{const sh=[...document.querySelectorAll('.mk-sheet')], bl=[...document.querySelectorAll('.mk-body .mk-b')], ft=bl.findIndex(b=>b.classList.contains('mk-task')); return { text: sh.map(s=>s.innerText).join('\\n'), kick: sh[0].querySelector('.mk-kick').textContent,
        info: bl.filter(b=>!b.classList.contains('mk-task')).length, tasks: bl.length - ft, ft, mixedUp: bl.slice(ft).some(b=>!b.classList.contains('mk-task')), nrs: [...document.querySelectorAll('.mk-nr')].map(e=>e.textContent).join(','),
        seps: document.querySelectorAll('.mk-sep').length, sepFirst: !!(bl[ft] && bl[ft].querySelector('.mk-sep')), filled: document.querySelectorAll('.mk-gap.on').length, crossed: document.querySelectorAll('.mk-box.on').length, name: !!document.querySelector('.mk-name'),
        over: sh.some((s)=>{const m=s.querySelector('.mk-body'); return m.scrollHeight > m.clientHeight + 1;}) }; })()`);
      await sleep(300); await shot(w, 'merkblatt-uebungen');
      fs.writeFileSync(path.join(OUT, 'merkblatt-uebungen.pdf'), await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } }));
      check(/^Merkblatt mit Übungen · Biologie/i.test(d.kick) && !d.name, `Merkblatt mit Übungen: Kopf stimmt nicht (${d.kick})`);
      check(d.info >= 2 && d.ft >= 1 && [...new Set(d.nrs.split(','))].join(',') === '1,2,3,4,5', `Merkblatt mit Übungen: Merktexte und fünf durchnummerierte Aufgaben erwartet (${JSON.stringify({ i: d.info, ft: d.ft, t: d.tasks, n: d.nrs })})`);
      check(d.seps >= 1 && d.sepFirst && /Übungen/i.test(d.text), `Merkblatt mit Übungen: Trennzeile „Übungen“ vor der Aufgabengruppe erwartet (${d.seps})`);
      // dasselbe Blatt mit Lösungen: gleiche Reihenfolge, ausgefüllt
      const ws = makeWin(1280, 800, 'host', 'Druck Merkblatt mit Übungen – Lösungen');
      await ws.loadURL(`${base}/print?lesson=${WL.id}&format=merkblatt&size=a4&sheet=mixsolution`);
      const rs = await Promise.race([js(ws, 'window.printReady'), sleep(60000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
      const ds = rs && rs.ok ? await js(ws, `({ kick: document.querySelector('.mk-kick').textContent, heads: [...document.querySelectorAll('.mk-b h2')].map(e=>e.textContent).join('|'), filled: document.querySelectorAll('.mk-gap.on').length, crossed: document.querySelectorAll('.mk-box.on').length })`) : null;
      const heads = await js(w, `[...document.querySelectorAll('.mk-b h2')].map(e=>e.textContent).join('|')`);
      ws.destroy();
      check(ds && /Lösungen/i.test(ds.kick) && ds.heads === heads && ds.filled === 2 && ds.crossed >= 3, `Merkblatt mit Übungen – Lösungen: ${JSON.stringify(ds)}`);
      check(!/Das Wassers+verdunstet/.test(d.text) && !/Eis, Schnee/.test(d.text), 'Merkblatt mit Übungen: Der Entwurf aus den Folien verrät die Lösungen der Aufgaben');
      check(d.filled === 0 && d.crossed === 0 && !d.over, `Merkblatt mit Übungen: Aufgaben sind nicht leer oder das Blatt läuft über (${JSON.stringify({ f: d.filled, c: d.crossed, over: d.over })})`);
    }
    w.destroy();
    // ohne Aufgaben bleibt es das Merkblatt (kein Fehler)
    const IL = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Nur Merktext', slides: LESSON.slides.filter((s) => !['gap', 'sort', 'truefalse', 'mc', 'quiz', 'open'].includes(s.type)) } });
    p = await printPage(base, `lesson=${IL.id}&format=merkblatt&sheet=mix`, 'merkblatt-uebungen-ohne.pdf');
    check(p.res && p.res.ok, `Merkblatt mit Übungen ohne Aufgaben: ${JSON.stringify(p.res)}`);
  }

  // 2d. Sehr viele Aufgaben: alles wird auf Blätter verteilt, nichts ist unten abgeschnitten
  {
    const ML = await post('/api/host/lessons', { lesson: { title: 'Viele Aufgaben', slides: Array.from({ length: 40 }, (_, i) => ({ type: 'mc', title: `Frage ${i + 1}`, question: `Was gehört in die Einleitung einer Diagrammbeschreibung, Frage Nummer ${i + 1}?`, options: [{ text: 'die eigene Meinung', correct: false }, { text: 'alle Detailergebnisse', correct: false }, { text: 'Thema, Diagrammtyp und wer wann untersucht hat', correct: true }, { text: 'die Schlussfolgerung', correct: false }] })) } });
    const w = makeWin(1280, 800, 'host', 'Druck viele Aufgaben');
    await w.loadURL(`${base}/print?lesson=${ML.id}&format=merkblatt&size=a5&sheet=work`);
    const res = await Promise.race([js(w, 'window.printReady'), sleep(120000).then(() => ({ ok: false, error: 'Zeitüberschreitung' }))]);
    if (!res || !res.ok) report(`Druckseite viele Aufgaben: ${JSON.stringify(res)}`);
    else {
      const d = await js(w, `(()=>{const bodies=[...document.querySelectorAll('.mk-a4page .mk-sheet:first-child .mk-body')]; return { sheets: bodies.length, tasks: bodies.reduce((n,m)=>n+m.querySelectorAll('.mk-task').length,0), cut: bodies.filter((m)=>{const r=m.getBoundingClientRect(); return m.scrollHeight > m.clientHeight + 1 || [...m.querySelectorAll('.mk-task')].some(t=>t.getBoundingClientRect().bottom > r.bottom + 1);}).length }; })()`);
      check(d.tasks === 40 && d.cut === 0 && d.sheets >= 6, `Viele Aufgaben: abgeschnitten oder unvollständig (${JSON.stringify(d)})`);
    }
    w.destroy();
  }
  // 3. Zu lang: Schrift wird kleiner, dann läuft es auf ein zweites Blatt
  const longBlocks = Array.from({ length: 8 }, (_, i) => ({ kind: 'list', heading: `Abschnitt ${i + 1}`, items: Array.from({ length: 8 }, (_, k) => `Ein ziemlich langer Stichpunkt Nummer ${k + 1}, der gut eine ganze Zeile auf dem Merkblatt füllt und noch etwas weiterläuft`) }));
  const LL = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Sehr langes Merkblatt', handout: { blocks: longBlocks } } });
  p = await printPage(base, `lesson=${LL.id}&format=merkblatt`, 'merk-lang.pdf');
  if (p.dom) {
    check(p.res.long.length === 1 && p.dom.pages >= 2 && pageCount(p.pdf) === p.dom.pages, `Langes Merkblatt: mehrere Blätter erwartet (${JSON.stringify({ long: p.res.long, pages: p.dom.pages, pdf: pageCount(p.pdf) })})`);
    check(/Blatt 1 von/i.test(p.dom.text) && !p.dom.over, 'Langes Merkblatt: Blattzählung fehlt oder Inhalt läuft über');
  } else report(`Druckseite lang: ${JSON.stringify(p.res)}`);
  const one = { blocks: [{ kind: 'text', heading: 'Einleitung', text: 'Ein kurzer Absatz davor.' }, { kind: 'terms', heading: 'Sehr viele Begriffe', items: Array.from({ length: 8 }, (_, k) => ({ term: `Begriff Nummer ${k + 1}`, text: 'Eine sehr ausführliche Erklärung, die über mehrere Zeilen läuft, weil sie viele Einzelheiten nennt und nichts auslässt, damit wirklich alles auf dem Merkblatt steht, was dazugehört – und noch ein Satz mehr.' })) },
    { kind: 'terms', heading: 'Noch mehr Begriffe', items: Array.from({ length: 8 }, (_, k) => ({ term: `Wort ${k + 1}`, text: 'Noch eine sehr ausführliche Erklärung, die über mehrere Zeilen läuft, weil sie viele Einzelheiten nennt und nichts auslässt, damit wirklich alles auf dem Merkblatt steht.' })) },
    { kind: 'text', heading: 'Langer Text', text: Array.from({ length: 6 }, (_, k) => `Absatz ${k + 1}: Dieser Absatz ist lang genug, um zwei Zeilen zu füllen, und es folgen noch weitere.`).join('\n') }] };
  const LO = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Lange Blöcke', handout: one } });
  p = await printPage(base, `lesson=${LO.id}&format=merkblatt`, 'merk-geteilt.pdf');
  if (p.dom) {
    check(p.dom.sameLines === true, 'Die beiden Exemplare auf der A4-Seite brechen unterschiedlich um');
    check(p.dom.pages >= 2 && !p.dom.over, `Lange Blöcke: Inhalt läuft über den Fuß oder das Blatt (${JSON.stringify({ pages: p.dom.pages, over: p.dom.over })})`);
    const all = await (async () => { const w2 = makeWin(1280, 800, 'host', 'Druck Prüfung'); await w2.loadURL(`${base}/print?lesson=${LO.id}&format=merkblatt&size=a4`); await js(w2, 'window.printReady'); const t = await js(w2, `[...document.querySelectorAll('.mk-sheet')].map(s=>s.innerText).join('\\n')`); w2.destroy(); return t; })();
    check(Array.from({ length: 8 }, (_, k) => `Begriff Nummer ${k + 1}`).every((t) => all.includes(t)) && Array.from({ length: 8 }, (_, k) => `Wort ${k + 1}`).every((t) => all.includes(t)) && /Absatz 6/.test(all), 'Lange Blöcke: beim Verteilen geht Inhalt verloren');
  } else report(`Druckseite lange Blöcke: ${JSON.stringify(p.res)}`);
  const mid = { blocks: Array.from({ length: 4 }, (_, i) => ({ kind: 'list', heading: `Abschnitt ${i + 1}`, items: Array.from({ length: 6 }, (_, k) => `Stichpunkt Nummer ${k + 1} mit etwas Text, der eine Zeile füllt`) })) };
  const LM = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Volles Merkblatt', handout: mid } });
  p = await printPage(base, `lesson=${LM.id}&format=merkblatt`, 'merk-voll.pdf');
  if (p.dom) check(p.dom.pages === 1 && p.res.fitted && parseFloat(p.dom.font) < 10.4 && !p.dom.over, `Volles Merkblatt: verkleinert auf ein Blatt erwartet (${JSON.stringify({ pages: p.dom.pages, fitted: p.res.fitted, font: p.dom.font, over: p.dom.over })})`);

  // 4. Ohne eigenes Merkblatt: Entwurf aus den Folien
  const LD = await post('/api/host/lessons', { lesson: { ...LESSON, title: 'Ohne Merkblatt' } });
  p = await printPage(base, `lesson=${LD.id}&format=merkblatt`, 'merk-entwurf.pdf');
  check(p.dom && /Das Wichtigste/.test(p.dom.text) && /Stationen/.test(p.dom.text) && /verdunstet/.test(p.dom.text), `Entwurf aus den Folien fehlt: ${JSON.stringify(p.res)}`);

  // 5. Merkblätter einer Themenserie in einer Datei, mit „Thema n von m“
  const S0 = await post('/api/host/series', {});
  for (const id of [L.id, LD.id, LM.id]) await post(`/api/host/series/${S0.id}/append`, { lesson: id });
  p = await printPage(base, `series=${S0.id}&handouts=1`, 'merk-serie.pdf');
  if (p.dom) {
    check(p.res.lessons === 2 && p.dom.pages === 2, `Serie: zwei Merkblätter erwartet (nur Lektionen mit eigenem Merkblatt): ${JSON.stringify({ l: p.res.lessons, pages: p.dom.pages })}`);
    check(/Thema 1 von 3/.test(p.dom.foot), `Serie: Fußzeile nennt das Thema nicht (${p.dom.foot})`);
  } else report(`Druckseite Serie: ${JSON.stringify(p.res)}`);

  // 6. Übersicht: Kennzeichen und Dialog „Merkblatt (PDF)“
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('.sstack') || document.querySelector('.sopen')`, 8000, 'Übersicht mit Serie');
  await js(host, `fetch('/api/host/series/${S0.id}',{method:'DELETE'}).then(()=>location.reload())`);
  await waitFor(host, `!document.querySelector('.sstack') && !document.querySelector('.sopen') && document.querySelector('.lcard[data-lesson="${L.id}"]')`, 8000, 'Übersicht ohne Serie');
  check(/Merkblatt/.test(await js(host, `document.querySelector('.lcard[data-lesson="${L.id}"] .lc-info').innerText`)) && !/Merkblatt/.test(await js(host, `document.querySelector('.lcard[data-lesson="${LD.id}"] .lc-info').innerText`)), 'Kennzeichen „Merkblatt“ auf der Karte stimmt nicht');
  await mustClick(host, `.lcard[data-lesson="${L.id}"] [data-action="more"]`, 'Weitere Aktionen');
  await mustClick(host, '#ov [data-action="merk"]', 'Merkblatt (PDF)');
  await waitFor(host, `document.querySelector('#ov #mGo')`, 4000, 'Dialog Merkblatt');
  check(!/Entwurf aus den Folien/.test(await js(host, `document.getElementById('ov').innerText`)), 'Dialog nennt einen Entwurf, obwohl es ein Merkblatt gibt');
  check((await js(host, `[...document.querySelectorAll('#ov input[name="msheet"]')].map(i=>i.value).join(',')`)) === 'merk,mix,mixsolution,work,solution', 'Dialog bietet Merkblatt / mit Übungen / Arbeitsblatt / mit Lösungen nicht an');
  await js(host, `document.querySelector('#ov input[name="msize"][value="a4"]').click(); document.querySelector('#ov #mBw').click(); document.querySelector('#ov input[name="msheet"][value="work"]').click()`);
  await sleep(200); await shot(host, 'm06-dialog');
  pdfCalls.length = 0;
  await mustClick(host, '#ov #mGo', 'PDF erstellen');
  await sleep(400);
  check(pdfCalls.length === 1 && pdfCalls[0].format === 'merkblatt' && pdfCalls[0].size === 'a4' && pdfCalls[0].bw === true && pdfCalls[0].sheet === 'work' && /Arbeitsblatt$/.test(pdfCalls[0].name) && pdfCalls[0].lesson === L.id, `Aufruf des Exports: ${JSON.stringify(pdfCalls)}`);
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);
  await mustClick(host, `.lcard[data-lesson="${LD.id}"] [data-action="more"]`, 'Weitere Aktionen (ohne Merkblatt)');
  await mustClick(host, '#ov [data-action="merk"]', 'Merkblatt (PDF)');
  await waitFor(host, `/Entwurf aus den Folien/.test(document.getElementById('ov').innerText)`, 4000, 'Hinweis auf den Entwurf');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);

  // 7. Editor: Merkblatt anlegen (Entwurf aus den Folien), bearbeiten, Vorschau, Bild, Rückgängig, Speichern
  await mustClick(host, `.lcard[data-lesson="${LD.id}"] [data-action="edit"]`, 'Bearbeiten');
  await waitFor(host, `document.querySelector('[data-action="selHandout"]')`, 8000, 'Editor mit Eintrag „Merkblatt“');
  check(/noch keines/.test(await js(host, `document.querySelector('[data-action="selHandout"]').innerText`)), 'Eintrag „Merkblatt“ zeigt nicht „noch keines“');
  await mustClick(host, '[data-action="selHandout"]', 'Merkblatt');
  await waitFor(host, `document.querySelector('.mkstart [data-action="h:draft"]') && document.querySelector('.edstage.merkmode')`, 4000, 'Start des Merkblatts');
  await mustClick(host, '[data-action="h:draft"]', 'Entwurf aus den Folien');
  await waitFor(host, `document.querySelectorAll('#edform .mk-blk').length >= 4 && document.querySelector('#mkpvIn .mk-sheet h1')`, 5000, 'Entwurf mit Blöcken und Blatt-Vorschau');
  const nDraft = await js(host, `document.querySelectorAll('#edform .mk-blk').length`);
  await waitFor(host, `/Passt auf ein A5-Blatt/.test(document.getElementById('mkstat').innerText)`, 4000, 'Hinweis „passt auf ein Blatt“');
  check(await js(host, `getComputedStyle(document.getElementById('pvbox')).display === 'none' && document.getElementById('mkpv').offsetHeight > 200`), 'Im Merkblatt-Modus steht noch die Folien-Vorschau da');
  // Überschrift tippen → Vorschau zieht mit
  await js(host, `(()=>{const i=document.querySelector('#edform input[data-f="title"]'); i.value='Mein Merkblatt'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor(host, `document.querySelector('#mkpvIn .mk-sheet h1').textContent === 'Mein Merkblatt'`, 4000, 'Vorschau übernimmt die Überschrift');
  // Merksatz hinzufügen, füllen, nach oben schieben
  await mustClick(host, '[data-action="h:add"][data-v="memo"]', 'Merksatz hinzufügen');
  await waitFor(host, `document.querySelectorAll('#edform .mk-blk').length === ${nDraft + 1}`, 3000, 'neuer Block');
  await js(host, `(()=>{const t=[...document.querySelectorAll('#edform .mk-blk')].pop().querySelector('textarea'); t.value='Die **Sonne** treibt alles an.'; t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await waitFor(host, `!!document.querySelector('#mkpvIn .mk-mbox') && /Die Sonne treibt alles an\\./.test([...document.querySelectorAll('#mkpvIn .mk-mbox')].pop().innerText) && !![...document.querySelectorAll('#mkpvIn .mk-mbox')].pop().querySelector('b + p b, p b')`, 4000, 'Merksatz in der Vorschau (mit Fettdruck)');
  check(await js(host, `(()=>{const b=[...document.querySelectorAll('#edform .mk-blk')].pop().querySelector('[data-action="h:up"]'); if(!b) return false; b.click(); return true;})()`), 'Block nach oben: Knopf fehlt');
  await sleep(250);
  check((await js(host, `[...document.querySelectorAll('#edform .mk-blk')].map(b=>b.dataset.kind).indexOf('memo')`)) < nDraft, 'Verschieben des Blocks wirkt nicht');
  // Bild-Block: der Bilddialog öffnet sich gleich; Illustration wählen
  await mustClick(host, '[data-action="h:add"][data-v="image"]', 'Bild hinzufügen');
  await waitFor(host, `document.querySelector('#ov #gpane [data-gsel="lib:tropfen"]')`, 4000, 'Bilddialog für das Merkblatt');
  await mustClick(host, '#ov [data-gsel="lib:tropfen"]', 'Illustration wählen');
  await waitFor(host, `document.querySelector('#edform .mk-blk[data-kind="image"] .mk-thumb svg') && document.querySelector('#mkpvIn .mk-image svg.gfx')`, 4000, 'Bild im Block und in der Vorschau');
  // Diagramm einer Folie neben einen Block setzen
  const charts0 = await js(host, `document.querySelectorAll('#mkpvIn .mk-fig.chart svg.chart').length`);
  const chartSlide = await js(host, `fetch('/api/host/lessons/${LD.id}').then(r=>r.json()).then(l=>l.slides.find(s=>s.chart).id)`);
  await js(host, `(()=>{const s=[...document.querySelectorAll('#edform select[data-change="hslide"]')].find(x=>!x.disabled); s.value=${JSON.stringify(chartSlide)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor(host, `document.querySelectorAll('#mkpvIn .mk-fig.chart svg.chart').length === ${charts0 + 1}`, 4000, 'Diagramm der Folie in der Vorschau');
  await sleep(500); await shot(host, 'm07-editor-merkblatt');
  // Rückgängig nimmt die letzte Änderung zurück
  await mustClick(host, '#bundo', 'Rückgängig');
  await waitFor(host, `document.querySelectorAll('#mkpvIn .mk-fig.chart svg.chart').length === ${charts0}`, 4000, 'Rückgängig entfernt das Diagramm wieder');
  // Speichern und wieder lesen
  await waitFor(host, `/Gespeichert/.test(document.getElementById('savestate').innerText)`, 6000, 'gespeichert');
  const saved = await js(host, `fetch('/api/host/lessons/${LD.id}').then(r=>r.json())`);
  check(saved.handout && saved.handout.title === 'Mein Merkblatt' && saved.handout.blocks.length === nDraft + 2 && saved.handout.blocks.some((b) => b.kind === 'image' && b.graphic.src === 'lib:tropfen') && saved.handout.blocks.some((b) => b.kind === 'memo' && /Sonne/.test(b.text)), `Gespeichertes Merkblatt: ${JSON.stringify(saved.handout).slice(0, 300)}`);
  check(new RegExp(`${nDraft + 2} Blöcke`).test(await js(host, `document.querySelector('[data-action="selHandout"]').innerText`)), 'Eintrag „Merkblatt“ nennt die Anzahl der Blöcke nicht');
  // PDF aus dem Editor, „Mit KI schreiben lassen“ nur ohne Merkblatt
  await mustClick(host, '[data-action="h:pdf"]', 'PDF');
  await waitFor(host, `document.querySelector('#ov #mGo')`, 4000, 'Merkblatt-Dialog aus dem Editor');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);
  // Zurück zu einer Folie: die Folien-Vorschau ist wieder da
  await mustClick(host, '.eslide', 'Folie wählen');
  await waitFor(host, `!document.querySelector('.edstage.merkmode') && getComputedStyle(document.getElementById('pvbox')).display !== 'none'`, 3000, 'Folien-Vorschau nach dem Merkblatt');
  // KI: Erstellen-Dialog mit Schalter, Überarbeiten mit Vorschlag
  await mustClick(host, '[data-action="back"]', 'Zurück');
  await waitFor(host, `document.querySelector('.lcard[data-lesson="${LD.id}"]')`, 6000, 'Übersicht');
  check(/Merkblatt/.test(await js(host, `document.querySelector('.lcard[data-lesson="${LD.id}"] .lc-info').innerText`)), 'Karte zeigt das neue Merkblatt nicht an');
  await mustClick(host, '[data-action="aiMenu"]', 'Mit KI erstellen');
  await mustClick(host, '#ov [data-action="ai"]', 'Eine Lektion');
  await waitFor(host, `document.querySelector('#ov #aiHandout') && document.querySelector('#ov #aiHandout').checked`, 4000, 'Schalter „Merkblatt mitliefern“ (an)');
  await js(host, `document.getElementById('aiTopic').value='Wasser'`);
  await mustClick(host, '#ov [data-ai="next"]', 'Prompt erstellen');
  await waitFor(host, `document.querySelector('.aiprompt textarea')`, 4000, 'Prompt');
  check(/MERKBLATT FÜR DIE SCHÜLER:INNEN/.test(await js(host, `document.querySelector('.aiprompt textarea').value`)), 'Auftrag verlangt kein Merkblatt');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(300);
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
