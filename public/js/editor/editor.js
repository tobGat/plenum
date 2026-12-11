// Lektions-Editor: Folienliste (Ziehen oder Pfeile), Formular aus den Feld-Definitionen der Typen,
// Live-Vorschau (Beamer/Handy, optional mit Beispielantworten), automatisches Speichern, Rückgängig/Wiederholen.
// Der lokale Stand ist maßgeblich; der Server normalisiert beim Speichern, ohne das Formular zu überschreiben.
import { html, raw, delegate, toast } from '../core/dom.js';
import { ic, logo } from '../core/icons.js';
import { gradeOptions } from '../core/grades.js';
import { overlay, closeOv, ask, askKeep } from '../core/overlay.js';
import { colorOf, gfxHtml, iconGfx, isPhoto } from '../core/parts.js';
import { TYPES, TYPE_LIST, GROUPS } from '/shared/types/index.js';
import { LESSON_FIELDS, MAX_SLIDES, THEMES, GRAPHIC_POS, GRAPHIC_SIZES, MEDIA_MAX_CHARS, CARD_IMAGE_MAX, checkSlide, newSlide, slideTodo } from '/shared/schema.js';
import { LIBRARY, libSvg } from '/shared/graphics.js';
import { COLORS, COLOR_NAMES, ICON_NAMES } from '/shared/palette.js';
import { CHART_TYPES } from '/shared/fields.js';
import { newId, toNum, clone, hash } from '/shared/util.js';
import { HANDOUT_KINDS, HANDOUT_MAX_BLOCKS, HANDOUT_MAX_ITEMS, draftHandout, handoutMedia } from '/shared/handout.js';
import { layoutHandout } from '../core/handoutview.js';

export const MERK_WISH = 'Merkblatt für die Schüler:innen erstellen (Feld „handout“): das Wichtigste der Stunde in ihrer Sprache, mit Merksatz – die Folien bleiben unverändert';

const CHART_LABEL = { bar: ['Säulen', 'bars'], hbar: ['Balken', 'hbars'], pie: ['Kreis', 'pie'], line: ['Linie', 'line'] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const numStr = (v) => (Number.isFinite(v) ? String(v).replace('.', ',') : '');
// Kurzbeschreibungen für Lehrkräfte (die ausführliche desc der Typen ist für den KI-Prompt formuliert)
const SHORT = {
  title: 'Großer Einstieg mit Untertitel und Themen-Kacheln, die zu den Abschnitten springen.',
  info: 'Erklärung in bis zu sechs Karten, optional mit Diagramm. Zeilen werden zu Aufzählungspunkten; Karten namens „Merke“ werden hervorgehoben.',
  lab: 'Diagramm zum Verstellen – y-Achse (auch als genaue Zahl), Zeitraum, einzelne Werte, Säulen oder Linie, Farbe und Form: zeigt, wie Darstellungen täuschen können. Die Kinder stellen es am eigenen Gerät ein, geben ihm eine Schlagzeile und geben es ab; vorne erscheinen die Abgaben anonym als Galerie.',
  summary: 'Überblick in Kacheln zum Abschluss.',
  sources: 'Liste der verwendeten Quellen mit Links.',
  mc: 'Eine oder mehrere richtige Antworten; die Klasse bekommt sofort Rückmeldung, vorne gibt es eine Auswertung.',
  truefalse: 'Aussagen als richtig oder falsch beurteilen – auch mit eigenen Knopf-Beschriftungen.',
  sort: 'Begriffe in 2–4 Kategorien einordnen; die App mischt sie für die Klasse.',
  order: 'Schritte oder Ereignisse in die richtige Reihenfolge bringen – als Liste oder als Zeitstrahl mit Jahreszahlen; die App mischt sie für die Klasse.',
  match: 'Paare verbinden, die zusammengehören – z. B. Begriff und Erklärung.',
  short: 'Frage mit einer kurzen, eindeutigen Antwort zum Eintippen (Wort, Zahl, Ergebnis).',
  puzzle: 'Kreuzworträtsel oder Wortsuche aus den Fachbegriffen der Stunde – Plenum baut das Gitter selbst.',
  gap: 'Lückentext mit [[Lösung]] oder [[Lösung|Alternative]]; die Lücken werden vorne aufgedeckt.',
  task: 'Auftrag fürs Heft oder Buch; die Klasse meldet „Ich bin fertig“. Auf Wunsch mit Timer am Beamer und auf den Geräten.',
  web: 'Die Klasse arbeitet auf einer Website (z. B. Scratch): Die Geräte zeigen den Auftrag und öffnen die Seite – in einem neuen Tab oder direkt in der Folie.',
  video: 'Verlinktes Video am Beamer mit Beobachtungsaufträgen auf den Geräten der Klasse.',
  label: 'Ein Bild mit nummerierten Punkten: Die Klasse ordnet jedem Punkt den richtigen Begriff zu. Bild wählen, Punkte an ihre Stelle ziehen.',
  ask: 'Die Klasse stellt Fragen und unterstützt die Fragen der anderen; vorne stehen die wichtigsten oben – erst nach deiner Freigabe.',
  rank: 'Die Klasse bringt Möglichkeiten in ihre Reihenfolge; vorne entsteht die Rangfolge der Klasse – ohne Richtig oder Falsch.',
  poll: 'Abstimmung als Live-Diagramm – mit Vergleichswerten oder als Split-Experiment (zwei Fassungen der Frage).',
  scale: 'Aussagen auf einer Skala bewerten; vorne Mittelwert und Verteilung.',
  wordcloud: 'Begriffe der Klasse als animierte Wortwolke.',
  open: 'Freitext-Antworten als Karten, standardmäßig erst nach Freigabe sichtbar.',
  quiz: 'Quizfrage auf Zeit: schnelle richtige Antworten bringen mehr Punkte.',
  leaderboard: 'Punktestand aller bisherigen Quizfragen.',
};
const shortOf = (t) => SHORT[t.type] || String(t.desc || '').split(/(?<=[.!?])\s(?=[A-ZÄÖÜ])/)[0];
const stripPrefix = (t) => String(t).replace(/^[^:]{1,40}:\s*/, '');

// Pfade wie „options.2.text“
const keys = (p) => String(p).split('.').filter((x) => x !== '').map((k) => (/^\d+$/.test(k) ? +k : k));
const getAt = (obj, p) => keys(p).reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setAt(obj, p, v) {
  const ks = keys(p);
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = typeof ks[i + 1] === 'number' ? [] : {}; o = o[ks[i]]; }
  if (v === undefined) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
}

// leere Werte für neue Listeneinträge
function blank(f) {
  if (f.kind === 'objlist') return Object.fromEntries(f.fields.map((x) => [x.key, blankValue(x)]));
  if (f.kind === 'choices') return { text: '', correct: false };
  if (f.kind === 'pins') return { text: '', x: 50, y: 50 };
  return '';
}
function blankValue(f) {
  if (f.kind === 'bool') return !!f.default;
  if (f.kind === 'int') return f.default ?? f.min ?? 0;
  if (f.kind === 'select') return f.default ?? f.options[0].value;
  if (f.kind === 'strlist' || f.kind === 'objlist' || f.kind === 'choices' || f.kind === 'pins') return Array.from({ length: f.min || 0 }, () => blank(f));
  return f.default ?? '';
}
const newChart = () => ({ type: 'bar', title: '', labels: ['A', 'B', 'C'], series: [{ name: 'Werte', values: [3, 5, 2] }], unit: '', source: '' });

