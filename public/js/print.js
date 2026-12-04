// Druckseite für den PDF-Export (nur Lehrkraft): zeichnet jede Folie in einem eigenen iframe mit der Editor-Vorschau,
// weil Layout, Designs und fit() genau eine Folie pro Dokument erwarten. Electron druckt die Seite dann mit printToPDF.
// Parameter: lesson, variant (blank|solution|results), state, format (slides|handout), notes=1, light=1
import { api } from './core/api.js';
import { TYPES } from '/shared/types/index.js';
import { scaleBefore } from '/shared/types/live.js';

const q = new URLSearchParams(location.search);
const O = {
  lesson: q.get('lesson') || '',
  variant: ['solution', 'results'].includes(q.get('variant')) ? q.get('variant') : 'blank',
  state: q.get('state') || '',
  format: q.get('format') === 'handout' ? 'handout' : 'slides',
  notes: q.get('notes') === '1',
  light: q.get('light') === '1',
};
// Themenserie statt Lektion: die Planung als Tabelle (planMain)
const SERIES = q.get('series') || '';
// Planung als Tabelle (A4 quer) – in der Abfolge, mit Inhalten, Umfang und Platz für Datum und Notizen.
// ?series=…&plan=1: die Themen einer Themenserie · ?yearplan=…: der ganze Jahresplan, Serie für Serie (mit Zeitraum)
const YEAR = q.get('yearplan') || '';
async function planMain() {
  if (!/^[\w-]{1,80}$/.test(YEAR || SERIES)) throw new Error(YEAR ? 'Jahresplan fehlt.' : 'Themenserie fehlt.');
  const [{ orderedCards, rowLabel }, { COLORS }, list] = await Promise.all([import('/shared/series.js'), import('/shared/palette.js'), api('/lessons')]);
  const meta = Object.fromEntries(list.map((l) => [l.id, l]));
  const plan = YEAR ? await api(`/plans/${YEAR}`) : null;
  // Gruppen: je Themenserie ihre Karten in Reihenfolge
  const groups = [];
  for (const it of plan ? plan.items : [{ series: SERIES }]) {
    let S = null; try { S = await api(`/series/${it.series}`); } catch { /* Serie fehlt */ }
    if (S) groups.push({ S, span: it.span || '', cards: orderedCards(S) });
  }
  if (!plan && !groups.length) throw new Error('Themenserie nicht gefunden.');
  const head0 = plan || groups[0].S, all = groups.flatMap((g) => g.cards);
  const full = {};
  await Promise.all(all.filter((c) => c.lesson && meta[c.lesson]).map(async (c) => { try { full[c.lesson] = await api(`/lessons/${c.lesson}`); } catch { /* fehlt */ } }));
  page.textContent = `@page{size:A4 landscape;margin:12mm 12mm 14mm;@bottom-right{content:counter(page) " / " counter(pages);font:9pt Inter,system-ui,sans-serif;color:#6b7280}@bottom-left{content:"Plenum · ${plan ? 'Jahresplan' : 'Themenserie'}";font:9pt Inter,system-ui,sans-serif;color:#9ca3af}}`;
  document.body.classList.remove('f-slides'); document.body.classList.add('f-plan');
  document.title = `${head0.title} – ${plan ? 'Jahresplanung' : 'Planung'}`;
  const nLessons = all.filter((c) => c.lesson && full[c.lesson]).length, nSlides = Object.values(full).reduce((n, L) => n + L.slides.length, 0);
  const head = el('div', 'phead'), left = el('div');
  left.append(el('div', 'pkick', plan ? 'Jahresplanung' : 'Themenserie · Planung'), el('h1', '', head0.title));
  if (head0.description) left.append(el('p', 'pdesc', head0.description));
  const right = el('div', 'pmeta');
  const size = `${plan ? `${groups.length} ${groups.length === 1 ? 'Themenserie' : 'Themenserien'}, ` : ''}${all.length} ${all.length === 1 ? 'Thema' : 'Themen'}${nLessons ? `, davon ${nLessons} mit Präsentation` : ''}`;
  [[head0.subject, 'Fach'], [head0.grade, 'Schulstufe'], [size, 'Umfang'], [nSlides ? `${nSlides} Folien` : '', 'Folien'], [new Date().toLocaleDateString('de-AT'), 'Stand']]
    .filter(([v]) => v).forEach(([v, l]) => { const r = el('div'); r.append(el('span', '', l), el('b', '', v)); right.append(r); });
  head.append(left, right);
  const table = el('table', 'ptable'), thead = el('thead'), hr = el('tr'), tbody = el('tbody');
  [['Nr.', 'c-nr'], ['Thema', 'c-topic'], ['Inhalte', 'c-content'], ['Umfang', 'c-size'], ['Zur Wahl', 'c-pre'], ['Datum', 'c-date'], ['Notizen', 'c-note']].forEach(([t, c]) => hr.append(el('th', c, t)));
  thead.append(hr); table.append(thead, tbody);
  // Zählung der Mitmach-Folien je Typ, z. B. „2 × Umfrage, 1 × Quiz“
  const interactive = (L) => { const n = {}; L.slides.forEach((s) => { const d = TYPES[s.type]; if (d && !d.passive) n[d.label] = (n[d.label] || 0) + 1; }); return Object.entries(n).map(([k, v]) => `${v} × ${k}`).join(', '); };
  groups.forEach((g, gi) => {
    const S = g.S, cards = g.cards, pre0 = plan ? `${gi + 1}.` : '', num = Object.fromEntries(cards.map((c) => [c.id, pre0 + rowLabel(c, cards)]));
    if (plan) { // Zwischenzeile je Themenserie: Nummer, Titel, Zeitraum
      const tr = el('tr', 'pgroup'), td = el('td'); td.colSpan = 7;
      td.append(el('b', '', `${gi + 1} · ${S.title}`));
      const sub = [g.span, `${cards.length} ${cards.length === 1 ? 'Thema' : 'Themen'}`].filter(Boolean).join(' · ');
      td.append(el('span', '', sub)); tr.append(td); tbody.append(tr);
    }
    cards.forEach((c) => {
      const L = c.lesson ? full[c.lesson] : null, m = c.lesson ? meta[c.lesson] : null, tr = el('tr', c.lesson ? (L ? '' : 'gone') : 'free');
      const col = COLORS[(m && m.card && m.card.color) || c.color || (c.lesson ? 'indigo' : 'slate')] || COLORS.indigo;
      const nr = el('td', 'c-nr'); const badge = el('span', 'pnr', num[c.id]); badge.style.background = col.c; nr.append(badge);
      const topic = el('td', 'c-topic'); topic.append(el('b', '', L ? L.title : c.title));
      const sub = L ? [L.subject !== head0.subject ? L.subject : '', L.grade !== head0.grade ? L.grade : ''].filter(Boolean).join(' · ') : 'Platzhalter – noch ohne Präsentation';
      if (sub) topic.append(el('small', '', sub));
      const content = el('td', 'c-content');
      if (L) {
        if (L.description) content.append(el('p', '', L.description));
        const secs = L.sections.filter((x) => L.slides.some((s) => s.section === x.id)).map((x) => x.name);
        if (secs.length > 1 || (secs.length === 1 && !L.description)) { const ul = el('ul'); secs.forEach((x) => ul.append(el('li', '', x))); content.append(ul); }
        if (c.scope && c.scope !== L.description) content.append(el('p', 'pscope', `Geplante Inhalte: ${c.scope}`));
      } else { if (c.note) content.append(el('p', '', c.note)); if (c.scope) content.append(el('p', 'pscope', `Inhalte: ${c.scope}`)); }
      const sz = el('td', 'c-size');
      if (L) { sz.append(el('b', '', `${L.slides.length} ${L.slides.length === 1 ? 'Folie' : 'Folien'}`)); const it = interactive(L); if (it) sz.append(el('small', '', it)); }
      const pre = el('td', 'c-pre'), other = cards.find((x) => x.row === c.row && x.id !== c.id); // zweites Thema an derselben Stelle
      pre.textContent = other ? `oder ${num[other.id]}` : '';
      tr.append(nr, topic, content, sz, pre, el('td', 'c-date'), el('td', 'c-note'));
      tbody.append(tr);
    });
  });
  pages.append(head, table);
  if (!all.length) pages.append(el('p', 'pempty', plan ? 'Dieser Jahresplan hat noch keine Themen.' : 'Diese Themenserie hat noch keine Karten.'));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  return { ok: true, slides: all.length, groups: groups.length, over: [], title: head0.title };
}

