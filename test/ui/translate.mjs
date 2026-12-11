// UI-Test der Übersetzungshilfe: Übersetzung im Editor per KI-Auftrag vorbereiten (kopieren, Antwort einfügen), fehlende
// Texte ergänzen; am Gerät Sprache wählen – die Übersetzung steht unter dem deutschen Text, Aufgaben bleiben bedienbar,
// Lösungswörter bleiben deutsch, nichts wird vorab verraten; ohne Übersetzungen gibt es keinen Sprachknopf.
// Aufruf: node main/launch.cjs test/ui/translate.mjs [Ausgabeordner]
import { app } from 'electron';
import { sleep, report, makeWin, js, waitFor, mustClick, shot, clip, startTestServer, finish } from './lib.mjs';

const check = (c, m) => { if (!c) report(m); };
const LESSON = { title: 'Der Wasserkreislauf', subject: 'Biologie', grade: '5. Schulstufe', sections: [{ name: 'Wasser', color: 'blue', icon: 'compass' }], slides: [
  { type: 'info', section: 'Wasser', title: 'Wasser ist immer unterwegs', cards: [{ title: 'Verdunstung', text: 'Die **Sonne** erwärmt das Wasser.\nEs steigt als Wasserdampf auf.' }, { title: 'Niederschlag', text: 'Aus den Wolken fällt Regen.' }], notes: 'Nur für die Lehrkraft' },
  { type: 'mc', section: 'Wasser', title: 'Was passiert zuerst?', question: 'Was macht die Sonne mit dem Wasser?', options: [{ text: 'Sie erwärmt es.', correct: true }, { text: 'Sie friert es ein.' }, { text: 'Sie färbt es grün.' }], explanation: 'Wärme lässt Wasser verdunsten.' },
  { type: 'task', section: 'Wasser', title: 'Zeichne den Kreislauf', tasks: [{ label: 'a)', text: 'Zeichne eine Wolke und das Meer.' }, { label: 'b)', text: 'Verbinde sie mit Pfeilen.' }], note: 'Arbeite mit Bleistift.' },
  { type: 'gap', section: 'Wasser', title: 'Setze ein', tip: 'Lies zuerst den ganzen Text.', text: 'Das Wasser [[verdunstet]]. Es bilden sich [[Wolken]].', extra: ['Schnee'] },
  { type: 'order', section: 'Wasser', title: 'Bringe in die Reihenfolge', question: 'Wie läuft der Kreislauf ab?', items: ['Wasser verdunstet.', 'Wolken entstehen.', 'Regen fällt.'] },
  { type: 'poll', section: 'Wasser', title: 'Deine Meinung', question: 'Wie oft trinkst du Wasser?', options: ['Sehr oft', 'Manchmal', 'Selten'] },
  { type: 'web', section: 'Wasser', title: 'Im Netz', url: 'https://example.org/wasser', intro: 'Öffne die Seite und lies den ersten Absatz.', tasks: ['Notiere zwei Fakten.'] },
] };
const tr = (s) => `TR·${s}`;
// „Einfache Sprache“ im Test: lange Texte werden umgeschrieben, kurze bleiben unverändert
const simple = (s) => (s.length > 24 ? `Leicht: ${s.split(' ').slice(0, 4).join(' ')}.` : s);