// fresh: eben neu angelegt – wird die Lektion ohne jede Änderung geschlossen, fragt der Editor, ob sie gespeichert oder verworfen werden soll
export function createEditor({ root, api, socket, info, lessonId, onClose, onPresent, seriesId = '', fresh = false }) {
  let touched = false;
  let L = null, sel = 'lesson', mode = 'host', demoOn = false;
  let dirty = false, saving = false, again = false, saveTimer = null, saveErr = '';
  let presenting = info.presenting === lessonId;
  const undoStack = [], redoStack = [];
  let mediaRev = 0, sentMediaRev = -1;
  let snapKey = '', snapAt = 0, checks = {}, checkTimer = null, pvTimer = null, pvReady = false, dragId = null, alive = true;
  const FDEF = new Map();

  root.innerHTML = String(html`<div id="app" class="editor">
    <header class="libhead edhead">
      <button class="hbtn" data-action="back" title="Zur Bibliothek">${ic('arrowl')}<span>Bibliothek</span></button>
      <div class="brand">${raw(logo())}<span class="chap" id="etitle"></span></div>
      <span class="savestate" id="savestate" role="status"></span>
      <div class="hspace"></div>
      <button class="hbtn" data-action="undo" id="bundo" title="Rückgängig (Strg+Z)" aria-label="Rückgängig">${ic('undo')}</button>
      <button class="hbtn flipx" data-action="redo" id="bredo" title="Wiederholen (Strg+Y)" aria-label="Wiederholen">${ic('undo')}</button>
      <button class="hbtn" data-action="aiRevise" title="Lektion von einer KI überarbeiten lassen">${ic('sparkles')}<span>Mit KI überarbeiten</span></button>
      <button class="hbtn" data-action="translate" id="btr" title="Übersetzungen für Kinder vorbereiten, die Deutsch erst lernen">${ic('globe')}<span>Übersetzen</span></button>
      <button class="hbtn" data-action="pdf" title="Folien als PDF exportieren – nur die Fragen, mit Lösungen oder mit Ergebnissen">${ic('file')}<span>PDF</span></button>
      <button class="hbtn hprimary" data-action="present">${ic('play')}<span>Präsentieren</span></button>
    </header>
    <div id="edbanner"></div>
    <div class="edgrid">
      <aside class="edlist" id="edlist" aria-label="Folien"></aside>
      <section class="edstage" aria-label="Vorschau">
        <div class="pvbar"><label class="pvtheme">${ic('star')}<span>Design</span><select class="field" id="pvTheme" aria-label="Design der Präsentation">${THEMES.map((x) => html`<option value="${x.value}">${x.label}</option>`)}</select></label><div class="segctl"><button data-action="pvMode" data-v="host" class="on">${ic('monitor')}Beamer</button><button data-action="pvMode" data-v="student">${ic('phone')}Handy</button></div>
          <button class="tgl" data-action="pvDemo" id="pvdemo" title="Auswertungen mit erfundenen Beispielantworten zeigen"><i></i>Beispielantworten</button></div>
        <div class="mkstat" id="mkstat" role="status"></div>
        <div class="pvwrap" id="pvwrap"><div class="pvbox" id="pvbox"><iframe id="pv" src="/preview" title="Vorschau der Folie"></iframe></div><div class="mkpv" id="mkpv"><div class="mkpv-in" id="mkpvIn"></div></div></div>
      </section>
      <section class="edform" id="edform" aria-label="Folie bearbeiten"></section>
    </div></div>`);
  const $ = (id) => document.getElementById(id);
  const list = $('edlist'), form = $('edform'), pv = $('pv');
  $('pvTheme').addEventListener('change', (e) => setTheme(e.target.value));

  const cur = () => (sel === 'lesson' ? null : L.slides.find((s) => s.id === sel) || null);
  const formRoot = () => (sel === 'lesson' ? L : sel === 'handout' ? L.handout || null : cur());
  const idx = (id) => L.slides.findIndex((s) => s.id === id);
  const secOf = (s) => L.sections.find((x) => x.id === s.section) || L.sections[0];

  // ---------- Speichern ----------
  function setSave() {
    const el = $('savestate');
    if (!el) return;
    el.className = 'savestate' + (saveErr ? ' err' : '');
    el.innerHTML = String(saveErr ? html`${ic('alert')}Nicht gespeichert – ${saveErr}` : dirty || saving ? html`<span class="dotspin"></span>Speichert …` : html`${ic('check')}Gespeichert`);
  }
  async function save() {
    if (!L) return;
    if (saving) { again = true; return; }
    clearTimeout(saveTimer);
    saving = true; dirty = false; setSave();
    try {
      const r = await api(`/lessons/${L.id}`, { method: 'PUT', body: L });
      saveErr = '';
      if (r.presenting !== presenting) { presenting = r.presenting; banner(); }
    } catch (e) { dirty = true; saveErr = e.message || 'Fehler'; clearTimeout(saveTimer); if (alive) saveTimer = setTimeout(save, 4000); } // nach dem Schließen nicht weiter versuchen
    saving = false;
    if (again) { again = false; return save(); }
    setSave();
  }
  window.plenumFlush = flush; // das Hauptfenster wartet beim Schließen darauf (main.js)
  async function flush() {
    clearTimeout(saveTimer);
    for (let i = 0; i < 100 && saving; i++) await sleep(50);
    if (dirty) await save();
  }

  // ---------- Rückgängig ----------
  const snapText = () => JSON.stringify({ L: { ...L, media: undefined }, sel });
  function snap(key = '') {
    const now = Date.now();
    if (key && key === snapKey && now - snapAt < 1500) { snapAt = now; return; }
    undoStack.push(snapText());
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0; snapKey = key; snapAt = now;
    undoButtons();
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snapText());
    const st = JSON.parse(from.pop());
    const media = L.media;
    L = st.L; if (media) L.media = media; sel = st.sel === 'lesson' || st.sel === 'handout' || L.slides.some((s) => s.id === st.sel) ? st.sel : L.slides[0].id;
    snapKey = '';
    renderAll();
    changed(true);
  }
  function undoButtons() { const u = $('bundo'), r = $('bredo'); if (u) u.disabled = !undoStack.length; if (r) r.disabled = !redoStack.length; }

  // ---------- Änderungen ----------
  function changed(structural = false) {
    dirty = true; touched = true; setSave();
    clearTimeout(saveTimer); saveTimer = setTimeout(save, 800);
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => { runChecks(); renderList(); renderIssues(); }, structural ? 0 : 350);
    preview(structural ? 0 : 120);
    $('etitle').textContent = L.title;
  }
  function runChecks() {
    checks = {};
    for (const s of L.slides) {
      try { const r = checkSlide(s); if (r.errors.length || r.repairs.length) checks[s.id] = r; } catch (e) { checks[s.id] = { errors: [String(e.message || e)], repairs: [] }; }
    }
  }

  // ---------- Vorschau ----------
  function preview(delay = 0) {
    clearTimeout(pvTimer);
    const stage = document.querySelector('.edstage');
    if (stage) stage.classList.toggle('merkmode', sel === 'handout');
    pvTimer = setTimeout(() => {
      if (sel === 'handout') { if (L) previewHandout(); return; }
      if (!pvReady || !L || !pv.contentWindow) return;
      const sid = sel === 'lesson' ? L.slides[0].id : sel;
      const joinUrl = (info.urls && info.urls[0] && info.urls[0].url) || 'http://192.168.0.10:3080';
      const msg = { type: 'render', lesson: { ...L, media: undefined }, slideId: sid, mode, demo: demoOn, joinUrl, mediaRev };
      if (sentMediaRev !== mediaRev) { msg.media = L.media || {}; sentMediaRev = mediaRev; }
      pv.contentWindow.postMessage(msg, location.origin);
    }, delay);
  }
  function layoutPreview() {
    const wrap = $('pvwrap'), box = $('pvbox');
    if (!wrap) return;
    const W = mode === 'host' ? 1280 : 390, H = mode === 'host' ? 720 : 780;
    const k = Math.min((wrap.clientWidth - 8) / W, (wrap.clientHeight - 8) / H, 1);
    pv.style.width = W + 'px'; pv.style.height = H + 'px'; pv.style.transform = `scale(${k})`;
    box.style.width = Math.round(W * k) + 'px'; box.style.height = Math.round(H * k) + 'px';
    box.classList.toggle('phone', mode === 'student');
  }
  const onMsg = (e) => { if (e.source === pv.contentWindow && e.data && e.data.type === 'preview-ready') { pvReady = true; sentMediaRev = -1; preview(); } };
  window.addEventListener('message', onMsg);
  const ro = new ResizeObserver(() => { layoutPreview(); if (sel === 'handout' && L) preview(60); });
  ro.observe($('pvwrap'));

  // ---------- Folienliste ----------
  function renderList() {
    if (!L) return;
    let last = null;
    const rows = [];
    L.slides.forEach((s, i) => {
      const sec = secOf(s);
      if (sec.id !== last) {
        last = sec.id;
        rows.push(html`<div class="esec click" data-action="selLesson" title="Abschnitt bearbeiten" data-sec="${sec.id}" style="--sc:${colorOf(sec.color).c}"><i></i><span>${sec.name}</span></div>`);
      }
      const def = TYPES[s.type], on = s.id === sel, ck = checks[s.id], todo = slideTodo(s);
      rows.push(html`<div class="eslide${on ? ' on' : ''}${todo ? ' todo' : ''}" draggable="true" data-action="sel" data-id="${s.id}" role="button" tabindex="0" aria-current="${on ? 'true' : 'false'}" style="--sc:${colorOf(sec.color).c}">
        <span class="en">${i + 1}</span><span class="eic" title="${def.label}">${ic(def.icon)}</span><span class="et">${s.title || def.label}</span>
        ${todo ? html`<span class="etodo" title="${todo}">${ic('alert')}offen</span>` : ''}
        ${ck && ck.errors.length ? html`<span class="ewarn" title="${ck.errors.map(stripPrefix).join(' · ')}">${ic('alert')}</span>` : ''}
        ${on ? html`<span class="emove"><button class="ib" data-action="up" title="Nach oben" aria-label="Folie nach oben" ${i === 0 && L.sections.indexOf(sec) === 0 ? 'disabled' : ''}>${ic('up')}</button><button class="ib" data-action="down" title="Nach unten" aria-label="Folie nach unten" ${i === L.slides.length - 1 && L.sections.indexOf(sec) === L.sections.length - 1 ? 'disabled' : ''}>${ic('down')}</button></span>` : ''}</div>`);
    });
    // leere Abschnitte als Ablageziel
    L.sections.filter((x) => !L.slides.some((s) => s.section === x.id)).forEach((sec) => rows.push(html`<div class="esec empty click" data-action="selLesson" title="Abschnitt bearbeiten" data-sec="${sec.id}" style="--sc:${colorOf(sec.color).c}"><i></i><span>${sec.name}</span><small>leer</small></div>`));
    list.innerHTML = String(html`<button class="eitem${sel === 'lesson' ? ' on' : ''}" data-action="selLesson">${ic('book')}<span><b>Lektion &amp; Abschnitte</b><small>${L.slides.length} Folien · ${L.sections.length} Abschnitte</small></span></button>
      <button class="eitem emerk${sel === 'handout' ? ' on' : ''}" data-action="selHandout" title="Merkblatt für Schüler:innen zum Einkleben ins Heft">${ic('notebook')}<span><b>Merkblatt</b><small>${L.handout ? `${L.handout.blocks.length} ${L.handout.blocks.length === 1 ? 'Block' : 'Blöcke'} · für die Schüler:innen` : 'noch keines – für die Schüler:innen'}</small></span></button>
      ${L.slides.some((x) => slideTodo(x)) ? html`<button class="etodobar" data-action="sel" data-id="${L.slides.find((x) => slideTodo(x)).id}" title="Zur ersten unvollständigen Folie">${ic('alert')}<span><b>${L.slides.filter((x) => slideTodo(x)).length === 1 ? '1 Folie ist' : `${L.slides.filter((x) => slideTodo(x)).length} Folien sind`} noch unvollständig</b><small>antippen, um hinzuspringen</small></span></button>` : ''}
      <div class="eslides">${rows}</div>
      <div class="edadd"><button class="btn primary addslide" data-action="add" ${L.slides.length >= MAX_SLIDES ? 'disabled' : ''}>${ic('plus')}Folie hinzufügen</button>
      <button class="btn addslide addsec" data-action="secNew" title="Abschnitte gliedern die Lektion und erscheinen als Reiter in der Präsentation">${ic('plus')}Abschnitt hinzufügen</button></div>`);
    const on = list.querySelector('.eslide.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }

  function select(id) {
    if (id === sel) return;
    sel = id; snapKey = '';
    renderList(); renderForm(true); preview();
  }

  function moveToSection(s, secId) {
    if (s.section === secId) return;
    L.slides.splice(idx(s.id), 1);
    s.section = secId;
    let at = -1;
    L.slides.forEach((x, i) => { if (x.section === secId) at = i + 1; });
    if (at < 0) { // leerer Abschnitt: vor dem ersten Folienblock eines späteren Abschnitts einordnen
      const order = L.sections.map((x) => x.id), mine = order.indexOf(secId);
      at = L.slides.findIndex((x) => order.indexOf(x.section) > mine);
      if (at < 0) at = L.slides.length;
    }
    L.slides.splice(at, 0, s);
  }
  function step(dir) {
    const s = cur(); if (!s) return;
    const i = idx(s.id), nb = L.slides[i + dir];
    // am Rand des eigenen Abschnitts geht es in den Nachbarabschnitt – auch wenn der noch leer ist
    const order = L.sections.map((x) => x.id), adj = order[order.indexOf(s.section) + dir], edge = !nb || nb.section !== s.section;
    if (edge && !adj) return;
    snap();
    if (edge) { if (nb && nb.section === adj) s.section = adj; else moveToSection(s, adj); }
    else { L.slides[i] = nb; L.slides[i + dir] = s; }
    renderList(); renderForm(); changed(true);
    const b = list.querySelector(`.eslide.on [data-action="${dir < 0 ? 'up' : 'down'}"]`);
    if (b && !b.disabled) b.focus();
  }

  // Ziehen und Ablegen
  function clearDrop() { list.querySelectorAll('.drop-before,.drop-after,.drop-into').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'drop-into')); }
  function dropTarget(e) {
    const row = e.target.closest('.eslide'), head = e.target.closest('.esec');
    if (row && row.dataset.id !== dragId) { const r = row.getBoundingClientRect(); return { row, after: e.clientY > r.top + r.height / 2 }; }
    if (head) return { head };
    return null;
  }
  const onDragStart = (e) => { const row = e.target.closest('.eslide'); if (!row) return; dragId = row.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); row.classList.add('dragging'); };
  const onDragOver = (e) => {
    if (!dragId) return;
    const t = dropTarget(e); if (!t) return;
    e.preventDefault(); clearDrop();
    if (t.row) t.row.classList.add(t.after ? 'drop-after' : 'drop-before'); else t.head.classList.add('drop-into');
  };
  const onDrop = (e) => {
    if (!dragId) return;
    e.preventDefault();
    const t = dropTarget(e), s = L.slides.find((x) => x.id === dragId);
    clearDrop();
    if (!t || !s) return;
    snap();
    if (t.row) {
      const target = L.slides.find((x) => x.id === t.row.dataset.id);
      L.slides.splice(idx(s.id), 1);
      L.slides.splice(idx(target.id) + (t.after ? 1 : 0), 0, s);
      s.section = target.section;
    } else {
      const secId = t.head.dataset.sec;
      L.slides.splice(idx(s.id), 1);
      s.section = '';
      const first = L.slides.findIndex((x) => x.section === secId);
      if (first >= 0) { L.slides.splice(first, 0, s); s.section = secId; } else { L.slides.push(s); moveToSection(s, secId); }
    }
    dragId = null;
    sel = s.id;
    renderList(); renderForm(); changed(true);
  };
  const onDragEnd = () => { dragId = null; clearDrop(); list.querySelectorAll('.dragging').forEach((x) => x.classList.remove('dragging')); };
  list.addEventListener('dragstart', onDragStart);
  list.addEventListener('dragover', onDragOver);
  list.addEventListener('drop', onDrop);
  list.addEventListener('dragend', onDragEnd);
  list.addEventListener('keydown', (e) => { const row = e.target.closest('.eslide'); if (row && (e.key === 'Enter' || e.key === ' ') && e.target === row) { e.preventDefault(); select(row.dataset.id); } });

  // ---------- Formular ----------
  const counter = (f, v) => (f.max ? html`<small class="cnt">${String(v ?? '').length}/${f.max}</small>` : '');
  function fieldHtml(f, v, path) {
    FDEF.set(path, f);
    const lab = html`<span class="fl-l">${f.label}${f.required ? html`<i class="req" title="Pflichtfeld">*</i>` : ''}</span>`;
    switch (f.kind) {
      case 'text': if (path === 'grade') return html`<label class="fl">${lab}<select class="field" data-f="${path}" data-k="text">${gradeOptions(v)}</select></label>`; // Schulstufe der Lektion: Auswahl 1.–13.
        return html`<label class="fl">${lab}<span class="fin"><input class="field" data-f="${path}" data-k="text" value="${v ?? ''}" maxlength="${f.max || 500}">${counter(f, v)}</span></label>`;
      case 'textarea': return html`<label class="fl">${lab}<span class="fin"><textarea class="field" data-f="${path}" data-k="textarea" rows="2" maxlength="${f.max || 2000}">${v ?? ''}</textarea>${counter(f, v)}</span></label>`;
      case 'int': return html`<label class="fl fl-inline">${lab}<input class="field num" type="number" data-f="${path}" data-k="int" value="${v ?? f.default ?? ''}" min="${f.min ?? ''}" max="${f.max ?? ''}"></label>`;
      case 'bool': return html`<label class="fl fl-check"><input type="checkbox" data-f="${path}" data-k="bool" ${v ? 'checked' : ''}><span class="sw"></span><span>${f.label}</span></label>`;
      case 'select':
        if (f.key === 'icon') { const auto = f.options[0].value === '' && !v; return html`<div class="fl fl-inline"><span class="fl-l">${f.label}</span><button type="button" class="iconpick${auto ? ' auto' : ''}" data-action="pickIcon" data-f="${path}" title="Symbol wählen">${ic(auto ? 'sparkles' : v || f.default || 'star')}</button>${auto ? html`<small class="muted">automatisch – passend zum Text</small>` : ''}</div>`; }
        return html`<label class="fl">${lab}<select class="field" data-f="${path}" data-k="select">${f.options.map((o) => html`<option value="${o.value}" ${o.value === v ? 'selected' : ''}>${o.label}</option>`)}</select></label>`;
      case 'strlist': return listField(f, v || [], path, (x, p, i) => html`<input class="field" data-f="${p}" data-k="text" value="${x}" maxlength="${f.itemMax || 200}" aria-label="${f.label} ${i + 1}">`);
      case 'choices': return listField(f, v || [], path, (x, p, i) => html`<label class="corr" title="${f.correct === 'any' ? 'Als richtige Antwort markieren – es können mehrere richtig sein' : 'Als richtige Antwort markieren'}"><input type="${f.correct === 'any' ? 'checkbox' : 'radio'}" name="r-${path}" data-f="${path}" data-k="${f.correct === 'any' ? 'correctAny' : 'correct'}" data-i="${i}" ${x.correct ? 'checked' : ''} aria-label="Antwort ${i + 1} ist richtig"><span>${ic('check')}</span></label><input class="field" data-f="${p}.text" data-k="text" value="${x.text}" maxlength="${f.itemMax || 140}" placeholder="Antwort ${i + 1}">`);
      case 'objlist': return listField(f, v || [], path, (x, p) => html`<div class="objfields">${f.fields.map((sf) => fieldHtml(sf, x[sf.key], `${p}.${sf.key}`))}</div>`, true);
      case 'pins': { // Begriffe als Liste; ihre Punkte werden auf dem Bild der Folie verschoben
        const s = cur(), g = s && s.graphic, arr = v || [];
        const img = g && g.src ? html`<div class="pinedit" data-pins="${path}"><div class="lblbox">${g.src.startsWith('media:') ? html`<img src="${mediaUrl(g.src.slice(6))}" alt="" draggable="false">` : gfxHtml({ src: g.src }, mediaUrl)}
            ${arr.map((x, i) => html`<span class="lpin drag" data-pin="${i}" style="left:${x.x}%;top:${x.y}%" title="${x.text || `Punkt ${i + 1}`} – ziehen, um den Punkt zu setzen">${i + 1}</span>`)}</div></div>
            <p class="muted small pinhint">${ic('grip')}<span>Ziehe jeden Punkt an seine Stelle im Bild. Das Bild änderst du weiter unten bei „Bild“.</span></p>`
          : html`<div class="warn fissue">${ic('alert')}<div><b>Zuerst ein Bild wählen</b> – dann lassen sich die Punkte darauf setzen.</div></div><button type="button" class="btn small addrow" data-action="g:pick">${ic('plus')}Bild wählen</button>`;
        return html`${img}${listField(f, arr, path, (x, p, i) => html`<span class="pinnr">${i + 1}</span><input class="field" data-f="${p}.text" data-k="text" value="${x.text}" maxlength="${f.itemMax || 40}" placeholder="Begriff ${i + 1}" aria-label="Begriff ${i + 1}">`)}`;
      }
      case 'chart': return chartField(f, v, path);
      case 'numlist': return html`<label class="fl">${lab}<input class="field" data-f="${path}" data-k="numlist" value="${(v || []).map(numStr).join('; ')}" placeholder="z. B. 82; 76; 65"><small class="muted">Mit Strichpunkt trennen – je Antwort ein Wert, in derselben Reihenfolge.</small></label>`;
      default: return '';
    }
  }
  function listField(f, arr, path, item, block = false) {
    const n = arr.length, max = f.max || 99, addLabel = f.kind === 'choices' ? 'Antwort hinzufügen' : 'Hinzufügen';
    return html`<div class="fl flist"><span class="fl-l">${f.label}<small class="muted">${n}${f.max ? ` / ${f.max}` : ''}${f.kind === 'choices' ? (f.correct === 'any' ? ' · Haken = richtig (auch mehrere)' : ' · Haken = richtig') : ''}</small></span>
      ${arr.map((x, i) => html`<div class="litem${block ? ' block' : ''}">${item(x, `${path}.${i}`, i)}<span class="lbtns">
        <button type="button" class="ib" data-action="f:up" data-f="${path}" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Nach oben" aria-label="Nach oben">${ic('up')}</button>
        <button type="button" class="ib" data-action="f:down" data-f="${path}" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} title="Nach unten" aria-label="Nach unten">${ic('down')}</button>
        <button type="button" class="ib del" data-action="f:del" data-f="${path}" data-i="${i}" ${n <= (f.min || 0) ? 'disabled' : ''} title="Entfernen" aria-label="Entfernen">${ic('x')}</button></span></div>`)}
      ${n < max ? html`<button type="button" class="btn small addrow" data-action="f:add" data-f="${path}">${ic('plus')}${addLabel}</button>` : ''}</div>`;
  }
  function chartField(f, c, path) {
    FDEF.set(path, f);
    const s = cur(), labOnly = s && s.type === 'lab';
    if (!c) return html`<div class="fl"><span class="fl-l">${f.label}</span><button type="button" class="btn small" data-action="c:add" data-f="${path}">${ic('bars')}Diagramm hinzufügen</button></div>`;
    const types = labOnly ? ['bar'] : CHART_TYPES, single = labOnly || c.type === 'pie' || c.type === 'line';
    const series = single ? c.series.slice(0, 1) : c.series;
    return html`<div class="fl chartedit"><span class="fl-l">${f.label}${f.optional ? html`<button type="button" class="linkbtn" data-action="c:remove" data-f="${path}">${ic('trash')}entfernen</button>` : ''}</span>
      ${types.length > 1 ? html`<div class="segctl">${types.map((t) => html`<button type="button" class="${c.type === t ? 'on' : ''}" data-action="c:type" data-f="${path}" data-v="${t}">${ic(CHART_LABEL[t][1])}${CHART_LABEL[t][0]}</button>`)}</div>` : ''}
      <input class="field" data-f="${path}.title" data-k="text" maxlength="140" value="${c.title || ''}" placeholder="Diagrammtitel" aria-label="Diagrammtitel">
      <div class="ctabwrap"><table class="ctab"><thead><tr><th>Beschriftung</th>
        ${series.map((x, j) => html`<th><span class="cth"><input class="field" data-f="${path}.series.${j}.name" data-k="text" maxlength="40" value="${x.name}" aria-label="Name der Reihe ${j + 1}">${series.length > 1 ? html`<button type="button" class="ib del" data-action="c:delSeries" data-f="${path}" data-i="${j}" title="Reihe entfernen" aria-label="Reihe entfernen">${ic('x')}</button>` : ''}</span></th>`)}
        ${!single && c.series.length < 3 ? html`<th class="cadd"><button type="button" class="ib" data-action="c:addSeries" data-f="${path}" title="Datenreihe hinzufügen" aria-label="Datenreihe hinzufügen">${ic('plus')}</button></th>` : ''}<th></th></tr></thead>
        <tbody>${c.labels.map((l, i) => html`<tr><td><input class="field" data-f="${path}.labels.${i}" data-k="text" maxlength="40" value="${l}" aria-label="Beschriftung ${i + 1}"></td>
          ${series.map((x, j) => html`<td><input class="field num" inputmode="decimal" data-f="${path}.series.${j}.values.${i}" data-k="num" value="${numStr(x.values[i])}" aria-label="${x.name}: ${l}"></td>`)}
          ${!single && c.series.length < 3 ? html`<td></td>` : ''}<td><button type="button" class="ib del" data-action="c:delRow" data-f="${path}" data-i="${i}" ${c.labels.length <= 1 ? 'disabled' : ''} title="Zeile entfernen" aria-label="Zeile entfernen">${ic('x')}</button></td></tr>`)}</tbody></table></div>
      ${c.labels.length < 12 ? html`<button type="button" class="btn small addrow" data-action="c:addRow" data-f="${path}">${ic('plus')}Zeile hinzufügen</button>` : ''}
      <div class="frow2"><input class="field" data-f="${path}.unit" data-k="text" maxlength="8" value="${c.unit || ''}" placeholder="Einheit, z. B. %" aria-label="Einheit"><input class="field" data-f="${path}.source" data-k="text" maxlength="300" value="${c.source || ''}" placeholder="Quelle des Diagramms" aria-label="Quelle des Diagramms"></div></div>`;
  }

  function issuesHtml(id) {
    const ck = checks[id], sl = L.slides.find((x) => x.id === id), todo = sl ? slideTodo(sl) : '';
    const open = todo ? html`<div class="warn fissue ftodo">${ic('alert')}<div><b>Noch zu erledigen:</b> ${todo}. Solange zeigt die Folie in der Präsentation nur einen Platzhalter.</div></div>` : '';
    if (!ck) return open;
    const rest = ck.repairs.filter((t) => !(todo && /Platzhalter für ein Video/.test(t))); // steht schon bei „Noch zu erledigen“
    return html`${open}${ck.errors.length ? html`<div class="warn fissue">${ic('alert')}<div><b>Bitte ergänzen:</b><ul>${ck.errors.map((t) => html`<li>${stripPrefix(t).replace(/ – Folie übersprungen$/, '')}</li>`)}</ul></div></div>` : ''}
      ${rest.length ? html`<div class="hint fissue">${ic('info')}<div><ul>${rest.map((t) => html`<li>${stripPrefix(t)}</li>`)}</ul></div></div>` : ''}`;
  }
  function renderIssues() { const box = $('fissues'); if (box && sel !== 'lesson') box.innerHTML = String(issuesHtml(sel)); }

  function slideForm(s) {
    const def = TYPES[s.type], sec = secOf(s);
    return html`<div class="fhead" style="--tc:${colorOf(sec.color).c}"><span class="ftype">${ic(def.icon)}${def.label}</span><span class="hspace"></span>
        <button type="button" class="btn icon" data-action="dupSlide" title="Folie duplizieren" aria-label="Folie duplizieren">${ic('copy')}</button>
        <button type="button" class="btn icon danger" data-action="delSlide" title="Folie löschen" aria-label="Folie löschen" ${L.slides.length <= 1 ? 'disabled' : ''}>${ic('trash')}</button></div>
      <p class="fdesc">${shortOf(def)}</p>
      <div id="fissues">${issuesHtml(s.id)}</div>
      <label class="fl"><span class="fl-l">Abschnitt</span><select class="field" data-change="section">${L.sections.map((x) => html`<option value="${x.id}" ${x.id === s.section ? 'selected' : ''}>${x.name}</option>`)}</select></label>
      ${def.fields.map((f) => fieldHtml(f, s[f.key], f.key))}
      ${['title', 'summary', 'sources', 'leaderboard'].includes(s.type) ? '' : html`<p class="muted small flinks">${ic('link')}<span><b>Links:</b> Schreib eine Adresse einfach in den Text (https://…) oder gib ihr einen Namen: <code>[Scratch öffnen](https://scratch.mit.edu)</code>. In Fragen, Hinweisen, Aufträgen, Karten- und Lückentexten ist sie dann am Beamer und auf den Geräten der Klasse anklickbar.</span></p>`}
      ${graphicSection(s)}`;
  }
  let serCtx = null; // Platz der Lektion in ihrer Themenserie (seriesContext)
  function seriesHint() {
    if (!serCtx) return '';
    const me = serCtx.topics.find((t) => t.current), names = (list) => list.map((t) => `${t.nr}. ${t.title}`).join(' · ');
    const before = serCtx.topics.filter((t) => t.row < serCtx.row), after = serCtx.topics.filter((t) => t.row > serCtx.row);
    return html`<details class="serhint" open><summary>${ic('list')}Thema ${serCtx.index} von ${serCtx.total} der Themenserie „${serCtx.title}“</summary>
      ${me && me.scope ? html`<p><b>Inhalte dieses Themas:</b> ${me.scope}</p>` : ''}
      <p><b>Davor:</b> ${before.length ? names(before) : '– (erstes Thema)'}</p><p><b>Danach:</b> ${after.length ? names(after) : '– (letztes Thema)'}</p>
      <p class="muted small">„Mit KI überarbeiten“ berücksichtigt die Serie, damit sich die Themen nicht überschneiden.</p></details>`;
  }
  function lessonForm() {
    return html`<div class="fhead"><span class="ftype">${ic('book')}Lektion</span></div>
      ${seriesHint()}
      ${LESSON_FIELDS.filter((f) => f.key !== 'theme').map((f) => fieldHtml(f, L[f.key], f.key))}
      <div class="fl"><span class="fl-l">Design der Präsentation<small class="muted">gilt für Beamer und Geräte der Klasse</small></span><div class="thgrid">${THEMES.map((x) => html`<button type="button" class="thcard${(L.theme || 'standard') === x.value ? ' on' : ''}" data-action="setTheme" data-v="${x.value}"><span class="thmini th-${x.value}"><i></i><u></u><s></s></span><b>${x.label}</b><span class="muted">${x.desc}</span></button>`)}</div></div>
      <div class="fl"><span class="fl-l">Abschnitte</span><p class="muted small">Abschnitte gliedern die Lektion und erscheinen als Reiter in der Präsentation. Folien ordnest du im Formular der Folie oder durch Ziehen in der Liste zu.</p>
        ${L.sections.map((x, i) => {
          const n = L.slides.filter((s) => s.section === x.id).length;
          return html`<div class="secedit" style="--sc:${colorOf(x.color).c}"><div class="secrow">
            <button type="button" class="iconpick" data-action="pickIcon" data-f="sections.${i}.icon" title="Symbol wählen" aria-label="Symbol wählen">${ic(x.icon)}</button>
            <input class="field" data-f="sections.${i}.name" data-k="text" maxlength="40" value="${x.name}" aria-label="Name des Abschnitts">
            <span class="lbtns"><button type="button" class="ib" data-action="secMove" data-i="${i}" data-v="-1" ${i === 0 ? 'disabled' : ''} title="Abschnitt nach oben" aria-label="Abschnitt nach oben">${ic('up')}</button>
            <button type="button" class="ib" data-action="secMove" data-i="${i}" data-v="1" ${i === L.sections.length - 1 ? 'disabled' : ''} title="Abschnitt nach unten" aria-label="Abschnitt nach unten">${ic('down')}</button>
            <button type="button" class="ib del" data-action="secDel" data-i="${i}" ${L.sections.length <= 1 ? 'disabled' : ''} title="Abschnitt löschen" aria-label="Abschnitt löschen">${ic('trash')}</button></span></div>
            <div class="swatches">${COLOR_NAMES.map((c) => html`<button type="button" class="swt${x.color === c ? ' on' : ''}" style="--sw:${COLORS[c].c}" data-action="secColor" data-i="${i}" data-v="${c}" title="${COLORS[c].name}" aria-label="Farbe ${COLORS[c].name}"></button>`)}<small class="muted">${n} ${n === 1 ? 'Folie' : 'Folien'}</small></div></div>`;
        })}
        <button type="button" class="btn small addrow" data-action="secAdd">${ic('plus')}Abschnitt hinzufügen</button></div>`;
  }
  function grow(el) { el.style.height = 'auto'; el.style.height = Math.min(320, el.scrollHeight + 2) + 'px'; }
  function renderForm(top = false) {
    const st = form.scrollTop;
    FDEF.clear();
    const s = cur();
    form.innerHTML = String(sel === 'handout' ? handoutForm() : sel === 'lesson' || !s ? lessonForm() : slideForm(s));
    if (sel === 'handout' && hPick >= 0) { const i = hPick; hPick = -1; const b = form.querySelector(`[data-action="h:pick"][data-i="${i}"]`); if (b) b.click(); }
    form.querySelectorAll('textarea').forEach(grow);
    form.scrollTop = top ? 0 : st;
  }
  function renderAll() { $('etitle').textContent = L.title; $('pvTheme').value = L.theme || 'standard'; renderList(); renderForm(); undoButtons(); setSave(); banner(); preview(); }

  function banner() {
    const b = $('edbanner');
    if (!b) return;
    b.innerHTML = presenting ? String(html`<div class="edbanner">${ic('play')}<span>Diese Lektion wird gerade präsentiert. Änderungen werden gespeichert und erscheinen in der Präsentation, sobald du sie übernimmst. Antworten zu geänderten Folien werden dabei verworfen.</span><button class="btn" data-action="apply">${ic('refresh')}Änderungen übernehmen</button></div>`) : '';
  }

  // Eingaben ohne Neuzeichnen (Fokus bleibt erhalten)
  const onInput = (e) => {
    const el = e.target, k = el.dataset && el.dataset.k, path = el.dataset && el.dataset.f;
    if (!k || !path || k === 'bool' || k === 'correct' || k === 'correctAny') return;
    const obj = formRoot(); if (!obj) return;
    let v = el.value;
    if (k === 'int') { const n = parseInt(v, 10); if (!Number.isFinite(n)) return; v = n; }
    else if (k === 'num') { const n = toNum(v); v = Number.isFinite(n) ? n : 0; }
    else if (k === 'numlist') v = v.split(/[;\n]+/).map((x) => x.trim()).filter(Boolean).map(toNum).filter(Number.isFinite);
    snap(`${sel}:${path}`);
    setAt(obj, path, v);
    const cnt = el.parentElement && el.parentElement.querySelector('.cnt');
    if (cnt) { const f = FDEF.get(path); cnt.textContent = `${el.value.length}/${f ? f.max : el.maxLength}`; }
    if (el.tagName === 'TEXTAREA') grow(el);
    changed();
  };
  const onChange = (e) => {
    const el = e.target, obj = formRoot(); if (!obj) return;
    if (el.dataset.change === 'hslide') { hEdit((h) => { const b = h.blocks[+el.dataset.i]; if (!b) return; if (el.value) b.slide = el.value; else delete b.slide; }); return; }
    if (el.dataset.change === 'section') { const s = cur(); snap(); moveToSection(s, el.value); renderList(); renderForm(); changed(true); return; }
    const k = el.dataset.k, path = el.dataset.f;
    if (k === 'bool') { snap(); setAt(obj, path, el.checked); changed(); }
    else if (k === 'correct') { snap(); (getAt(obj, path) || []).forEach((o, i) => { o.correct = i === +el.dataset.i; }); changed(); }
    else if (k === 'correctAny') { snap(); const o = (getAt(obj, path) || [])[+el.dataset.i]; if (o) o.correct = el.checked; changed(true); }
  };
  form.addEventListener('input', onInput);
  form.addEventListener('change', onChange);

  // Struktur-Änderungen im Formular (Listen, Diagramm) → Formular neu zeichnen
  function structural(fn, focusSel) {
    const obj = formRoot(); if (!obj) return;
    snap();
    fn(obj);
    renderForm(); changed(true);
    if (focusSel) { const el = form.querySelector(focusSel); if (el) el.focus(); }
  }
  const listOp = (el, fn) => { const path = el.dataset.f, i = +el.dataset.i; structural((o) => { const a = getAt(o, path) || []; fn(a, i, path); setAt(o, path, a); }); };
  const chartOp = (el, fn) => structural((o) => { const c = getAt(o, el.dataset.f); if (c) fn(c, +el.dataset.i, el.dataset.v); });

  function pickIcon(path) {
    const curIcon = getAt(formRoot(), path), fd = FDEF.get(path), canAuto = !!(fd && fd.options && fd.options[0].value === '');
    const box = overlay(html`<h2>Symbol wählen</h2>${canAuto ? html`<p class="ov-sub">„Automatisch“ wählt ein Symbol, das zum Titel und Text der Karte passt.</p>` : ''}<div class="icongrid">${canAuto ? html`<button type="button" class="iconopt wide${curIcon ? '' : ' on'}" data-icon="" title="automatisch" aria-label="automatisch">${ic('sparkles')}<span>Automatisch</span></button>` : ''}${ICON_NAMES.map((n) => html`<button type="button" class="iconopt${n === curIcon ? ' on' : ''}" data-icon="${n}" title="${n}" aria-label="${n}">${ic(n)}</button>`)}</div><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`);
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-icon]'); if (!b) return; closeOv(); structural((o) => setAt(o, path, b.dataset.icon)); });
  }

  function addSlide(type) {
    if (L.slides.length >= MAX_SLIDES) return toast(`Höchstens ${MAX_SLIDES} Folien`, 'err');
    // Ohne gewählte Folie: in den letzten Abschnitt, wenn er noch leer ist (z. B. gerade neu angelegt)
    const lastSec = L.sections[L.sections.length - 1], lastEmpty = !L.slides.some((x) => x.section === lastSec.id);
    const s0 = cur(), secId = s0 ? s0.section : lastEmpty ? lastSec.id : L.slides.length ? L.slides[L.slides.length - 1].section : L.sections[0].id;
    snap();
    const s = newSlide(type, secId);
    const at = s0 ? idx(s0.id) + 1 : L.slides.length;
    L.slides.splice(at, 0, s);
    sel = s.id;
    renderList(); renderForm(true); changed(true);
    const first = form.querySelector('input.field, textarea.field');
    if (first) first.select();
  }
  function typePicker() {
    overlay(html`<h2>Folie hinzufügen</h2><p class="ov-sub">Die neue Folie kommt nach der ausgewählten und enthält ein Beispiel, das du überschreibst.</p>
      <div class="typegrid">${GROUPS.map((g) => html`<div class="tgroup"><h4>${g}</h4><div class="tg-items">${TYPE_LIST.filter((t) => t.group === g).map((t) => html`<button class="tcard" data-action="addType" data-type="${t.type}">${ic(t.icon)}<span><b>${t.label}</b><small>${shortOf(t)}</small></span></button>`)}</div></div>`)}</div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`, { wide: true });
  }

  // ---------- Design ----------
  function setTheme(v) {
    if (!THEMES.some((x) => x.value === v) || (L.theme || 'standard') === v) return;
    snap(); L.theme = v;
    const ts = $('pvTheme'); if (ts) ts.value = v;
    if (sel === 'lesson') renderForm();
    changed(true);
  }

  // ---------- Grafik je Folie ----------
  const mediaUrl = (id) => { const m = L.media && L.media[id]; return m ? `data:${m.mime};base64,${m.data}` : ''; };
  function graphicSection(s) {
    const g = s.graphic, isLabel = s.type === 'label', isTitle = s.type === 'title' || isLabel; // „Bild beschriften“: das Bild ist die Aufgabe – ohne Position und Größe
    return html`<div class="fl gsec"><span class="fl-l">${isLabel ? 'Bild' : 'Grafik'}<small class="muted">${isLabel ? 'das Bild, das beschriftet wird' : isTitle ? 'ersetzt das Titelbild' : 'optional – Illustration, Symbol oder eigenes Bild'}</small></span>
      ${g ? html`<div class="gcur"><button type="button" class="gthumb" data-action="g:pick" title="Grafik ändern">${gfxHtml({ ...g, pos: 'right', caption: '' }, mediaUrl)}</button><div class="gctl">
        ${isTitle ? '' : html`<div class="segctl gpos">${GRAPHIC_POS.map((p) => html`<button type="button" class="${g.pos === p.value ? 'on' : ''}" data-action="g:pos" data-v="${p.value}">${p.label}</button>`)}</div>
        <div class="segctl gsize">${GRAPHIC_SIZES.map((p) => html`<button type="button" class="${g.size === p.value ? 'on' : ''}" data-action="g:size" data-v="${p.value}">${p.label}</button>`)}</div>`}
        <input class="field" data-f="graphic.caption" data-k="text" maxlength="140" value="${g.caption || ''}" placeholder="Bildunterschrift oder Quelle (optional)" aria-label="Bildunterschrift">
        <span class="gbtns"><button type="button" class="btn small" data-action="g:pick">${ic('refresh')}Ändern</button><button type="button" class="linkbtn" data-action="g:remove">${ic('trash')}entfernen</button></span></div></div>
        ${isTitle && !isLabel && isPhoto(g) ? html`<div class="gcrop"><div class="gcrop-box" title="Bild ziehen, um den Ausschnitt zu wählen"><img src="${mediaUrl(g.src.slice(6))}" alt="" draggable="false" style="object-position:${g.focus ? g.focus.x : 50}% ${g.focus ? g.focus.y : 50}%"></div>
          <p class="muted small">${ic('grip')}<span><b>Ausschnitt wählen:</b> Ziehe das Bild, bis der passende Teil zu sehen ist. Gilt für den Aufbau „Geteilt“, in dem das Foto die Fläche neben dem Titel füllt. <button type="button" class="linkbtn" data-action="g:center">Mittig</button></span></p></div>` : ''}`
      : html`<button type="button" class="btn small addrow" data-action="g:pick">${ic('plus')}${isLabel ? 'Bild wählen' : 'Grafik hinzufügen'}</button>`}</div>`;
  }
  // ---------- Merkblatt für Schüler:innen ----------
  // Auswahl sel === 'handout': Formular der Blöcke rechts, in der Mitte die Vorschau des Blatts (A5) statt der Folie.
  const H = () => L.handout;
  let mkSeq = 0, mkInfo = null;
  async function previewHandout() {
    const stage = document.querySelector('.edstage'), host = $('mkpvIn'), wrap = $('mkpv');
    if (!stage || !host || !wrap) return;
    const seq = ++mkSeq, top = wrap.scrollTop;
    const tmp = document.createElement('div');
    tmp.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
    document.body.append(tmp);
    let info = null;
    try { info = await layoutHandout(tmp, L, { handout: H() || { title: L.title, intro: '', blocks: [] }, size: 'a5', mediaUrl }); } catch { /* Vorschau bleibt stehen */ }
    if (seq !== mkSeq || !alive) { tmp.remove(); return; }
    host.replaceChildren(...tmp.children); tmp.remove();
    mkInfo = info;
    // auf die Breite der Bühne verkleinern (nie größer als Originalgröße)
    const sheet = host.querySelector('.mk-sheet');
    if (sheet) { const k = Math.min(1, (wrap.clientWidth - 28) / sheet.offsetWidth); host.style.zoom = String(Math.max(0.35, Math.round(k * 1000) / 1000)); }
    wrap.scrollTop = top;
    const st = $('mkstat');
    if (st && info) st.innerHTML = String(!H() || !H().blocks.length ? html`${ic('info')}<span>Noch leer – füge rechts Blöcke hinzu.</span>`
      : info.pages > 1 ? html`<span class="warnc">${ic('alert')}Zu lang für ein A5-Blatt: läuft auf ${info.pages} Blätter. Kürze Texte oder nimm einen Block heraus.</span>`
      : info.fitted ? html`${ic('check')}<span>Passt auf ein A5-Blatt – die Schrift ist dafür etwas kleiner (${String(info.font).replace('.', ',')} pt).</span>`
      : html`${ic('check')}<span>Passt auf ein A5-Blatt.</span>`);
  }
  function handoutForm() {
    const h = H();
    if (!h) return html`<div class="fhead"><span class="ftype">${ic('notebook')}Merkblatt</span></div>
      <p class="fdesc">Das Merkblatt fasst das Wichtigste der Stunde für die Schüler:innen zusammen – zum Ausdrucken und Einkleben ins Heft (A5, zwei pro A4-Seite).</p>
      <div class="mkstart"><button class="btn primary" data-action="h:draft">${ic('spark')}Entwurf aus den Folien</button><button class="btn" data-action="h:new">${ic('plus')}Leeres Merkblatt</button><button class="btn" data-action="h:ai" title="Die KI schreibt das Merkblatt passend zur Lektion">${ic('sparkles')}Mit KI schreiben lassen</button></div>
      <p class="muted small">Der Entwurf entsteht aus Zusammenfassung, Info-Folien, Lückentexten und Zuordnungen und lässt sich danach frei bearbeiten.</p>`;
    const kindOf = (k) => HANDOUT_KINDS.find((x) => x.value === k) || HANDOUT_KINDS[0];
    const withPic = L.slides.map((s, i) => ({ s, i })).filter(({ s }) => s.graphic || s.chart);
    const used = new Set(handoutMedia(h)), spare = Object.keys(L.media || {}).filter((id) => !used.has(id));
    const inp = (path, v, max, ph) => html`<input class="field" data-f="${path}" data-k="text" value="${v ?? ''}" maxlength="${max}" placeholder="${ph || ''}">`;
    const area = (path, v, max, ph) => html`<textarea class="field" data-f="${path}" data-k="textarea" rows="2" maxlength="${max}" placeholder="${ph || ''}">${v ?? ''}</textarea>`;
    const block = (b, i) => {
      const k = kindOf(b.kind), p = `blocks.${i}`;
      const items = b.kind === 'list' ? html`<div class="mk-items">${(b.items || []).map((x, n) => html`<div class="mk-row">${inp(`${p}.items.${n}`, x, 200, 'Stichpunkt')}<button class="ib" data-action="h:itemDel" data-i="${i}" data-n="${n}" title="Punkt entfernen" aria-label="Punkt entfernen">${ic('x')}</button></div>`)}${(b.items || []).length < HANDOUT_MAX_ITEMS ? html`<button type="button" class="btn small addrow" data-action="h:itemAdd" data-i="${i}">${ic('plus')}Punkt</button>` : ''}</div>`
        : b.kind === 'terms' ? html`<div class="mk-items">${(b.items || []).map((x, n) => html`<div class="mk-row terms">${inp(`${p}.items.${n}.term`, x.term, 50, 'Begriff')}${inp(`${p}.items.${n}.text`, x.text, 200, 'Erklärung')}<button class="ib" data-action="h:itemDel" data-i="${i}" data-n="${n}" title="Begriff entfernen" aria-label="Begriff entfernen">${ic('x')}</button></div>`)}${(b.items || []).length < HANDOUT_MAX_ITEMS ? html`<button type="button" class="btn small addrow" data-action="h:itemAdd" data-i="${i}">${ic('plus')}Begriff</button>` : ''}</div>` : '';
      const pic = html`<div class="mk-pic"><span class="fl-l">${b.kind === 'image' ? 'Bild' : 'Bild daneben'}</span>
        ${b.graphic ? html`<span class="mk-thumb">${b.graphic.src.startsWith('media:') ? html`<img src="${mediaUrl(b.graphic.src.slice(6))}" alt="">` : raw(b.graphic.src.startsWith('lib:') ? libSvg(b.graphic.src.slice(4)) : iconGfx(b.graphic.src.slice(5)))}</span>` : ''}
        <button type="button" class="btn small" data-action="h:pick" data-i="${i}">${ic('upload')}${b.graphic ? 'Ändern' : 'Bild wählen'}</button>${b.graphic ? html`<button type="button" class="btn small" data-action="h:gdel" data-i="${i}">${ic('x')}Entfernen</button>` : ''}
        ${withPic.length ? html`<select class="field" data-change="hslide" data-i="${i}" aria-label="Bild oder Diagramm einer Folie" ${b.graphic ? 'disabled' : ''}><option value="">${b.graphic ? 'eigenes Bild gewählt' : '– oder von einer Folie –'}</option>${withPic.map(({ s, i: n }) => html`<option value="${s.id}" ${b.slide === s.id ? 'selected' : ''}>${n + 1} · ${s.title} (${s.graphic ? 'Bild' : 'Diagramm'})</option>`)}</select>` : ''}</div>
        ${b.graphic ? html`<label class="fl"><span class="fl-l">Bildunterschrift <small class="muted">(optional, z. B. Quelle)</small></span>${inp(`${p}.graphic.caption`, b.graphic.caption, 140)}</label>` : b.kind === 'image' ? html`<label class="fl"><span class="fl-l">Bildunterschrift <small class="muted">(optional)</small></span>${inp(`${p}.text`, b.text, 140)}</label>` : ''}`;
      return html`<div class="mk-blk" data-kind="${b.kind}"><div class="mk-bh"><span class="ftype">${ic(k.icon)}${k.label}</span><span class="mk-bt"><button class="ib" data-action="h:up" data-i="${i}" title="Nach oben" aria-label="Block nach oben" ${i === 0 ? 'disabled' : ''}>${ic('up')}</button><button class="ib" data-action="h:down" data-i="${i}" title="Nach unten" aria-label="Block nach unten" ${i === h.blocks.length - 1 ? 'disabled' : ''}>${ic('down')}</button><button class="ib" data-action="h:del" data-i="${i}" title="Block löschen" aria-label="Block löschen">${ic('trash')}</button></span></div>
        ${b.kind === 'memo' ? '' : html`<label class="fl"><span class="fl-l">Überschrift <small class="muted">(optional)</small></span>${inp(`${p}.heading`, b.heading, 80)}</label>`}
        ${b.kind === 'text' ? html`<label class="fl"><span class="fl-l">Text <small class="muted">– **fett** mit zwei Sternchen</small></span>${area(`${p}.text`, b.text, 600)}</label>` : b.kind === 'memo' ? html`<label class="fl"><span class="fl-l">Merksatz</span>${area(`${p}.text`, b.text, 320, 'Das soll hängen bleiben …')}</label>` : items}
        ${pic}</div>`;
    };
    return html`<div class="fhead"><span class="ftype">${ic('notebook')}Merkblatt</span><span class="mk-top"><button class="btn small" data-action="h:pdf" title="Merkblatt als PDF speichern">${ic('download')}PDF</button><button class="btn small" data-action="h:remove" title="Merkblatt dieser Lektion entfernen">${ic('trash')}</button></span></div>
      <p class="fdesc">Für die Schüler:innen zum Einkleben ins Heft. Die Vorschau zeigt das Blatt in A5.</p>
      <label class="fl"><span class="fl-l">Überschrift</span>${inp('title', h.title, 90, L.title)}</label>
      <label class="fl"><span class="fl-l">Einleitung <small class="muted">(optional, ein bis zwei Sätze)</small></span>${area('intro', h.intro, 300)}</label>
      ${h.blocks.map(block)}
      ${h.blocks.length < HANDOUT_MAX_BLOCKS ? html`<div class="fl"><span class="fl-l">Block hinzufügen</span><div class="mk-add">${HANDOUT_KINDS.map((k) => html`<button type="button" class="btn small" data-action="h:add" data-v="${k.value}">${ic(k.icon)}${k.label}</button>`)}</div></div>` : html`<p class="muted small">Mehr als ${HANDOUT_MAX_BLOCKS} Blöcke passen nicht auf ein Merkblatt.</p>`}
      ${spare.length && h.blocks.length < HANDOUT_MAX_BLOCKS ? html`<div class="fl"><span class="fl-l">Bilder dieser Lektion einfügen</span><div class="mk-spare">${spare.slice(0, 8).map((id) => html`<button type="button" class="mk-thumb click" data-action="h:addImg" data-id="${id}" title="${(L.media[id] || {}).name || 'Bild'} einfügen"><img src="${mediaUrl(id)}" alt=""></button>`)}</div></div>` : ''}`;
  }
  // Änderung am Aufbau des Merkblatts: merken (Rückgängig), anwenden, neu zeichnen
  function hEdit(fn) { snap(); if (!L.handout) L.handout = { title: '', intro: '', blocks: [] }; fn(L.handout); renderList(); renderForm(); changed(true); }
  const hActions = {
    selHandout: () => select('handout'),
    'h:draft': () => hEdit(() => { L.handout = draftHandout(L); if (!L.handout.blocks.length) toast('Aus den Folien ließ sich nichts übernehmen – das Merkblatt beginnt leer.'); }),
    'h:new': () => hEdit((h) => { h.title = L.title; }),
    'h:remove': async () => { if (await ask('Merkblatt entfernen?', 'Das Merkblatt dieser Lektion wird gelöscht. Mit „Rückgängig“ lässt es sich gleich wieder zurückholen.', { ok: 'Entfernen', danger: true })) { snap(); delete L.handout; renderList(); renderForm(); changed(true); } },
    'h:add': (el) => hEdit((h) => { const k = el.dataset.v; if (h.blocks.length >= HANDOUT_MAX_BLOCKS) return; h.blocks.push(k === 'list' ? { kind: k, items: [''] } : k === 'terms' ? { kind: k, items: [{ term: '', text: '' }] } : k === 'image' ? { kind: k } : { kind: k, text: '' }); if (k === 'image') hPick = h.blocks.length - 1; }),
    'h:del': (el) => hEdit((h) => { h.blocks.splice(+el.dataset.i, 1); }),
    'h:up': (el) => hEdit((h) => { const i = +el.dataset.i; if (i > 0) [h.blocks[i - 1], h.blocks[i]] = [h.blocks[i], h.blocks[i - 1]]; }),
    'h:down': (el) => hEdit((h) => { const i = +el.dataset.i; if (i < h.blocks.length - 1) [h.blocks[i + 1], h.blocks[i]] = [h.blocks[i], h.blocks[i + 1]]; }),
    'h:itemAdd': (el) => hEdit((h) => { const b = h.blocks[+el.dataset.i]; b.items = b.items || []; if (b.items.length < HANDOUT_MAX_ITEMS) b.items.push(b.kind === 'terms' ? { term: '', text: '' } : ''); }),
    'h:itemDel': (el) => hEdit((h) => { h.blocks[+el.dataset.i].items.splice(+el.dataset.n, 1); }),
    'h:gdel': (el) => hEdit((h) => { delete h.blocks[+el.dataset.i].graphic; }),
    'h:pick': (el) => { const i = +el.dataset.i; pickGraphic((src, credit) => hEdit((h) => { const b = h.blocks[i]; if (!b) return; const cap = credit || (b.graphic && b.graphic.caption); b.graphic = { src }; if (cap) b.graphic.caption = cap; delete b.slide; })); },
    'h:addImg': (el) => hEdit((h) => { if (h.blocks.length < HANDOUT_MAX_BLOCKS) h.blocks.push({ kind: 'image', graphic: { src: `media:${el.dataset.id}` } }); }),
    'h:pdf': async () => { await flush(); const { showHandoutExport } = await import('./pdf.js'); showHandoutExport({ lessonId: L.id, title: L.title }); },
    'h:ai': () => actions.aiRevise({ wish: MERK_WISH }),
  };
  let hPick = -1; // neuer Bild-Block: gleich den Bilddialog öffnen

  // credit: Urheber und Lizenz eines Bildes aus der Bildsuche – wird zur Bildunterschrift (ersetzt die Angabe eines früheren Bildes)
  // Bild der Titelfolie auch für die Karte in der Übersicht? Immer mit Rückfrage – auch wenn die Karte schon ein Bild hat.
  async function cardFromTitle(mediaId) {
    const m = L.media && L.media[mediaId];
    if (!m) return;
    const has = !!(L.card && (L.card.image || L.card.graphic));
    if (!(await ask('Bild auch für die Karte verwenden?', `Das Bild der Titelfolie kann auch auf der Karte dieser Lektion in der Übersicht erscheinen.${has ? ' Das bisherige Bild der Karte wird dabei ersetzt.' : ''}`, { ok: 'Ja, übernehmen', cancel: 'Nein' }))) return;
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = `data:${m.mime};base64,${m.data}`; });
      for (const [max, q] of [[320, 0.85], [240, 0.8], [180, 0.75]]) {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const data = c.toDataURL('image/webp', q).split(',')[1];
        if (data.length <= CARD_IMAGE_MAX) {
          L.card = { ...(L.card && L.card.color ? { color: L.card.color } : {}), image: { mime: 'image/webp', data, w: c.width, h: c.height } };
          changed(true); toast('Das Bild erscheint jetzt auch auf der Karte.');
          return;
        }
      }
      toast('Das Bild ist für die Karte zu groß.', 'err');
    } catch { toast('Das Bild konnte nicht für die Karte übernommen werden.', 'err'); }
  }
  function setGraphic(src, credit = '') {
    const s0 = cur(), toCard = s0 && s0.type === 'title' && src.startsWith('media:');
    structural((o) => { const old = o.graphic || {}; o.graphic = { src, pos: old.pos || 'right', size: old.size || 'm' }; if (credit) o.graphic.caption = credit; else if (old.caption) o.graphic.caption = old.caption; });
    if (toCard) cardFromTitle(src.slice(6));
  }
  // eigenes Bild: verkleinern (max. 1920 px) und als WebP in die Lektion einbetten
  async function addImage(file) {
    if (!/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type)) { toast('Bitte ein Bild (PNG, JPG, GIF, WebP)', 'err'); return null; }
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let data = '', w = 0, h = 0;
    for (const [max, q] of [[1920, 0.86], [1600, 0.8], [1280, 0.74], [1024, 0.7]]) {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = w = Math.max(1, Math.round(img.width * k)); c.height = h = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      data = c.toDataURL('image/webp', q).split(',')[1];
      if (data.length <= MEDIA_MAX_CHARS) break;
    }
    if (data.length > MEDIA_MAX_CHARS) { toast('Das Bild ist zu groß', 'err'); return null; }
    const id = `m${hash(data)}${data.length.toString(36)}`;
    L.media = L.media || {};
    L.media[id] = { mime: 'image/webp', data, w, h, name: String(file.name || 'Bild').slice(0, 120) };
    mediaRev++;
    return id;
  }
  function pickGraphic(apply = setGraphic) {
    const s0 = cur(), curSrc = s0 && s0.graphic ? s0.graphic.src : '';
    const groups = [...new Set(LIBRARY.map((g) => g.group))];
    const libPane = () => html`<div class="gpgrid">${groups.map((gr) => html`<h4>${gr}</h4>${LIBRARY.filter((g) => g.group === gr).map((g) => html`<button type="button" class="gopt${curSrc === 'lib:' + g.name ? ' on' : ''}" data-gsel="lib:${g.name}" title="${g.label}">${raw(libSvg(g.name))}<small>${g.label}</small></button>`)}`)}</div>`;
    const iconPane = () => html`<div class="gpgrid icons">${ICON_NAMES.map((n) => html`<button type="button" class="gopt${curSrc === 'icon:' + n ? ' on' : ''}" data-gsel="icon:${n}" title="${n}">${raw(iconGfx(n))}</button>`)}</div>`;
    const ownPane = () => html`<div class="gown"><button type="button" class="matdrop" data-gpick="1">${ic('upload')}<span><b>Bild auswählen</b><small>Klicken, hierher ziehen oder mit Strg+V einfügen (PNG, JPG, GIF, WebP). Es wird verkleinert in die Lektion eingebettet.</small></span></button>
      <button type="button" class="matdrop web" data-gweb="1">${ic('globe')}<span><b>Im Internet suchen</b><small>Freie Bilder aus Wikimedia Commons und Openverse – Urheber und Lizenz werden mit übernommen.</small></span></button>
      ${L.media && Object.keys(L.media).length ? html`<h4>Schon in dieser Lektion</h4><div class="gpgrid photos">${Object.entries(L.media).map(([id, m]) => html`<button type="button" class="gopt${curSrc === 'media:' + id ? ' on' : ''}" data-gsel="media:${id}" title="${m.name}"><img src="${mediaUrl(id)}" alt=""></button>`)}</div>` : ''}
      <p class="muted small">Bitte nur Bilder verwenden, die du zeigen darfst (eigene Fotos, freie Lizenzen) – und die Quelle unter „Bildunterschrift“ angeben.</p></div>`;
    const box = overlay(html`<h2>Grafik wählen</h2><div class="segctl gtabs"><button type="button" class="on" data-gtab="lib">${ic('spark')}Illustrationen</button><button type="button" data-gtab="icon">${ic('star')}Symbole</button><button type="button" data-gtab="own">${ic('upload')}Eigenes Bild</button></div>
      <input type="file" id="gFile" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" hidden><div class="gpane" id="gpane">${libPane()}</div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`, { wide: true });
    const pane = box.querySelector('#gpane'), file = box.querySelector('#gFile');
    const show = (k) => { box.querySelectorAll('[data-gtab]').forEach((b) => b.classList.toggle('on', b.dataset.gtab === k)); pane.innerHTML = String(k === 'icon' ? iconPane() : k === 'own' ? ownPane() : libPane()); };
    const useFile = async (f, credit = '') => { if (!f) return; const id = await addImage(f).catch(() => null); if (id) { closeOv(); apply('media:' + id, credit); toast(credit ? 'Bild eingefügt – Urheber und Lizenz stehen in der Bildunterschrift' : 'Bild eingefügt'); } };
    const webSearch = async () => { const { openImageSearch } = await import('./imagesearch.js'); openImageSearch({ api, onPick: ({ file: f, credit }) => useFile(f, credit) }); };
    box.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-gtab]'); if (tab) { show(tab.dataset.gtab); return; }
      if (e.target.closest('[data-gpick]')) { file.click(); return; }
      if (e.target.closest('[data-gweb]')) { webSearch(); return; }
      const o = e.target.closest('[data-gsel]'); if (o) { closeOv(); apply(o.dataset.gsel, ''); }
    });
    file.addEventListener('change', () => useFile(file.files && file.files[0]));
    box.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); if (!pane.querySelector('.gown')) show('own'); } });
    box.addEventListener('drop', (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); useFile(e.dataTransfer.files[0]); });
    const onPaste = (e) => { if (!document.body.contains(box)) { document.removeEventListener('paste', onPaste); return; } const f = [...((e.clipboardData && e.clipboardData.files) || [])][0]; if (f) { e.preventDefault(); useFile(f); } };
    document.addEventListener('paste', onPaste);
  }

  const actions = {
    close: () => closeOv(),
    back: async () => {
      if (fresh && !touched) {
        const k = await askKeep('Neue Lektion', L.title);
        if (!k) return;
        if (k === 'drop') { try { await api(`/lessons/${L.id}`, { method: 'DELETE' }); } catch (e) { toast(e.message, 'err'); } onClose(); return; }
        fresh = false;
      }
      await flush();
      if (dirty && saveErr && !(await ask('Nicht gespeichert', `Die letzten Änderungen konnten nicht gespeichert werden (${saveErr}). Trotzdem schließen?`, { ok: 'Schließen', danger: true }))) return;
      onClose();
    },
    present: async () => { await flush(); if (dirty && saveErr && !(await ask('Nicht gespeichert', `Die letzten Änderungen konnten nicht gespeichert werden (${saveErr}). Trotzdem präsentieren? Gezeigt wird der zuletzt gespeicherte Stand.`, { ok: 'Präsentieren', danger: true }))) return; onPresent(L.id); },
    pdf: async () => { await flush(); const { showPdfExport } = await import('./pdf.js'); showPdfExport({ api, lessonId: L.id, title: L.title, live: presenting }); },
    undo: () => restore(undoStack, redoStack),
    redo: () => restore(redoStack, undoStack),
    apply: async () => {
      await flush();
      socket.emit('host:applyLesson', L.id, (r) => toast(r && r.ok ? 'Änderungen in die Präsentation übernommen' : 'Übernehmen nicht möglich', r && r.ok ? 'ok' : 'err'));
    },
    translate: async () => {
      const { showTranslate } = await import('./translate.js');
      showTranslate({ getLesson: () => L, onApply: (i18n) => { snap(); if (i18n) L.i18n = i18n; else delete L.i18n; changed(true); } });
    },
    aiRevise: async (o) => {
      await flush();
      const wish0 = o && typeof o.wish === 'string' ? o.wish : '';
      const { showAiRevise } = await import('./ai.js');
      showAiRevise({ api, lessonId: L.id, lesson: clone(L), seriesId, wish: wish0, onApply: (nl) => { snap(); const media = { ...(L.media || {}), ...(nl.media || {}) }, i18n = L.i18n; L = nl; if (i18n && !L.i18n) L.i18n = i18n; /* Übersetzungen bleiben – geänderte Texte gelten als fehlend */ if (Object.keys(media).length) L.media = media; if (sel !== 'lesson' && sel !== 'handout' && !L.slides.some((s) => s.id === sel)) sel = L.slides[0].id; renderAll(); changed(true); toast('Überarbeitung übernommen – mit „Rückgängig“ lässt sie sich zurücknehmen.'); } });
    },
    pvMode: (el) => { mode = el.dataset.v; root.querySelectorAll('[data-action="pvMode"]').forEach((b) => b.classList.toggle('on', b.dataset.v === mode)); layoutPreview(); preview(); },
    pvDemo: () => { demoOn = !demoOn; $('pvdemo').classList.toggle('on', demoOn); preview(); },
    setTheme: (el) => setTheme(el.dataset.v),
    'g:pick': () => pickGraphic(),
    ...hActions,
    'g:remove': () => structural((o) => { delete o.graphic; }),
    'g:center': () => structural((o) => { if (o.graphic) delete o.graphic.focus; }),
    'g:pos': (el) => structural((o) => { if (o.graphic) o.graphic.pos = el.dataset.v; }),
    'g:size': (el) => structural((o) => { if (o.graphic) o.graphic.size = el.dataset.v; }),
    selLesson: () => select('lesson'),
    sel: (el, e) => { if (e.target.closest('.emove')) return; select(el.dataset.id); },
    up: () => step(-1),
    down: () => step(1),
    add: () => typePicker(),
    addType: (el) => { closeOv(); addSlide(el.dataset.type); },
    dupSlide: () => {
      const s = cur(); if (!s || L.slides.length >= MAX_SLIDES) return;
      snap();
      const c = clone(s); c.id = newId('s');
      L.slides.splice(idx(s.id) + 1, 0, c);
      sel = c.id; renderList(); renderForm(true); changed(true);
      toast('Folie dupliziert');
    },
    delSlide: () => {
      const s = cur(); if (!s || L.slides.length <= 1) return;
      snap();
      const i = idx(s.id);
      L.slides.splice(i, 1);
      sel = L.slides[Math.min(i, L.slides.length - 1)].id;
      renderList(); renderForm(true); changed(true);
      toast('Folie gelöscht – „Rückgängig“ holt sie zurück.');
    },
    'f:add': (el) => {
      const path = el.dataset.f, f = FDEF.get(path);
      let n = 0;
      structural((o) => { const a = getAt(o, path) || []; a.push(blank(f)); setAt(o, path, a); n = a.length - 1; });
      const t = form.querySelector(`input.field[data-f^="${path}.${n}"], textarea.field[data-f^="${path}.${n}"]`);
      if (t) t.focus();
    },
    'f:del': (el) => listOp(el, (a, i) => a.splice(i, 1)),
    'f:up': (el) => listOp(el, (a, i) => { if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; }),
    'f:down': (el) => listOp(el, (a, i) => { if (i < a.length - 1) [a[i + 1], a[i]] = [a[i], a[i + 1]]; }),
    'c:add': (el) => structural((o) => setAt(o, el.dataset.f, newChart())),
    'c:remove': (el) => structural((o) => setAt(o, el.dataset.f, undefined)),
    'c:type': (el) => chartOp(el, (c, i, v) => { c.type = v; }),
    'c:addRow': (el) => chartOp(el, (c) => { c.labels.push(''); c.series.forEach((x) => x.values.push(0)); }),
    'c:delRow': (el) => chartOp(el, (c, i) => { c.labels.splice(i, 1); c.series.forEach((x) => x.values.splice(i, 1)); }),
    'c:addSeries': (el) => chartOp(el, (c) => { c.series.push({ name: `Reihe ${c.series.length + 1}`, values: c.labels.map(() => 0) }); }),
    'c:delSeries': (el) => chartOp(el, (c, i) => { c.series.splice(i, 1); }),
    pickIcon: (el) => pickIcon(el.dataset.f),
    secColor: (el) => structural((o) => { o.sections[+el.dataset.i].color = el.dataset.v; }),
    secAdd: () => structural((o) => {
      const used = new Set(o.sections.map((x) => x.color));
      o.sections.push({ id: newId('S'), name: 'Neuer Abschnitt', color: COLOR_NAMES.find((c) => !used.has(c)) || 'slate', icon: 'star' });
    }, '.secedit:last-of-type input.field'),
    // Knopf in der Folienliste: Abschnitt anlegen und gleich benennen
    secNew: () => { if (sel !== 'lesson') select('lesson'); actions.secAdd(); const inp = [...form.querySelectorAll('.secedit input.field')].pop(); if (inp) { inp.scrollIntoView({ block: 'center' }); inp.select(); } toast('Abschnitt angelegt – gib ihm einen Namen. Neue Folien kommen jetzt in diesen Abschnitt.'); },
    secMove: (el) => structural((o) => {
      const i = +el.dataset.i, j = i + +el.dataset.v;
      if (j < 0 || j >= o.sections.length) return;
      [o.sections[i], o.sections[j]] = [o.sections[j], o.sections[i]];
      const order = o.sections.map((x) => x.id);
      o.slides = order.flatMap((id) => o.slides.filter((s) => s.section === id)).concat(o.slides.filter((s) => !order.includes(s.section)));
    }),
    secDel: async (el) => {
      const i = +el.dataset.i, sec = L.sections[i], n = L.slides.filter((s) => s.section === sec.id).length;
      if (L.sections.length <= 1) return;
      const target = L.sections[i - 1] || L.sections[i + 1];
      if (n && !(await ask('Abschnitt löschen?', `${n} ${n === 1 ? 'Folie wird' : 'Folien werden'} in den Abschnitt „${target.name}“ verschoben.`, { ok: 'Löschen', danger: true }))) return;
      structural((o) => { o.slides.forEach((s) => { if (s.section === sec.id) s.section = target.id; }); o.sections.splice(i, 1); const order = o.sections.map((x) => x.id); o.slides = order.flatMap((id) => o.slides.filter((s) => s.section === id)); });
      renderList();
    },
  };
  // Ausschnitt des Titelfotos: Bild im Rahmen ziehen; verschoben wird nur in der Richtung, in der es übersteht
  const onCrop = (e) => {
    const img = e.target.closest && e.target.closest('.gcrop-box img'), s = cur();
    if (!img || !img.naturalWidth || !s || !s.graphic) return;
    e.preventDefault();
    const r = img.getBoundingClientRect(), sc = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight), overX = img.naturalWidth * sc - r.width, overY = img.naturalHeight * sc - r.height;
    const x0 = e.clientX, y0 = e.clientY, p0 = s.graphic.focus ? { ...s.graphic.focus } : { x: 50, y: 50 }, clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
    let p = p0;
    const mv = (ev) => { p = { x: overX > 1 ? clamp(p0.x - ((ev.clientX - x0) / overX) * 100) : p0.x, y: overY > 1 ? clamp(p0.y - ((ev.clientY - y0) / overY) * 100) : p0.y }; img.style.objectPosition = `${p.x}% ${p.y}%`; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (p.x !== p0.x || p.y !== p0.y) structural((o) => { if (o.graphic) { if (p.x === 50 && p.y === 50) delete o.graphic.focus; else o.graphic.focus = p; } }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  // „Bild beschriften“: Punkte auf dem Bild verschieben
  const onPin = (e) => {
    const pin = e.target.closest && e.target.closest('.pinedit .lpin'), box = pin && pin.closest('.lblbox'), wrap = pin && pin.closest('.pinedit');
    if (!pin || !box || !wrap) return;
    e.preventDefault();
    const r = box.getBoundingClientRect(), path = wrap.dataset.pins, i = +pin.dataset.pin, clamp = (v) => Math.max(2, Math.min(98, Math.round(v * 10) / 10));
    let p = null;
    const mv = (ev) => { p = { x: clamp(((ev.clientX - r.left) / Math.max(1, r.width)) * 100), y: clamp(((ev.clientY - r.top) / Math.max(1, r.height)) * 100) }; pin.style.left = `${p.x}%`; pin.style.top = `${p.y}%`; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); pin.classList.remove('moving');
      if (p) { const obj = formRoot(), it = obj && (getAt(obj, path) || [])[i]; if (it) { snap(); it.x = p.x; it.y = p.y; changed(); } } };
    pin.classList.add('moving');
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  document.addEventListener('pointerdown', onPin);
  document.addEventListener('pointerdown', onCrop);
  const undel = [delegate(document.body, 'click', actions), () => document.removeEventListener('pointerdown', onCrop), () => document.removeEventListener('pointerdown', onPin)];

  const onKey = (e) => {
    if (document.querySelector('#ov .ovbox')) return;
    const k = e.key.toLowerCase(), typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); flush(); }
    else if ((e.ctrlKey || e.metaKey) && !typing && k === 'z' && !e.shiftKey) { e.preventDefault(); actions.undo(); }
    else if ((e.ctrlKey || e.metaKey) && !typing && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); actions.redo(); }
  };
  document.addEventListener('keydown', onKey);
  // Fenster wird geschlossen: letzte Änderungen noch losschicken
  const onUnload = () => { if (dirty && L) try { fetch(`/api/host/lessons/${L.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(L), keepalive: true }); } catch { /* zu groß für keepalive */ } };
  window.addEventListener('beforeunload', onUnload);

  // ---------- Laden ----------
  (async () => {
    try { L = await api(`/lessons/${lessonId}`); } catch (e) { toast(e.message || 'Lektion nicht gefunden', 'err'); onClose(); return; }
    if (!alive) return;
    sel = L.slides[0] ? L.slides[0].id : 'lesson';
    runChecks();
    renderAll();
    layoutPreview();
    // Liegt die Lektion in einer Themenserie, zeigt das Formular der Lektion ihren Platz darin (davor / danach)
    try {
      const inSeries = await api(`/lessons/${lessonId}/series`);
      const pick = inSeries.find((x) => x.id === seriesId) || inSeries[0];
      if (pick) serCtx = await api(`/series/${pick.id}/context?lesson=${lessonId}`);
      if (alive && serCtx && sel === 'lesson') renderForm();
    } catch { /* ohne Hinweis */ }
  })();

  return {
    destroy() {
      alive = false;
      if (window.plenumFlush === flush) delete window.plenumFlush;
      if (dirty) save();
      clearTimeout(checkTimer); clearTimeout(pvTimer);
      undel.forEach((f) => f());
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('message', onMsg);
      window.removeEventListener('beforeunload', onUnload);
      ro.disconnect();
    },
  };
}