// Merkblatt für Schüler:innen: A5 hoch, zweimal nebeneinander auf A4 quer (mit Schnittlinie) – oder ein A4-Blatt.
// ?lesson=…&format=merkblatt&size=a5|a4&bw=1  bzw.  ?series=…&handouts=1 (alle Merkblätter einer Themenserie)
const MERK = q.get('format') === 'merkblatt' || q.get('handouts') === '1';
async function merkMain() {
  const [{ layoutHandout }, { draftHandout, hasHandout, worksheetOf, mixedOf }] = await Promise.all([import('./core/handoutview.js'), import('/shared/handout.js')]);
  const size = q.get('size') === 'a4' ? 'a4' : 'a5', bw = q.get('bw') === '1';
  // sheet=work: Arbeitsblatt (Aufgaben der Lektion zum Ausfüllen), sheet=solution: dasselbe ausgefüllt, sheet=mix: Merktexte und Aufgaben im Wechsel (mixsolution: ausgefüllt) – sonst das Merkblatt
  const WORK = ['work', 'solution'].includes(q.get('sheet')), MIX = ['mix', 'mixsolution'].includes(q.get('sheet')), solved = ['solution', 'mixsolution'].includes(q.get('sheet')), KIND = WORK ? (solved ? 'Arbeitsblatt mit Lösungen' : 'Arbeitsblatt') : MIX ? (solved ? 'Merkblatt mit Übungen – Lösungen' : 'Merkblatt mit Übungen') : 'Merkblatt';
  page.textContent = size === 'a4' ? '@page{size:A4 portrait;margin:0}' : '@page{size:A4 landscape;margin:0}';
  document.body.className = 'f-merk';
  // Lektionen: eine einzelne oder alle einer Serie in Unterrichts-Reihenfolge
  let jobs = [], title = '';
  if (SERIES) {
    if (!/^[\w-]{1,80}$/.test(SERIES)) throw new Error('Themenserie fehlt.');
    const [{ orderedCards, rowLabel }, S] = await Promise.all([import('/shared/series.js'), api(`/series/${SERIES}`)]);
    const cards = orderedCards(S);
    title = S.title;
    for (const [i, c] of cards.entries()) {
      if (!c.lesson) continue;
      let L = null; try { L = await api(`/lessons/${c.lesson}`); } catch { /* fehlt */ }
      const h = L ? (WORK ? worksheetOf(L) : hasHandout(L) ? (MIX ? mixedOf(L) : L.handout) : null) : null;
      if (h && h.blocks.length) jobs.push({ L, h, foot: `${S.title} · Thema ${rowLabel(c, cards)} von ${new Set(cards.map((x) => x.row)).size}` });
    }
    if (!jobs.length) throw new Error(WORK ? 'In dieser Themenserie enthält keine Lektion Aufgaben für ein Arbeitsblatt.' : 'In dieser Themenserie hat noch keine Lektion ein Merkblatt.');
  } else {
    if (!/^[\w-]{1,80}$/.test(O.lesson)) throw new Error('Lektion fehlt.');
    const L = await api(`/lessons/${O.lesson}`), h0 = WORK ? null : hasHandout(L) ? L.handout : draftHandout(L), h = WORK ? worksheetOf(L) : MIX ? mixedOf(L, h0, { draft: !hasHandout(L) }) : h0;
    if (!h.blocks.length) throw new Error(WORK ? 'Diese Lektion enthält keine Aufgaben für ein Arbeitsblatt (Lückentext, Zuordnen, Reihenfolge, Paare, Kurzantwort, Rätsel, Richtig/Falsch, Multiple Choice, Quiz oder offene Frage).' : 'Diese Lektion hat noch kein Merkblatt, und aus den Folien ließ sich kein Entwurf bilden.');
    let foot = '';
    try { const ss = await api(`/lessons/${L.id}/series`); if (ss[0]) { const c = await api(`/series/${ss[0].id}/context?lesson=${L.id}`); foot = `${c.title} · Thema ${c.index} von ${c.total}`; } } catch { /* ohne Serie */ }
    jobs = [{ L, h, foot }]; title = L.title;
  }
  document.title = `${title} – ${KIND}`;
  let sheets = 0, fitted = false; const long = [];
  const work = el('div');
  work.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
  document.body.append(work);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  for (const j of jobs) {
    const r = await layoutHandout(work, j.L, { handout: j.h, size, bw, foot: j.foot, solved, mediaUrl: (id) => `/media/${j.L.id}/${id}` });
    if (r.fitted) fitted = true;
    if (r.pages > 1) long.push(j.L.title);
    for (const sh of [...work.children]) {
      sheets++;
      if (size === 'a4') { const pg = el('div', 'mk-single'); pg.append(sh); pages.append(pg); }
      else { const pg = el('div', 'mk-a4page'); pg.append(sh, sh.cloneNode(true)); pages.append(pg); }
    }
  }
  work.remove();
  await Promise.all([...pages.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((res) => { im.onload = im.onerror = res; }))));
  return { ok: true, slides: sheets, over: [], title, merk: true, lessons: jobs.length, fitted, long };
}