async function main() {
  const { srv, base } = await startTestServer(3376);
  const host = makeWin(1366, 768, 'host', 'Editor');
  await host.loadURL(`${base}/host`);
  await waitFor(host, `document.querySelector('.lcard')`, 8000, 'Bibliothek');
  const post = (url, body) => js(host, `fetch(${JSON.stringify(url)},{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.json())`);
  const r = await post('/api/host/import/parse', { text: JSON.stringify(LESSON) });
  check(r.lesson && r.lesson.slides.length === LESSON.slides.length, `Import: ${JSON.stringify(r.errors)}`);
  const L = await post('/api/host/import/commit', { lesson: r.lesson, mode: 'new' });
  await js(host, 'location.reload()');
  await waitFor(host, `document.querySelector('[data-action="edit"][data-id="${L.id}"]')`, 8000, 'Lektion in der Bibliothek');

  // ---------- Editor: Übersetzung vorbereiten ----------
  await mustClick(host, `[data-action="edit"][data-id="${L.id}"]`, 'Bearbeiten');
  await waitFor(host, `document.querySelectorAll('.eslide').length === ${LESSON.slides.length}`, 6000, 'Editor');
  await mustClick(host, '[data-action="translate"]', 'Übersetzen');
  await waitFor(host, `document.querySelector('#trLang')`, 3000, 'Dialog Übersetzungen');
  await sleep(300); await shot(host, 't01-dialog');
  await js(host, `(()=>{const s=document.getElementById('trLang'); s.value='tr'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await mustClick(host, '[data-tr="add"]', 'Übersetzen (Türkisch)');
  await waitFor(host, `document.querySelector('#trAnswer')`, 3000, 'Schritt Auftrag');
  await mustClick(host, '[data-tr="copy"]', 'Auftrag kopieren'); await sleep(200);
  const prompt = clip.text;
  check(/ins Türkisch/.test(prompt) && /Der Wasserkreislauf/.test(prompt), 'Auftrag nennt Sprache und Thema nicht');
  const items = JSON.parse(prompt.slice(prompt.indexOf('{', prompt.indexOf('Texte:')), prompt.lastIndexOf('}') + 1));
  const texts = Object.values(items);
  console.log(`  ${texts.length} Texte im Auftrag`);
  check(texts.includes('Was macht die Sonne mit dem Wasser?') && texts.includes('Sie erwärmt es.') && texts.includes('Zeichne eine Wolke und das Meer.') && texts.includes('Lies zuerst den ganzen Text.') && texts.includes('Wasser verdunstet.'), `Texte fehlen im Auftrag: ${JSON.stringify(texts)}`);
  check(!texts.some((t) => /\[\[|Schnee|Nur für die Lehrkraft|example\.org/.test(t)) && !texts.includes('a)'), `Auftrag enthält Lösungswörter, Notizen, Adressen oder Nummern: ${JSON.stringify(texts)}`);
  // Antwort ohne zwei Texte (die KI hat etwas vergessen) – mit Text davor und Codeblock
  const answer = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, tr(v)]));
  const lost = Object.keys(answer).slice(-2); lost.forEach((k) => delete answer[k]);
  const setAnswer = (t) => js(host, `document.getElementById('trAnswer').value = ${JSON.stringify(t)}`);
  await setAnswer('Hier kommt Unsinn ohne JSON'); await mustClick(host, '[data-tr="apply"]', 'Übernehmen'); await sleep(200);
  check(await js(host, `!!document.getElementById('trAnswer')`), 'Unlesbare Antwort wurde übernommen');
  await setAnswer('Gerne! Hier ist die Übersetzung:\n```json\n' + JSON.stringify(answer, null, 1) + '\n```');
  await mustClick(host, '[data-tr="apply"]', 'Übernehmen');
  await waitFor(host, `document.querySelector('.trrow .trmiss') && /2 fehlen/.test(document.querySelector('.trrow').textContent)`, 3000, 'Stand: zwei Texte fehlen');
  await mustClick(host, '[data-tr="go"][data-mode="missing"]', 'Fehlende ergänzen');
  await waitFor(host, `document.querySelector('#trAnswer') && /2 Texte/.test(document.querySelector('.ovbox h2').textContent)`, 3000, 'Auftrag nur für die fehlenden Texte');
  await mustClick(host, '[data-tr="copy"]', 'Auftrag kopieren'); await sleep(200);
  const p2 = clip.text, items2 = JSON.parse(p2.slice(p2.indexOf('{', p2.indexOf('Texte:')), p2.lastIndexOf('}') + 1));
  await setAnswer(JSON.stringify(Object.fromEntries(Object.entries(items2).map(([k, v]) => [k, tr(v)]))));
  await mustClick(host, '[data-tr="apply"]', 'Übernehmen');
  await waitFor(host, `document.querySelector('.trrow .trok') && !document.querySelector('.trrow .trmiss')`, 3000, 'Stand: alles übersetzt');
  // zweite Sprache frei eingeben (rechts-nach-links)
  await js(host, `(()=>{const s=document.getElementById('trLang'); s.value='ar'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await mustClick(host, '[data-tr="add"]', 'Übersetzen (Arabisch)');
  await waitFor(host, `document.querySelector('#trAnswer')`, 3000, 'Schritt Auftrag Arabisch');
  await setAnswer(JSON.stringify(Object.fromEntries(Object.entries(items).map(([k]) => [k, `نص ${k}`]))));
  await mustClick(host, '[data-tr="apply"]', 'Übernehmen');
  await waitFor(host, `document.querySelectorAll('.trrow').length === 2`, 3000, 'zwei Sprachen');
  // Einfache Sprache: eigener Auftrag, ohne Knopf-Beschriftungen; unveränderte Texte gelten als erledigt
  await js(host, `(()=>{const s=document.getElementById('trLang'); s.value='de-simple'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  check((await js(host, `document.getElementById('trLang').options[0].textContent`)) === 'Einfache Sprache', 'Einfache Sprache steht nicht an erster Stelle');
  await mustClick(host, '[data-tr="add"]', 'Einfache Sprache');
  await waitFor(host, `document.querySelector('#trAnswer') && /vereinfachen/.test(document.querySelector('.ovbox h2').textContent)`, 3000, 'Schritt Einfache Sprache');
  await mustClick(host, '[data-tr="copy"]', 'Auftrag kopieren'); await sleep(200);
  const ps = clip.text, itemsS = JSON.parse(ps.slice(ps.indexOf('{', ps.indexOf('Texte:')), ps.lastIndexOf('}') + 1));
  check(/Einfache Sprache/.test(ps) && /ersetzt dein Text/.test(ps) && !Object.values(itemsS).includes('Prüfen') && Object.values(itemsS).includes('Was macht die Sonne mit dem Wasser?'), 'Auftrag für Einfache Sprache stimmt nicht');
  await setAnswer(JSON.stringify(Object.fromEntries(Object.entries(itemsS).map(([k, v]) => [k, simple(v)]))));
  await mustClick(host, '[data-tr="apply"]', 'Übernehmen');
  await waitFor(host, `document.querySelectorAll('.trrow').length === 3 && document.querySelectorAll('.trrow .trok').length === 3`, 3000, 'Einfache Sprache vollständig (unveränderte Texte zählen)');
  await sleep(300); await shot(host, 't02-sprachen');
  await mustClick(host, '[data-tr="close"]', 'Schließen');
  await waitFor(host, `/Gespeichert|gespeichert/.test(document.getElementById('savestate').textContent)`, 6000, 'gespeichert');
  let saved = await js(host, `fetch('/api/host/lessons/${L.id}').then(r=>r.json())`);
  saved = saved.lesson || saved;
  check(saved.i18n && saved.i18n.tr && Object.keys(saved.i18n.tr.map).length === texts.length && saved.i18n.ar, `Übersetzungen nicht gespeichert: ${JSON.stringify(Object.keys(saved.i18n || {}))}`);
  // deutschen Text ändern → genau diese Übersetzung fehlt
  await js(host, `document.querySelectorAll('.eslide')[1].click()`); await sleep(300);
  await js(host, `(()=>{const f=document.querySelector('[data-f="question"]'); f.value='Was tut die Sonne?'; f.dispatchEvent(new Event('input',{bubbles:true})); f.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(300);
  await mustClick(host, '[data-action="translate"]', 'Übersetzen');
  await waitFor(host, `document.querySelector('.trrow .trmiss') && /1 fehlt/.test(document.querySelector('.trrow').textContent)`, 3000, 'geänderter Text gilt als fehlend');
  await mustClick(host, '[data-tr="close"]', 'Schließen');
  await mustClick(host, '[data-action="undo"]', 'Rückgängig'); await sleep(400);
  await waitFor(host, `/Gespeichert|gespeichert/.test(document.getElementById('savestate').textContent)`, 6000, 'gespeichert nach Rückgängig');

  // ---------- Präsentation: Gerät wählt die Sprache ----------
  await mustClick(host, '[data-action="present"]', 'Präsentieren');
  await waitFor(host, `location.hash === '#/present' && document.querySelector('#ov .ovbox')`, 6000, 'Beitritts-Fenster');
  await js(host, `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  const A = makeWin(1180, 820, 'persist:tr1', 'Tablet A'), B = makeWin(390, 800, 'persist:tr2', 'Handy B');
  await A.loadURL(`${base}/`); await B.loadURL(`${base}/`);
  // gemerkte Sprache aus einem früheren Testlauf vergessen (die Sitzungen der Testfenster bleiben erhalten)
  for (const w of [A, B]) { await js(w, `localStorage.removeItem('plenum_lang')`); await w.loadURL(`${base}/`); }
  await waitFor(host, `/2/.test((document.querySelector('.online, [data-online]')||document.body).textContent)`, 4000, 'zwei Geräte');
  const next = async () => { await mustClick(host, '[data-action="next"]', 'Weiter'); await sleep(450); };
  const trs = `[...document.querySelectorAll('#content .tr')].map(e=>e.textContent)`;
  await next(); // Multiple Choice (die Info-Folie bleibt am Beamer)
  await waitFor(A, `document.querySelector('.langbtn') && /Sonne/.test(document.getElementById('content').textContent)`, 6000, 'Sprachknopf am Gerät');
  check((await js(A, trs)).length === 0, 'Ohne gewählte Sprache erscheinen Übersetzungen');
  await mustClick(A, '.langbtn', 'Sprache wählen');
  await waitFor(A, `document.querySelectorAll('.langlist [data-lang]').length === 4`, 3000, 'Auswahl: Deutsch, Einfache Sprache und zwei Sprachen');
  await sleep(300); await shot(A, 't03-sprachwahl');
  await mustClick(A, '.langlist [data-lang="tr"]', 'Türkçe');
  await waitFor(A, `document.querySelectorAll('#content .tr').length >= 5`, 4000, 'Übersetzungen auf der Folie');
  let t = await js(A, trs);
  check(t.includes(tr('Was passiert zuerst?')) && t.includes(tr('Was macht die Sonne mit dem Wasser?')) && t.includes(tr('Sie erwärmt es.')) && t.includes(tr('Sie färbt es grün.')), `Multiple Choice: ${JSON.stringify(t)}`);
  check(!t.some((x) => /verdunsten/.test(x)), 'Die Erklärung wird vor dem Antworten mitgeschickt');
  check(await js(A, `/Was macht die Sonne mit dem Wasser\\?/.test(document.getElementById('content').textContent) && document.querySelector('.langbtn').classList.contains('on') && /Türkçe/.test(document.querySelector('.langbtn').textContent)`), 'Deutscher Text fehlt oder Knopf zeigt die Sprache nicht');
  const over = `(()=>{const m=document.getElementById('content'); return { y: m.scrollHeight-m.clientHeight, x: document.documentElement.scrollWidth-innerWidth, auto: getComputedStyle(m).overflowY }; })()`;
  await sleep(500); await shot(A, 't04-mc-tuerkisch');
  // antworten funktioniert weiterhin
  const before = await js(host, `document.getElementById('content').textContent`);
  await js(A, `[...document.querySelectorAll('#content button')].find(b=>/Sie erwärmt es\\./.test(b.textContent)).click()`); await sleep(300);
  const send = await js(A, `(()=>{const b=[...document.querySelectorAll('#content button')].find(x=>/Prüfen|Senden|Abgeben|Antwort/.test(x.textContent) && !x.disabled); if(b){b.click(); return b.textContent.trim();} return ''; })()`);
  await sleep(700);
  check((await js(host, `document.getElementById('content').textContent`)) !== before || !!send, 'Antworten mit Übersetzung funktioniert nicht');
  // Handy: Arabisch, rechts-nach-links, nichts läuft in die Breite über
  await mustClick(B, '.langbtn', 'Sprache wählen (Handy)');
  await mustClick(B, '.langlist [data-lang="ar"]', 'Arabisch');
  await waitFor(B, `document.querySelectorAll('#content .tr').length >= 5`, 4000, 'Arabisch am Handy');
  const ar = await js(B, `(()=>{const e=document.querySelector('#content .tr'); return { dir: e.dir, lang: e.lang, align: getComputedStyle(e).direction, x: document.documentElement.scrollWidth-innerWidth }; })()`);
  check(ar.dir === 'auto' && ar.lang === 'ar' && ar.x <= 1, `Arabisch am Handy: ${JSON.stringify(ar)}`);
  await sleep(400); await shot(B, 't05-mc-arabisch-handy');
  // die übrigen Folien
  const expect = [
    ['Arbeitsauftrag', ['Zeichne den Kreislauf', 'Zeichne eine Wolke und das Meer.', 'Verbinde sie mit Pfeilen.', 'Arbeite mit Bleistift.'], []],
    ['Lückentext', ['Setze ein', 'Lies zuerst den ganzen Text.'], ['verdunstet', 'Wolken', 'Schnee']],
    ['Reihenfolge', ['Bringe in die Reihenfolge', 'Wie läuft der Kreislauf ab?', 'Wasser verdunstet.', 'Wolken entstehen.', 'Regen fällt.'], []],
    ['Umfrage', ['Deine Meinung', 'Wie oft trinkst du Wasser?', 'Sehr oft', 'Manchmal', 'Selten'], []],
    ['Website', ['Im Netz', 'Öffne die Seite und lies den ersten Absatz.', 'Notiere zwei Fakten.'], []],
  ];
  for (const [name, must, never] of expect) {
    await next();
    await waitFor(A, `[...document.querySelectorAll('#content .tr')].some(e=>e.textContent===${JSON.stringify(tr(must[0]))})`, 5000, `${name}: Überschrift übersetzt`);
    t = await js(A, trs);
    const miss = must.filter((m) => !t.includes(tr(m)));
    if (name === 'Arbeitsauftrag') check(t.includes(tr('Ich bin fertig')), `Knopf „Ich bin fertig“ ohne Übersetzung: ${JSON.stringify(t)}`);
    check(!miss.length, `${name}: ohne Übersetzung bleiben ${JSON.stringify(miss)} – vorhanden: ${JSON.stringify(t)}`);
    check(!t.some((x) => never.some((n) => x === tr(n))), `${name}: Lösungswörter übersetzt: ${JSON.stringify(t)}`);
    check(new Set(t).size === t.length || name === 'Reihenfolge', `${name}: Übersetzung doppelt eingesetzt: ${JSON.stringify(t)}`);
    const o = await js(A, over), ob = await js(B, over);
    check(o.x <= 1 && ob.x <= 1, `${name}: zu breit (Tablet ${o.x}px, Handy ${ob.x}px)`);
    await sleep(350); await shot(A, `t06-${name.toLowerCase()}`); await shot(B, `t06-${name.toLowerCase()}-handy`);
  }
  // Lückentext bleibt bedienbar: Wortkasten unverändert
  // zurück zu Deutsch; die Wahl übersteht das Neuladen
  await A.loadURL(`${base}/`);
  await waitFor(A, `document.querySelectorAll('#content .tr').length >= 2 && document.querySelector('.langbtn.on')`, 8000, 'gewählte Sprache nach dem Neuladen');
  await mustClick(A, '.langbtn', 'Sprache wählen');
  await mustClick(A, '.langlist [data-lang=""]', 'Deutsch');
  await waitFor(A, `document.querySelectorAll('#content .tr').length === 0 && !document.querySelector('.langbtn.on')`, 4000, 'zurück zu Deutsch');
  // Einfache Sprache: der einfache Text ersetzt den ursprünglichen (nichts steht doppelt)
  await mustClick(A, '.langbtn', 'Sprache wählen');
  check((await js(A, `[...document.querySelectorAll('.langlist [data-lang]')].map(b=>b.textContent).slice(0,2).join('|')`)) === 'Deutsch|Einfache Sprache', 'Einfache Sprache steht in der Auswahl nicht gleich nach Deutsch');
  await mustClick(A, '.langlist [data-lang="de-simple"]', 'Einfache Sprache');
  await waitFor(A, `!!document.querySelector('#content [data-trorig]')`, 4000, 'einfacher Text am Gerät');
  const sp = await js(A, `({ tr: document.querySelectorAll('#content .tr').length, repl: [...document.querySelectorAll('#content [data-trorig]')].map(e=>e.textContent), text: document.getElementById('content').textContent, btn: document.querySelector('.langbtn').textContent.trim() })`);
  check(sp.tr === 0 && sp.repl.includes(simple('Öffne die Seite und lies den ersten Absatz.')) && !/Öffne die Seite und lies den ersten Absatz\./.test(sp.text) && /Notiere zwei Fakten\./.test(sp.text) && sp.btn === 'Einfache Sprache', `Einfache Sprache am Gerät: ${JSON.stringify(sp)}`);
  await sleep(400); await shot(A, 't07-einfache-sprache');
  // Folie ohne Aufgabe (Info): Geräte mit gewählter Sprache bekommen sie trotzdem – alle anderen sehen „Schau nach vorne“
  for (let i = 0; i < LESSON.slides.length - 1; i++) { await mustClick(host, '[data-action="prev"]', 'Zurück'); await sleep(250); }
  await waitFor(B, `!document.querySelector('.lookup') && [...document.querySelectorAll('#content .tr')].length >= 3 && /Wasser ist immer unterwegs/.test(document.getElementById('content').textContent)`, 5000, 'Info-Folie mit Übersetzung am Handy (Arabisch)');
  const ib = await js(B, over);
  check(ib.x <= 1, `Info-Folie am Handy zu breit (${ib.x}px)`);
  await waitFor(A, `!document.querySelector('.lookup') && /Wasser ist immer unterwegs/.test(document.getElementById('content').textContent)`, 5000, 'Info-Folie am Tablet (Einfache Sprache)');
  await sleep(400); await shot(B, 't08-info-arabisch-handy'); await shot(A, 't08-info-einfach');
  await mustClick(A, '.langbtn', 'Sprache wählen');
  await mustClick(A, '.langlist [data-lang=""]', 'Deutsch');
  await waitFor(A, `!!document.querySelector('.lookup')`, 4000, '„Schau nach vorne“ ohne gewählte Sprache');
  await mustClick(A, '.langbtn', 'Sprache wählen');
  await mustClick(A, '.langlist [data-lang="tr"]', 'Türkçe');
  await waitFor(A, `!document.querySelector('.lookup') && [...document.querySelectorAll('#content .tr')].some(e=>e.textContent===${JSON.stringify(tr('Wasser ist immer unterwegs'))})`, 4000, 'Info-Folie erscheint nach der Sprachwahl');
  // der Beamer bleibt deutsch
  check(!(await js(host, `!!document.querySelector('#content .tr, #content [data-trorig]')`)), 'Beamer zeigt Übersetzungen');
  finish(srv);
}
app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