// Tafelmodus: „Ergebnisse je Kind“. Die Daten (mit Namen) kommen nicht vom Dienst, sondern werden vom Hauptprozess
// direkt in diese Seite gegeben (window.plenumReport) – sie verlassen den Computer nicht.
const REPORT = q.get('report') === '1';
function renderReport(R) {
  const dev = R.mode === 'devices', WHO = dev ? 'Spitzname' : 'Kind'; // mit Geräten: je Spitzname; an der Tafel: je Kind der Klassenliste
  page.textContent = `@page{size:A4 portrait;margin:14mm 13mm 15mm;@bottom-right{content:counter(page) " / " counter(pages);font:9pt Inter,system-ui,sans-serif;color:#6b7280}@bottom-left{content:"Plenum · Ergebnisse je ${WHO} – enthält ${dev ? 'Spitznamen' : 'Namen'}";font:9pt Inter,system-ui,sans-serif;color:#9ca3af}}`;
  document.body.classList.remove('f-slides'); document.body.classList.add('f-report');
  document.title = `${R.title} – Ergebnisse je ${WHO}`;
  pages.innerHTML = '';
  const rows = Array.isArray(R.rows) ? R.rows : [], by = new Map();
  for (const n of R.students || []) by.set(n, []);
  for (const r of rows) { const k = r.child || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const names = [...by.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'de')), anon = by.get('') || [];
  const head = el('div', 'phead'), left = el('div');
  left.append(el('div', 'pkick', dev ? 'Mit Geräten · Ergebnisse je Spitzname' : 'An der Tafel · Ergebnisse je Kind'), el('h1', '', R.title || 'Lektion'));
  left.append(el('p', 'pdesc', dev ? 'Aufgaben mit richtig/falsch und Quizfragen, so wie sie auf den Geräten beantwortet wurden. Umfragen, Skalen, Wortwolken und offene Antworten sind keinem Spitznamen zugeordnet und stehen nicht in dieser Übersicht.' : 'Gezählt ist jeweils der erste Versuch an der Tafel. Wer nicht gezogen wurde, hat keine Einträge.'));
  const right = el('div', 'pmeta');
  [[R.className, dev ? 'Stand' : 'Klasse'], [R.date, 'Datum'], [String(rows.length), 'Antworten']].filter(([v]) => v).forEach(([v, l]) => { const d = el('div'); d.append(el('span', '', l), el('b', '', v)); right.append(d); });
  head.append(left, right); pages.append(head);
  // Übersicht
  const sum = el('table', 'ptable rsum'), sh = el('tr');
  [WHO, 'Antworten', 'richtig', 'falsch', 'Anteil richtig'].forEach((t) => sh.append(el('th', '', t)));
  const sth = el('thead'); sth.append(sh); const stb = el('tbody'); sum.append(sth, stb);
  const line = (name, list) => { const ok = list.filter((r) => r.right).length, tr = el('tr'); [name, String(list.length), String(ok), String(list.length - ok), list.length ? `${Math.round((ok / list.length) * 100)} %` : '–'].forEach((t, i) => tr.append(el('td', i ? 'num' : 'rname', t))); stb.append(tr); };
  names.forEach((n) => line(n, by.get(n)));
  if (anon.length) line('ohne Namen (niemand gezogen)', anon);
  pages.append(el('h2', 'rh', 'Übersicht'), sum);
  // Einzelheiten je Kind
  const detail = (name, list) => {
    if (!list.length) return;
    const box = el('div', 'rchild'), t = el('table', 'ptable'), hr = el('tr');
    ['Folie', 'Aufgabe', 'Antwort', ''].forEach((x, i) => hr.append(el('th', ['c-slide', 'c-task', 'c-ans', 'c-ok'][i], x)));
    const th = el('thead'); th.append(hr); const tb = el('tbody'); t.append(th, tb);
    list.forEach((r) => { const tr = el('tr'); const s = el('td', 'c-slide'); s.append(el('b', '', `${r.no}. ${r.slide}`), el('small', '', r.kind || '')); const ok = el('td', `c-ok ${r.right ? 'ok' : 'no'}`, r.right ? '✓ richtig' : '✗ falsch'); tr.append(s, el('td', 'c-task', r.task || ''), el('td', 'c-ans', r.answer || ''), ok); tb.append(tr); });
    const okN = list.filter((r) => r.right).length;
    box.append(el('h2', 'rh', `${name} · ${okN} von ${list.length} richtig`), t); pages.append(box);
  };
  names.forEach((n) => detail(n, by.get(n)));
  detail('Ohne Namen (niemand gezogen)', anon);
  return { ok: true, slides: rows.length, over: [], title: R.title };
}
if (REPORT) window.plenumReport = async (R) => { const r = renderReport(R || {}); if (document.fonts && document.fonts.ready) await document.fonts.ready; return r; };

const VARIANT = { blank: '', solution: 'mit Lösungen', results: 'mit Ergebnissen' };
const pages = document.getElementById('pages');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// Seitenformat: @page lässt sich nicht per Klasse umschalten, deshalb als eigene Regel
const page = document.createElement('style');
page.textContent = O.format === 'handout'
  ? '@page{size:A4 portrait;margin:12mm 12mm 14mm;@bottom-center{content:counter(page) " / " counter(pages);font:9pt Inter,system-ui,sans-serif;color:#6b7280}}'
  : '@page{size:1280px 720px;margin:0}';
document.head.appendChild(page);
document.body.classList.add(`f-${O.format}`);

// Eine Folie zeichnen: iframe laden, Daten schicken, auf „fertig“ warten
function drawSlide(frame, msg) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { removeEventListener('message', onMsg); reject(new Error(`Folie „${msg.title}“ wurde nicht fertig gezeichnet.`)); }, 30000);
    function onMsg(e) {
      if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data) return;
      if (e.data.type === 'preview-ready') frame.contentWindow.postMessage(msg.data, location.origin);
      else if (e.data.type === 'printed') { clearTimeout(timer); removeEventListener('message', onMsg); resolve(e.data); }
    }
    addEventListener('message', onMsg);
    frame.src = '/preview?print=1';
  });
}

async function main() {
  if (!/^[\w-]{1,80}$/.test(O.lesson)) throw new Error('Lektion fehlt.');
  const L = await api(`/lessons/${O.lesson}`);
  const R = O.variant === 'results' ? await api(`/lessons/${O.lesson}/results/${encodeURIComponent(O.state || '_auto')}`) : null;
  const lean = { ...L, media: undefined }; // eigene Bilder lädt die Vorschau im Druck über /media/…
  // Rangliste nur mit echten Punkten (laufende Präsentation) – Spitznamen stehen in keinem gespeicherten Stand
  const slides = L.slides.filter((s) => s.type !== 'leaderboard' || (R && R.aggs[s.id] && (R.aggs[s.id].ranking || []).length));
  document.title = `${L.title}${VARIANT[O.variant] ? ` – ${VARIANT[O.variant]}` : ''}`;

  const jobs = [];
  if (O.format === 'handout') {
    const head = el('div', 'hhead'), left = el('div');
    left.append(el('h1', '', L.title), el('div', 'hsub', [L.subject, L.grade, VARIANT[O.variant]].filter(Boolean).join(' · ')));
    head.append(left, el('div', 'hmeta', R ? `${R.name || 'Stand'} · ${new Date(R.savedAt || Date.now()).toLocaleDateString('de-AT')}` : new Date().toLocaleDateString('de-AT')));
    pages.append(head);
  }
  for (const s of slides) {
    const frame = el('iframe'); frame.setAttribute('title', s.title); frame.setAttribute('scrolling', 'no');
    if (O.format === 'handout') {
      const row = el('div', 'hrow'), thumb = el('div', 'thumb'), side = el('div', 'hside');
      thumb.append(frame);
      side.append(el('div', 'hnum', `${L.slides.indexOf(s) + 1} · ${TYPES[s.type] ? TYPES[s.type].label : s.type}`), el('div', 'htitle', s.title));
      if (O.notes && s.notes) { const n = el('div', 'hnotes'); n.append(el('b', '', 'Notizen'), document.createTextNode(s.notes)); side.append(n); }
      side.append(el('div', 'hlines'));
      row.append(thumb, side); pages.append(row);
    } else { const pg = el('div', 'pg'); pg.append(frame); pages.append(pg); }
    const agg = R && !(R.changed || []).includes(s.id) ? R.aggs[s.id] ?? null : null;
    // Skala: Auswertung der früheren Folie mit denselben Aussagen für den Vorher/Nachher-Vergleich
    const sb = R && s.type === 'scale' ? scaleBefore(L, s) : null, before = sb && R.aggs[sb.slideId] && !(R.changed || []).includes(sb.slideId) ? { [sb.slideId]: R.aggs[sb.slideId] } : null;
    jobs.push({ frame, title: s.title, data: { type: 'render', lesson: lean, slideId: s.id, mode: 'host', demo: false, joinUrl: '',
      print: { variant: O.variant, agg, before, online: R ? R.online || 0 : 0, date: R ? R.savedAt || null : null, theme: O.light ? 'clean' : null } } });
  }
  // höchstens vier Folien gleichzeitig im Aufbau
  let next = 0; const over = [];
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => {
    while (next < jobs.length) { const j = jobs[next++]; const r = await drawSlide(j.frame, j); if (r.over > 2) over.push(j.title); }
  }));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  return { ok: true, slides: slides.length, over, title: L.title };
}

window.printReady = REPORT ? Promise.resolve({ ok: true, report: true }) : (MERK ? merkMain() : SERIES || YEAR ? planMain() : main()).catch((e) => {
  pages.innerHTML = ''; pages.append(el('div', 'perr', `Das PDF konnte nicht vorbereitet werden: ${e.message || e}`));
  return { ok: false, error: String(e.message || e) };
});
