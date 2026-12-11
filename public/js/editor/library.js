// Bibliothek: Lektionen verwalten, präsentieren, importieren, mit KI erstellen
import { html, raw, delegate, toast, whenStr } from '../core/dom.js';
import { ic, logo } from '../core/icons.js';
import { overlay, closeOv, ask, askKeep } from '../core/overlay.js';
import { download } from '../core/api.js';
import { colorOf, iconGfx } from '../core/parts.js';
import { LIBRARY, libSvg } from '/shared/graphics.js';
import { COLORS, COLOR_NAMES, ICON_NAMES } from '/shared/palette.js';
import { norm, de, byGrade, SORTS, AUTO_COLORS as AUTO, sortLessons } from './libutil.js';
import { miniMap } from './seriesmap.js';
import { stackHtml, openHtml, flyOpen, flyClose } from './libstack.js';
import { planCardHtml, planOpenHtml, attachPlanDrag } from './libplan.js';
import { LOOK_IMAGE_MAX } from '/shared/series.js';
import { CARD_IMAGE_MAX } from '/shared/schema.js';

export function createLibrary({ root, api, socket, info, onPresent, onEdit, onResume, init = {} }) {
  let lessons = [], series = [], plans = [], presenting = null;
  // Jahresplan, der gerade bearbeitet wird: { P (Arbeitskopie), fresh, touched, timer, saving, err }
  let planEdit = null, offPlanDrag = null;
  const planOf = (p) => (planEdit && planEdit.P.id === p.id ? planEdit.P : p);
  let edit = null, offDrag = null; // Themenserie, die gerade in der Übersicht bearbeitet wird (seriesedit.js)
  let pendingOpen = init.open || '';
  let freshSeries = ''; // eben neu angelegte Serie: Wird sie ohne Änderung geschlossen, fragt „Fertig“ nach
  // Ansicht der Bibliothek: Filter nach Fach und Schulstufe, Sortierung (wird am Gerät gemerkt)
  const VIEW_KEY = 'plenum.library';
  // kind: 'all' | 'series' | 'lessons' (was gezeigt wird); open: ID der aufgefächerten Themenserie
  // plan: ID des aufgeklappten Jahresplans
  const view = { subject: '', grade: '', sort: 'updated', kind: 'all', open: '', plan: '' };
  try { Object.assign(view, JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')); } catch { /* Standard */ }
  if (!['all', 'series', 'lessons'].includes(view.kind)) view.kind = 'all';
  const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* egal */ } };
  const distinct = (key, cmp) => [...new Set([...lessons, ...series].map((l) => (l[key] || '').trim()).filter(Boolean))].sort(cmp);
  // Stichwortsuche: alle Wörter müssen vorkommen – in Titel, Fach, Schulstufe, Beschreibung oder im Text einer Folie.
  // Groß-/Kleinschreibung, Akzente und Umlaut-Punkte spielen keine Rolle („blatter“ findet „Blätter“; „blaetter“ nicht).
  let query = '', lastImportText = ''; // zuletzt eingefügter Import-Text (für „Zurück“ aus der Vorschau)
  const words = () => norm(query).split(/\s+/).filter(Boolean);
  // null = kein Treffer; sonst { slides: [Foliennummern mit Treffer], snippet: Textstelle der ersten Folie }
  function hit(L, ws) {
    if (!ws.length) return {};
    const head = norm([L.title, L.subject, L.grade, L.desc].join(' ')), texts = (L.texts || []).map(norm);
    if (!ws.every((w) => head.includes(w) || texts.some((t) => t.includes(w)))) return null;
    const inSlides = ws.filter((w) => !norm(L.title).includes(w)); // was schon im Titel steht, braucht keinen Hinweis
    const slides = [];
    texts.forEach((t, i) => { if (inSlides.some((w) => t.includes(w))) slides.push(i); });
    if (!inSlides.length || !slides.length) return {};
    const t = texts[slides[0]], w = inSlides.find((x) => t.includes(x)), at = t.indexOf(w), raw0 = L.texts[slides[0]];
    const from = Math.max(0, at - 36), to = Math.min(raw0.length, at + w.length + 48);
    return { slides: slides.map((i) => i + 1), snippet: `${from ? '…' : ''}${raw0.slice(from, to).trim()}${to < raw0.length ? '…' : ''}` };
  }
  const HITS = new Map();
  // Welche Lektionen liegen in einer Themenserie? Sie stehen in der Übersicht nur im Stapel ihrer Serie.
  const lessonsById = () => Object.fromEntries(lessons.map((l) => [l.id, l]));
  const seriesOf = (id) => series.filter((s) => s.cards.some((c) => c.lesson === id));
  // Gemischte Liste der Übersicht: Serien (als Stapel) und Lektionen ohne Serie – gemeinsam gefiltert und sortiert.
  // Mit Suchbegriff erscheinen die Treffer flach: auch Lektionen aus Serien (mit Marke) und Serien, deren Titel oder Beschreibung passt.
  function visible() {
    const ws = words(), q = ws.length > 0, by = lessonsById();
    HITS.clear();
    const inSeries = new Set([...series.flatMap((s) => s.cards.map((c) => c.lesson).filter(Boolean)), ...(edit ? edit.meta().cards.map((c) => c.lesson).filter(Boolean) : [])]);
    const inPlan = new Set(plans.flatMap((p) => planOf(p).items.map((x) => x.series)));
    const out = [];
    if (view.kind !== 'series') lessons.forEach((l) => {
      if (!q && inSeries.has(l.id)) return;
      if ((view.subject && (l.subject || '').trim() !== view.subject) || (view.grade && (l.grade || '').trim() !== view.grade)) return;
      const h = hit(l, ws);
      if (!h) return;
      HITS.set(l.id, h);
      out.push({ kind: 'lesson', L: l, title: l.title, subject: l.subject || '', grade: l.grade || '', updatedAt: String(l.updatedAt || '') });
    });
    if (view.kind !== 'lessons') series.forEach((s) => {
      if (!q && inPlan.has(s.id)) return; // steht im Stapel ihres Jahresplans
      const own = s.cards.map((c) => by[c.lesson]).filter(Boolean);
      // Filter: Fach bzw. Schulstufe der Serie – oder einer ihrer Lektionen
      const has = (key, v) => !v || ((s[key] || '').trim() ? (s[key] || '').trim() === v : own.some((l) => (l[key] || '').trim() === v));
      if (!has('subject', view.subject) || !has('grade', view.grade)) return;
      if (q && !ws.every((w) => norm([s.title, s.subject, s.grade, s.description, ...s.cards.filter((c) => !by[c.lesson]).map((c) => c.title)].join(' ')).includes(w))) return;
      out.push({ kind: 'series', S: s, title: s.title, subject: s.subject || '', grade: s.grade || '', updatedAt: [String(s.updatedAt || ''), ...own.map((l) => String(l.updatedAt || ''))].sort().pop() });
    });
    // Jahrespläne: Fach bzw. Schulstufe des Plans – oder einer seiner Serien
    if (view.kind !== 'lessons') plans.map(planOf).forEach((p) => {
      const own = p.items.map((x) => series.find((s) => s.id === x.series)).filter(Boolean);
      const has = (key, v) => !v || ((p[key] || '').trim() ? (p[key] || '').trim() === v : own.some((s) => (s[key] || '').trim() === v));
      if (!has('subject', view.subject) || !has('grade', view.grade)) return;
      if (q && !ws.every((w) => norm([p.title, p.subject, p.grade, p.description].join(' ')).includes(w))) return;
      out.push({ kind: 'plan', P: p, title: p.title, subject: p.subject || '', grade: p.grade || '', updatedAt: [String(p.updatedAt || ''), ...own.map((s) => String(s.updatedAt || ''))].sort().pop() });
    });
    return sortLessons(out, view.sort);
  }
  const undel = [];

  async function load() {
    try { [lessons, info, series, plans] = await Promise.all([api('/lessons'), api('/info'), api('/series'), api('/plans')]); presenting = info.presenting; } catch (e) { toast(e.message, 'err'); }
    render();
  }
  // Aussehen der Karte: eigene Farbe (sonst reihum) und Grafik (Illustration oder Symbol)
  const colVars = (c) => `--c:${c.c};--c-s:${c.s};--c-d:${c.d};--c-l:${c.l}`;
  const gfx = (src) => (src.startsWith('lib:') ? libSvg(src.slice(4)) : iconGfx(src.slice(5)));
  const cardImg = (src, pos) => html`<img src="${src}" alt="" draggable="false" style="object-position:${pos ? pos.x : 50}% ${pos ? pos.y : 50}%">`;
  // Ausschnitt eines eigenen Bildes wählen: das Bild in der Vorschau ziehen (nur in der Richtung, in der es übersteht)
  function cropDrag(box, selector, st) {
    box.addEventListener('pointerdown', (e) => {
      const img = e.target.closest(selector);
      if (!img || !img.naturalWidth) return;
      e.preventDefault();
      const r = img.getBoundingClientRect(), sc = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
      const overX = img.naturalWidth * sc - r.width, overY = img.naturalHeight * sc - r.height, x0 = e.clientX, y0 = e.clientY, p0 = { ...st.pos };
      const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
      const mv = (ev) => { st.pos = { x: overX > 1 ? clamp(p0.x - ((ev.clientX - x0) / overX) * 100) : p0.x, y: overY > 1 ? clamp(p0.y - ((ev.clientY - y0) / overY) * 100) : p0.y }; img.style.objectPosition = `${st.pos.x}% ${st.pos.y}%`; };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); img.classList.remove('moving'); };
      img.classList.add('moving');
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  }
  function card(L, i, o = {}) {
    const st = L.lastState, h = HITS.get(L.id), own = L.card && L.card.color, c = colorOf(own || AUTO[i % AUTO.length]);
    return html`<article class="lcard${o.plain ? '' : ' anim'}${own ? ' tint' : ''}" data-color="${own || ''}" data-lesson="${L.id}" draggable="${o.drag ? 'true' : 'false'}" style="--i:${i};--lc:${c.c};--lcs:${c.s}"><div class="lc-band"></div><div class="lc-body">
      <div class="lc-top"><div class="lc-tt"><div class="lc-meta">${[L.subject, L.grade].filter(Boolean).join(' · ') || 'Lektion'}</div><h3>${L.title}</h3></div>
        ${L.card && (L.card.graphic || L.card.imgv) ? html`<button type="button" class="lc-gfx${L.card.imgv ? ' photo' : ''}" style="${colVars(c)}" data-action="look" data-id="${L.id}" title="Farbe und Bild ändern" aria-label="Farbe und Bild von „${L.title}“ ändern">${L.card.imgv ? cardImg(`/api/host/lessons/${L.id}/cardimage?v=${L.card.imgv}`, L.card.pos) : raw(gfx(L.card.graphic))}</button>` : ''}</div>
      ${L.desc ? html`<p class="lc-desc">${L.desc}</p><button type="button" class="lc-more" data-action="descMore" data-id="${L.id}" hidden>mehr anzeigen</button>` : ''}
      <div class="lc-info">${ic('list')}${L.slides} ${L.slides === 1 ? 'Folie' : 'Folien'}${L.handout ? ' · Merkblatt' : ''} · geändert ${whenStr(L.updatedAt)}</div>
      ${o.chip ? html`<button type="button" class="lc-chip" data-action="openStack" data-id="${o.chip.id}" title="Themenserie aufklappen">${ic('puzzle')}<span>in „${o.chip.title}“</span></button>` : ''}
      ${L.todo ? html`<button type="button" class="lc-todo" data-action="edit" data-id="${L.id}" title="Im Editor öffnen – die betroffenen Folien sind dort markiert">${ic('alert')}<span><b>${L.todo === 1 ? '1 Folie ist' : `${L.todo} Folien sind`} noch unvollständig</b> – z. B. fehlt die Adresse eines Videos oder Hörbeispiels</span></button>` : ''}
      ${h && h.slides ? html`<div class="lc-hit">${ic('search')}<span><b>Folie ${h.slides.slice(0, 4).join(', ')}${h.slides.length > 4 ? ` und ${h.slides.length - 4} weitere` : ''}:</b> ${h.snippet}</span></div>` : ''}
      ${st ? html`<div class="lc-state">${ic('save')}Letzter Stand: <b>${st.name}</b> · ${whenStr(st.savedAt)}</div>` : ''}</div>
      ${o.bare ? '' : html`<div class="lc-actions"><button class="btn primary" data-action="present" data-id="${L.id}">${ic('play')}Präsentieren</button><button class="btn" data-action="presentBoard" data-id="${L.id}" title="An der Tafel präsentieren – ohne Geräte der Klasse, mit Glücksrad">${ic('monitor')}Tafel</button><button class="btn icon" data-action="edit" data-id="${L.id}" title="Bearbeiten" aria-label="„${L.title}“ bearbeiten">${ic('edit')}</button>
        <button class="btn icon" data-action="more" data-id="${L.id}" data-series="${o.series || ''}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${L.title}">${ic('more')}</button></div>`}</article>`;
  }
  function toolbar() {
    const subjects = distinct('subject', de), grades = distinct('grade', byGrade);
    if (view.subject && !subjects.includes(view.subject)) view.subject = '';
    if (view.grade && !grades.includes(view.grade)) view.grade = '';
    const sel = (id, label, cur, all, opts) => html`<label class="libsel"><span>${label}</span><select class="field" data-change="${id}">${all ? html`<option value="">${all}</option>` : ''}${opts.map(([v, l]) => html`<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`)}</select></label>`;
    return html`<div class="libbar"><label class="libsel libsearch"><span>Suchen</span><span class="ls-box">${ic('search')}<input class="field" type="search" id="libsearch" value="${query}" placeholder="Stichwort, z. B. Photosynthese" autocomplete="off" spellcheck="false" aria-label="Lektionen und Themenserien nach Stichwörtern durchsuchen" title="Durchsucht Titel, Fach, Schulstufe und die Texte aller Folien (Strg+F)"></span></label>${sel('fSubject', 'Fach', view.subject, 'Alle Fächer', subjects.map((s) => [s, s]))}${sel('fGrade', 'Schulstufe', view.grade, 'Alle Schulstufen', grades.map((s) => [s, s]))}${sel('fSort', 'Sortieren nach', view.sort, '', SORTS)}
      ${series.length ? html`<div class="libsel libkind"><span>Anzeigen</span><div class="segctl" role="group" aria-label="Anzeigen">${[['all', 'Alles'], ['series', 'Serien'], ['lessons', 'Einzelne Lektionen']].map(([v, l]) => html`<button type="button" class="${view.kind === v ? 'on' : ''}" data-action="kind" data-v="${v}" aria-pressed="${view.kind === v ? 'true' : 'false'}">${l}</button>`)}</div></div>` : ''}
      ${view.subject || view.grade || view.kind !== 'all' ? html`<button class="btn" data-action="clearFilter">${ic('x')}Filter zurücksetzen</button>` : ''}</div>`;
  }
  // Karten und Stapel; bei Sortierung nach Fach oder Schulstufe mit Gruppenüberschriften
  const gridHtml = () => html`${toolbar()}<div id="libresults">${resultsHtml()}</div>`;
  const stackCtx = () => ({ by: lessonsById(), cover: (s, k, c) => coverHtml(s, k, c, lessonsById()), card });
  function resultsHtml() {
    const list = visible(), q = query.trim(), filtered = view.subject || view.grade || view.kind !== 'all';
    if (!list.length) return html`<div class="empty card">${ic('search')}<h3>${q ? `Nichts enthält „${q}“` : 'Nichts passt zu diesem Filter'}</h3>
      <p>${q && filtered ? 'Gesucht wurde nur in der gefilterten Auswahl. ' : ''}${q ? html`<button class="btn" data-action="clearSearch">${ic('x')}Suche löschen</button> ` : ''}${filtered ? html`<button class="btn" data-action="clearFilter">Filter zurücksetzen</button>` : ''}</p></div>`;
    const nL = list.filter((x) => x.kind === 'lesson').length, nS = list.length - nL;
    const count = q ? html`<p class="libcount" role="status">${[nL ? `${nL} ${nL === 1 ? 'Lektion' : 'Lektionen'}` : '', nS ? `${nS} ${nS === 1 ? 'Themenserie' : 'Themenserien'}` : ''].filter(Boolean).join(' und ')} ${list.length === 1 ? 'enthält' : 'enthalten'} „${q}“ <button class="btn" data-action="clearSearch">${ic('x')}Suche löschen</button></p>` : '';
    const ctx = stackCtx();
    let i = 0;
    // Lektion aus einer Serie (nur bei der Suche sichtbar): Marke mit dem Namen der Serie
    const sHtml = (S, n) => { const ed = edit && edit.id === S.id; return S.id === view.open ? openHtml(ed ? edit.meta() : S, n, { ...ctx, edit: ed ? edit.state() : null }) : stackHtml(S, n, ctx); };
    const sby = Object.fromEntries(series.map((s) => [s.id, s]));
    const pctx = (p) => ({ sby, by: ctx.by, sColor: (S, k) => colorOf((S.look && S.look.color) || AUTO[k % AUTO.length]), stack: (S, k) => stackHtml(S, k, ctx), open: (S, k) => sHtml(S, k), openId: view.open,
      edit: planEdit && planEdit.P.id === p.id ? planState() : null });
    const planOpen = (x) => x.kind === 'plan' && x.P.id === view.plan && !q;
    const one = (x) => { const n = i++; if (x.kind === 'plan') return planOpen(x) ? planOpenHtml(x.P, n, pctx(x.P)) : planCardHtml(x.P, n, pctx(x.P)); if (x.kind === 'series') return sHtml(x.S, n); const ss = seriesOf(x.L.id); return card(x.L, n, { chip: ss[0] || null, drag: !ss.length }); };
    const key = view.sort === 'subject' ? 'subject' : view.sort === 'grade' ? 'grade' : '';
    const grid = (items) => { const out = []; let row = []; const flush = () => { if (row.length) { out.push(html`<div class="lgrid">${row}</div>`); row = []; } }; items.forEach((x) => { if ((x.kind === 'series' && x.S.id === view.open) || planOpen(x)) { flush(); out.push(one(x)); } else row.push(one(x)); }); flush(); return out; };
    if (!key) return html`${count}${grid(list)}`;
    const groups = [];
    list.forEach((x) => { const name = (x[key] || '').trim() || (key === 'subject' ? 'Ohne Fach' : 'Ohne Schulstufe'); const g = groups[groups.length - 1]; if (g && g.name === name) g.items.push(x); else groups.push({ name, items: [x] }); });
    return html`${count}${groups.map((g) => html`<h2 class="libgroup">${g.name}<small>${g.items.length}</small></h2>${grid(g.items)}`)}`;
  }
  const paint = () => root.querySelectorAll('.lc-desc').forEach((p) => { const b = p.nextElementSibling; if (b && b.classList.contains('lc-more')) b.hidden = p.scrollHeight <= p.clientHeight + 1; });
  const onResize = () => paint();
  window.addEventListener('resize', onResize);
  // Nur die Trefferliste neu zeichnen (beim Tippen behält das Suchfeld den Fokus; beim Auf- und Zuklappen bleibt die Seite stehen)
  function redrawResults() { const box = root.querySelector('#libresults'); if (box) { box.innerHTML = String(resultsHtml()); paint(); } else render(); }
  function searchNow(v) { query = v; redrawResults(); }
  // ---------- Stapel auf- und zuklappen ----------
  function openStack(id, fromEl) {
    if (!series.some((s) => s.id === id)) return;
    const from = fromEl ? fromEl.getBoundingClientRect() : null;
    if (query) { query = ''; const inp = root.querySelector('#libsearch'); if (inp) inp.value = ''; }
    if (view.kind === 'lessons') { view.kind = 'all'; view.open = id; saveView(); render(); }
    else { view.open = id; saveView(); redrawResults(); }
    const panel = root.querySelector(`.sopen[data-open="${id}"]`);
    if (!panel) return;
    flyOpen(panel, from);
    const r = panel.getBoundingClientRect();
    if (r.top < 70 || r.top > innerHeight * 0.55) panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function closeStack() {
    const id = view.open, panel = root.querySelector('.sopen');
    if (!id || edit) return;
    const done = () => { if (view.open !== id) return; view.open = ''; saveView(); redrawResults(); const st = root.querySelector(`.sstack[data-stack="${id}"]`); if (st) { st.classList.add('pop'); const b = st.querySelector('[data-action="openStack"]'); if (b) b.focus({ preventScroll: true }); } };
    if (panel) flyClose(panel, done); else done();
  }
  // ---------- Jahresplan: aufklappen, bearbeiten, speichern ----------
  const planState = () => ({ status: planEdit.err ? `Nicht gespeichert – ${planEdit.err}` : planEdit.timer || planEdit.saving ? 'Speichert …' : 'Gespeichert', error: !!planEdit.err });
  const paintPlan = () => { const el = root.querySelector('#plstatus'); if (el && planEdit) { const st = planState(); el.textContent = st.status; el.classList.toggle('err', st.error); } };
  async function planSaveNow() {
    const e = planEdit; if (!e) return;
    clearTimeout(e.timer); e.timer = null; e.saving = true; paintPlan();
    try { const r = await api(`/plans/${e.P.id}`, { method: 'PUT', body: e.P }); e.P.updatedAt = r.updatedAt; e.err = ''; } catch (err) { e.err = err.message || 'Fehler'; }
    e.saving = false; paintPlan();
  }
  const planSave = () => { planEdit.touched = true; clearTimeout(planEdit.timer); planEdit.timer = setTimeout(planSaveNow, 500); paintPlan(); };
  // Änderung an der Reihenfolge oder den Einträgen: speichern und neu zeichnen
  const planChange = (fn) => { if (!planEdit) return; fn(planEdit.P); planSave(); redrawResults(); };
  async function planStop(reload = true) {
    if (!planEdit) return;
    const e = planEdit;
    if (e.timer) await planSaveNow();
    planEdit = null;
    if (offPlanDrag) { offPlanDrag(); offPlanDrag = null; }
    if (reload) await load();
  }
  async function planStart(id, fresh = false) {
    if (planEdit && planEdit.P.id === id) return;
    await stopEdit(false); await planStop(false);
    let P;
    try { P = await api(`/plans/${id}`); } catch (e) { toast(e.message, 'err'); return; }
    planEdit = { P, fresh, touched: false, timer: null, saving: false, err: '' };
    offPlanDrag = attachPlanDrag(root, { title: (entry) => { const it = P.items.find((x) => x.id === entry), S = it && series.find((s) => s.id === it.series); return S ? S.title : ''; },
      move: (entry, target, after) => planChange((p) => { const k = p.items.findIndex((x) => x.id === entry); if (k < 0) return; const [it] = p.items.splice(k, 1); const t = p.items.findIndex((x) => x.id === target); p.items.splice(t < 0 ? p.items.length : t + (after ? 1 : 0), 0, it); }) });
    query = ''; view.plan = id; view.open = ''; if (view.kind === 'lessons') view.kind = 'all';
    saveView(); render();
    const panel = root.querySelector('.popen.editing');
    if (panel) { const r = panel.getBoundingClientRect(); if (r.top < 70 || r.top > innerHeight * 0.4) panel.scrollIntoView({ block: 'start' }); const f = panel.querySelector('[data-pl="title"]'); if (f && fresh) { f.focus(); f.select(); } }
  }
  const onPlInput = (e) => {
    const d = e.target && e.target.dataset ? e.target.dataset : {};
    if (!planEdit || !(d.pl || d.plspan)) return;
    if (d.pl && ['title', 'subject', 'grade', 'description'].includes(d.pl)) planEdit.P[d.pl] = e.target.value;
    else if (d.plspan) { const it = planEdit.P.items.find((x) => x.id === d.plspan); if (it) it.span = e.target.value; }
    planSave();
  };
  root.addEventListener('input', onPlInput);
  undel.push(() => root.removeEventListener('input', onPlInput));
  const planOfSeries = (sid) => plans.map(planOf).find((p) => p.items.some((x) => x.series === sid)) || null;

  // ---------- Themenserie in der Übersicht bearbeiten ----------
  const paintStatus = () => {
    if (!edit) return;
    const st = edit.state(), el = root.querySelector('#sestatus'), u = root.querySelector('[data-action="seUndo"]'), r = root.querySelector('[data-action="seRedo"]');
    if (el) { el.textContent = st.status; el.classList.toggle('err', st.error); }
    if (u) u.disabled = !st.canUndo; if (r) r.disabled = !st.canRedo;
  };
  async function stopEdit(reload = true) {
    if (!edit) return;
    const e = edit; edit = null;
    if (offDrag) { offDrag(); offDrag = null; }
    try { await e.flush(); } catch { /* wird beim nächsten Öffnen sichtbar */ }
    e.destroy();
    if (reload) await load();
  }
  async function startEdit(id) {
    if (edit && edit.id === id) return;
    await stopEdit(false);
    const base = series.find((s) => s.id === id);
    if (!base) return;
    try { const { createSeriesEdit } = await import('./seriesedit.js'); edit = await createSeriesEdit({ api, base, lessons: () => lessons, onChange: redrawResults, onStatus: paintStatus }); }
    catch (e) { toast(e.message, 'err'); return; }
    offDrag = edit.attach(root);
    query = ''; view.open = id; if (view.kind === 'lessons') view.kind = 'all';
    saveView(); render();
    const panel = root.querySelector('.sopen.editing');
    if (panel) { const r = panel.getBoundingClientRect(); if (r.top < 70 || r.top > innerHeight * 0.4) panel.scrollIntoView({ block: 'start' }); const f = panel.querySelector('[data-se="title"]'); if (f && /^Neue Themenserie$/.test(f.value)) { f.focus(); f.select(); } }
  }
  const onSeInput = (e) => { const k = e.target && e.target.dataset ? e.target.dataset.se : ''; if (k && edit) edit.ops.setMeta(k, e.target.value); };
  root.addEventListener('input', onSeInput);
  undel.push(() => root.removeEventListener('input', onSeInput));
  // Kopf der Serienkarte: eigenes Bild, Grafik (Illustration/Symbol) oder – ohne Auswahl – die kleine Vorschau der Abfolge
  const coverHtml = (s, k, c, by, imgSrc) => (imgSrc || k.imgv ? html`<div class="scover photo"><img src="${imgSrc || `/api/host/series/${s.id}/image?v=${k.imgv}`}" alt="" draggable="false" style="object-position:${k.pos ? k.pos.x : 50}% ${k.pos ? k.pos.y : 50}%"></div>`
    : k.graphic ? html`<div class="scover gfxc" style="${colVars(c)}">${raw(gfx(k.graphic))}</div>` : miniMap(s, by));
  // Bild für die Übersicht verkleinern (höchstens 720 px breit) und als WebP einbetten
  async function coverImage(file, sizes = [[720, 0.82], [560, 0.75], [420, 0.7]], limit = LOOK_IMAGE_MAX) {
    if (!file || !/^image\//.test(file.type)) { toast('Bitte eine Bilddatei wählen (PNG, JPG, GIF, WebP).', 'err'); return null; }
    try {
      // als data:-Adresse lesen – blob:-Adressen lässt die Sicherheitsrichtlinie der Seite (CSP) für Bilder nicht zu
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Die Datei konnte nicht gelesen werden.')); r.readAsDataURL(file); });
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Das Bild konnte nicht gelesen werden.')); im.src = url; });
      for (const [max, q] of sizes) {
        const f = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * f)); cv.height = Math.max(1, Math.round(img.height * f));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const data = cv.toDataURL('image/webp', q).split(',')[1];
        if (data.length <= limit) return { mime: 'image/webp', data, w: cv.width, h: cv.height };
      }
      toast('Das Bild ist zu groß.', 'err'); return null;
    } catch (e) { toast(e.message, 'err'); return null; }
  }
  // Bild aus einer freien Bildbibliothek (Karte, Deckblatt): Hier gibt es keine Bildunterschrift – Urheber und Lizenz werden angesagt
  async function webImage(use) {
    const { openImageSearch } = await import('./imagesearch.js');
    openImageSearch({ api, onPick: async ({ file, credit }) => { await use(file, credit); if (credit) toast(`${credit} – in der Übersicht ohne Quellenangabe; bitte nur für dich verwenden.`); } });
  }
  // Neues Bild der Karte auch auf die Titelfolie? Immer mit Rückfrage – auch wenn die Titelfolie schon eine Grafik hat.
  async function titleFromCard(id, file, credit) {
    try {
      const full = await api(`/lessons/${id}`), s = full.slides.find((x) => x.type === 'title');
      if (!s) return;
      if (!(await ask('Bild auch auf der Titelfolie verwenden?', `Das neue Bild der Karte kann auch auf der Titelfolie der Lektion erscheinen.${s.graphic ? ' Die bisherige Grafik der Titelfolie wird dabei ersetzt.' : ''}`, { ok: 'Ja, übernehmen', cancel: 'Nein' }))) return;
      const { fileToMedia } = await import('./imgutil.js'), m = await fileToMedia(file);
      if (!m) { toast('Das Bild konnte nicht für die Titelfolie übernommen werden.', 'err'); return; }
      const old = s.graphic || {};
      full.media = { ...(full.media || {}), [m.id]: m.media };
      s.graphic = { src: `media:${m.id}`, pos: old.pos || 'right', size: old.size || 'm', ...(credit ? { caption: credit } : {}) };
      await api(`/lessons/${id}`, { method: 'PUT', body: full });
      toast('Das Bild steht jetzt auch auf der Titelfolie.'); load();
    } catch (err) { toast(err.message, 'err'); }
  }
  // ---------- Bild und Farbe einer Themenserie ----------
  function showSeriesLook(S) {
    if (!S) return;
    const k0 = S.look || {};
    // image: undefined = vorhandenes Bild behalten, null = keines, Objekt = neu gewählt
    const st = { color: k0.color || '', graphic: k0.graphic || '', image: k0.imgv ? undefined : null, pos: k0.pos ? { ...k0.pos } : { x: 50, y: 50 } };
    let tab = st.image !== null ? 'own' : st.graphic.startsWith('icon:') ? 'icon' : 'lib';
    const groups = [...new Set(LIBRARY.map((g) => g.group))], by = lessonsById();
    const hasImg = () => st.image !== null;
    const none = () => html`<button type="button" class="gopt gnone${st.graphic || hasImg() ? '' : ' on'}" data-gsel="" title="Ohne Bild – die Karte zeigt die Vorschau der Abfolge">${ic('x')}<small>Ohne Bild</small></button>`;
    const pane = () => (tab === 'own'
      ? html`<div class="gown"><button type="button" class="matdrop" data-gpick="1">${ic('upload')}<span><b>${hasImg() ? 'Anderes Bild auswählen' : 'Bild auswählen'}</b><small>Klicken, hierher ziehen oder mit Strg+V einfügen (PNG, JPG, GIF, WebP). Es wird verkleinert in der Serie gespeichert.</small></span></button>
          <button type="button" class="matdrop web" data-gweb="1">${ic('globe')}<span><b>Im Internet suchen</b><small>Freie Bilder aus Wikimedia Commons und Openverse – Urheber und Lizenz werden mit übernommen.</small></span></button>
          ${hasImg() ? html`<p class="covertip">${ic('grip')}<span><b>Ausschnitt wählen:</b> Ziehe das Bild oben in der Vorschau, bis der passende Teil zu sehen ist. <button type="button" class="btn" data-center="1">Mittig</button></span></p><button type="button" class="btn" data-gsel="">${ic('trash')}Bild entfernen</button>` : ''}
          <p class="muted small">Bitte nur Bilder verwenden, die du verwenden darfst (eigene Fotos, freie Lizenzen).</p></div>`
      : tab === 'icon' ? html`<div class="gpgrid icons">${none()}${ICON_NAMES.map((n) => html`<button type="button" class="gopt${!hasImg() && st.graphic === 'icon:' + n ? ' on' : ''}" data-gsel="icon:${n}" title="${n}" aria-label="Symbol ${n}">${raw(iconGfx(n))}</button>`)}</div>`
        : html`<div class="gpgrid">${none()}${groups.map((gr) => html`<h4>${gr}</h4>${LIBRARY.filter((g) => g.group === gr).map((g) => html`<button type="button" class="gopt${!hasImg() && st.graphic === 'lib:' + g.name ? ' on' : ''}" data-gsel="lib:${g.name}" title="${g.label}">${raw(libSvg(g.name))}<small>${g.label}</small></button>`)}`)}</div>`);
    const preview = () => { const c = colorOf(st.color || 'indigo'), k = { graphic: hasImg() ? '' : st.graphic, imgv: st.image === undefined ? k0.imgv : '', pos: st.pos };
      return html`<div class="lcard serieslist lookcard${st.color ? ' tint' : ''}" style="--lc:${c.c};--lcs:${c.s}"><div class="lc-band"></div><div class="sminibtn">${coverHtml(S, k, c, by, st.image ? `data:${st.image.mime};base64,${st.image.data}` : '')}</div><div class="lc-body"><div class="lc-meta">${[S.subject, S.grade].filter(Boolean).join(' · ') || 'Themenserie'}</div><h3>${S.title}</h3></div></div>`; };
    const body = () => html`<h2>Bild und Farbe</h2><p class="ov-sub">So erscheint die Themenserie in der Übersicht.</p>
      <div class="lookbox" style="${colVars(colorOf(st.color || 'indigo'))}"><div class="looktop">${preview()}<div><div class="fl-l">Farbe</div><div class="swatches lookcols"><button type="button" class="swt auto${st.color ? '' : ' on'}" data-col="" title="Automatisch (reihum)" aria-label="Farbe automatisch"></button>${COLOR_NAMES.map((n) => html`<button type="button" class="swt${st.color === n ? ' on' : ''}" style="--sw:${COLORS[n].c}" data-col="${n}" title="${COLORS[n].name}" aria-label="Farbe ${COLORS[n].name}"></button>`)}</div></div></div>
        <div class="fl-l">Bild</div><div class="segctl gtabs"><button type="button" class="${tab === 'lib' ? 'on' : ''}" data-gtab="lib">${ic('spark')}Illustrationen</button><button type="button" class="${tab === 'icon' ? 'on' : ''}" data-gtab="icon">${ic('star')}Symbole</button><button type="button" class="${tab === 'own' ? 'on' : ''}" data-gtab="own">${ic('upload')}Eigenes Bild</button></div>
        <div class="gpane lookpane short">${pane()}</div></div>
      <input type="file" id="slFile" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" hidden>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-look="save">${ic('check')}Übernehmen</button></div>`;
    const box = overlay(body(), { wide: true });
    const redraw = () => { const p = box.querySelector('.lookpane'), top = p ? p.scrollTop : 0; box.innerHTML = String(body()); const q = box.querySelector('.lookpane'); if (q) q.scrollTop = top; };
    const useFile = async (f) => { const im = await coverImage(f); if (im) { st.image = im; st.graphic = ''; st.pos = { x: 50, y: 50 }; tab = 'own'; redraw(); } };
    box.addEventListener('click', (e) => { if (e.target.closest('[data-gweb]')) webImage(useFile); });
    // Ausschnitt: das Bild in der Vorschau ziehen. Verschoben wird nur in der Richtung, in der das Bild übersteht.
    box.addEventListener('pointerdown', (e) => {
      const img = e.target.closest('.lookcard .scover.photo img');
      if (!img || !img.naturalWidth) return;
      e.preventDefault();
      const r = img.getBoundingClientRect(), sc = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
      const overX = img.naturalWidth * sc - r.width, overY = img.naturalHeight * sc - r.height, x0 = e.clientX, y0 = e.clientY, p0 = { ...st.pos };
      const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
      const mv = (ev) => { st.pos = { x: overX > 1 ? clamp(p0.x - ((ev.clientX - x0) / overX) * 100) : p0.x, y: overY > 1 ? clamp(p0.y - ((ev.clientY - y0) / overY) * 100) : p0.y }; img.style.objectPosition = `${st.pos.x}% ${st.pos.y}%`; };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); img.classList.remove('moving'); };
      img.classList.add('moving');
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    box.addEventListener('click', async (e) => {
      const col = e.target.closest('[data-col]'), g = e.target.closest('[data-gsel]'), t = e.target.closest('[data-gtab]');
      if (col) { st.color = col.dataset.col; redraw(); }
      else if (e.target.closest('[data-center]')) { st.pos = { x: 50, y: 50 }; redraw(); }
      else if (e.target.closest('[data-gpick]')) box.querySelector('#slFile').click();
      else if (g) { st.graphic = g.dataset.gsel; st.image = null; redraw(); }
      else if (t) { tab = t.dataset.gtab; redraw(); }
      else if (e.target.closest('[data-look="save"]')) {
        const body2 = { color: st.color, graphic: st.graphic, pos: st.pos };
        if (st.image !== undefined) body2.image = st.image;
        try { const r = await api(`/series/${S.id}/look`, { method: 'PUT', body: body2 }); S.look = r.look; closeOv(); render(); } catch (err) { toast(err.message, 'err'); }
      }
    });
    box.addEventListener('change', (e) => { if (e.target.id === 'slFile') useFile(e.target.files && e.target.files[0]); });
    box.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    box.addEventListener('drop', (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); useFile(e.dataTransfer.files[0]); });
    const onPaste = (e) => { if (!document.body.contains(box)) { document.removeEventListener('paste', onPaste); return; } const f = [...((e.clipboardData && e.clipboardData.files) || [])][0]; if (f) { e.preventDefault(); useFile(f); } };
    document.addEventListener('paste', onPaste);
  }
  function render() {
    if (pendingOpen) { if (series.some((s) => s.id === pendingOpen)) { view.open = pendingOpen; if (view.kind === 'lessons') view.kind = 'all'; } pendingOpen = ''; }
    if (view.open && !series.some((s) => s.id === view.open)) view.open = '';
    if (view.plan && !plans.some((p) => p.id === view.plan)) view.plan = '';
    { const p = view.open ? planOfSeries(view.open) : null; if (p) view.plan = p.id; } // die aufgeklappte Serie liegt in einem Jahresplan: der ist dann auch offen
    const none = !lessons.length && !series.length;
    root.innerHTML = String(html`<div id="app" class="library"><header class="libhead"><div class="brand">${raw(logo())}<span class="chap">Plenum</span></div><div class="hspace"></div>
      <button class="hbtn" data-action="help">${ic('info')}<span>Hilfe</span></button><button class="hbtn" data-action="settings">${ic('settings')}<span>Einstellungen</span></button></header>
      <main class="libmain"><div class="wrap">
        ${presenting ? html`<div class="hint anim">${ic('play')}<span>Eine Präsentation läuft gerade.</span><button class="btn primary" data-action="resume">Zurück zur Präsentation</button></div>` : ''}
        <div class="libtop"><div><h1>Meine Lektionen</h1><p class="sub">Erstelle Folien, Aufgaben und Umfragen – einzeln oder als Themenserie, in der die Lektionen aufeinander aufbauen.</p></div>
          <div class="libbtns${series.length ? ' five' : ''}"><button class="btn primary big" data-action="new">${ic('plus')}Neue Lektion</button><button class="btn big" data-action="newSeries" title="Lektionen zu einer Reihe ordnen – z. B. für ein Kapitel oder ein Semester">${ic('puzzle')}Neue Serie</button>${series.length ? html`<button class="btn big" data-action="plNew" title="Themenserien in eine Reihe bringen – z. B. die Planung eines Schuljahres">${ic('calendar')}Jahresplan</button>` : ''}<button class="btn big" data-action="aiMenu">${ic('sparkles')}Mit KI erstellen</button><button class="btn big" data-action="import">${ic('upload')}Importieren</button></div></div>
        ${none ? html`<div class="empty card anim">${ic('book')}<h3>Noch keine Lektionen</h3><p>Lege eine neue Lektion an, importiere eine .plenum-Datei oder lass eine KI eine Lektion vorbereiten.</p></div>` : gridHtml()}
        <div class="libfoot"><button class="btn" data-action="backup">${ic('download')}Alle Lektionen sichern</button><span class="muted">Gespeichert in: ${info.lessonsDir}</span>${window.plenumApp?.openPath ? html`<button class="btn" data-action="openDir">${ic('file')}Ordner öffnen</button>` : ''}</div>
      </div></main></div>`);
    paint();
    const inp = root.querySelector('#libsearch');
    if (inp) inp.addEventListener('input', () => searchNow(inp.value));
  }
  // Strg+F springt ins Suchfeld; Esc klappt die geöffnete Serie zu; beim Bearbeiten einer Serie: Strg+Z / Strg+Y
  const onKey = (e) => {
    const ovOpen = !!document.getElementById('ov').innerHTML;
    if (edit && !ovOpen && (e.ctrlKey || e.metaKey) && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) edit.redo(); else edit.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { const inp = root.querySelector('#libsearch'); if (inp && !ovOpen) { e.preventDefault(); inp.focus(); inp.select(); } }
    else if (e.key === 'Escape' && (view.open || view.plan) && !ovOpen && !e.defaultPrevented && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { if (view.open) closeStack(); else if (!planEdit) actions.plClose(); }
  };
  document.addEventListener('keydown', onKey);
  undel.push(() => document.removeEventListener('keydown', onKey));

  // ---------- Lektion auf einen Stapel ziehen (hängt sie an) oder auf eine andere Lektion (neue Serie aus beiden) ----------
  let dragLesson = '';
  const dropTarget = (e) => { const t = e.target.closest && (e.target.closest('.sstack') || e.target.closest('.lcard[data-lesson][draggable="true"]')); return t && t.dataset.lesson !== dragLesson ? t : null; };
  const clearDrop = () => root.querySelectorAll('.dropok').forEach((x) => x.classList.remove('dropok'));
  const onDragStart = (e) => { const c = e.target.closest && e.target.closest('.lcard[data-lesson][draggable="true"]'); if (!c) return; dragLesson = c.dataset.lesson; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragLesson); c.classList.add('dragging'); };
  const onDragOver = (e) => { if (!dragLesson) return; const t = dropTarget(e); clearDrop(); if (t) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; t.classList.add('dropok'); } };
  const onDragEnd = () => { dragLesson = ''; clearDrop(); root.querySelectorAll('.lcard.dragging').forEach((x) => x.classList.remove('dragging')); };
  const onDrop = async (e) => {
    const id = dragLesson, t = id ? dropTarget(e) : null;
    onDragEnd();
    if (!t) return;
    e.preventDefault();
    if (t.dataset.stack) return addToSeries(id, t.dataset.stack);
    const A = lessons.find((x) => x.id === t.dataset.lesson), B = lessons.find((x) => x.id === id);
    if (!A || !B || !(await ask('Neue Themenserie aus diesen beiden Lektionen?', `„${A.title}“ und danach „${B.title}“ werden zu einer Themenserie. Weitere Lektionen kannst du danach auf den Stapel ziehen.`, { ok: 'Serie anlegen' }))) return;
    try {
      const S = await api('/series', { method: 'POST', body: { series: { title: 'Neue Themenserie', subject: A.subject || '', grade: A.grade || '', layout: 'rows', cards: [{ id: 'k-eins', col: 0, row: 0, title: A.title, lesson: A.id }, { id: 'k-zwei', col: 0, row: 1, title: B.title, lesson: B.id }] } } });
      toast('Themenserie angelegt – gib ihr jetzt einen Namen'); await load(); startEdit(S.id);
    } catch (err) { toast(err.message, 'err'); }
  };
  root.addEventListener('dragstart', onDragStart); root.addEventListener('dragover', onDragOver); root.addEventListener('drop', onDrop); root.addEventListener('dragend', onDragEnd);
  undel.push(() => { root.removeEventListener('dragstart', onDragStart); root.removeEventListener('dragover', onDragOver); root.removeEventListener('drop', onDrop); root.removeEventListener('dragend', onDragEnd); });
  async function addToSeries(lessonId, seriesId) {
    const S = series.find((x) => x.id === seriesId), L = lessons.find((x) => x.id === lessonId);
    try { await api(`/series/${seriesId}/append`, { method: 'POST', body: { lesson: lessonId } }); toast(`„${L ? L.title : 'Lektion'}“ liegt jetzt in „${S ? S.title : 'der Serie'}“`); view.open = seriesId; saveView(); load(); } catch (err) { toast(err.message, 'err'); }
  }

  // ---------- Präsentieren: neu oder Stand fortsetzen ----------
  async function choosePresent(id) {
    const L = lessons.find((x) => x.id === id);
    let states = [];
    try { states = (await api(`/states/${id}`)).filter((x) => !x.board); } catch { /* keine */ } // Stände aus dem Tafelmodus gehören dorthin
    if (!states.length) return onPresent(id);
    stateDialog(L, states);
  }
  function stateDialog(L, states) {
    const id = L.id;
    overlay(html`<div class="ov-ic">${ic('play')}</div><h2>${L.title}</h2><p class="ov-sub">Neu beginnen oder bei einem gespeicherten Stand weitermachen?</p>
      <div class="slots">${states.map((x) => html`<div class="slot click" data-action="presentState" data-id="${id}" data-state="${x.id}"><div class="slot-i">${ic(x.id === '_auto' ? 'refresh' : 'save')}</div><div class="slot-b"><div class="slot-n">${x.name}</div><div class="slot-m">${whenStr(x.savedAt)} · ${x.votes} Antworten</div></div><span class="btn primary">${ic('arrow')}Weitermachen</span><button class="btn icon danger" title="Stand löschen" aria-label="Stand „${x.name}“ löschen" data-action="delState" data-id="${id}" data-state="${x.id}" data-name="${x.name}">${ic('trash')}</button></div>`)}</div>
      ${states.length > 1 ? html`<button class="btn danger" data-action="delState" data-id="${id}" data-state="_all">${ic('trash')}Alle Stände löschen</button>` : ''}
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-action="presentNew" data-id="${id}">${ic('plus')}Neu beginnen</button></div>`, { wide: true });
  }

  // ---------- Farbe und Symbol der Karte ----------
  function showLook(L) {
    if (!L) return;
    const k0 = L.card || {};
    // image: undefined = vorhandenes Bild behalten, null = keines, Objekt = neu gewählt
    const sel = { color: k0.color || '', graphic: k0.graphic || '', image: k0.imgv ? undefined : null, pos: k0.pos ? { ...k0.pos } : { x: 50, y: 50 } };
    const hasImg = () => sel.image !== null;
    const imgSrc = () => (sel.image ? `data:${sel.image.mime};base64,${sel.image.data}` : `/api/host/lessons/${L.id}/cardimage?v=${k0.imgv}`);
    let tab = hasImg() ? 'own' : sel.graphic.startsWith('icon:') ? 'icon' : 'lib';
    const groups = [...new Set(LIBRARY.map((g) => g.group))];
    const none = () => html`<button type="button" class="gopt gnone${sel.graphic || hasImg() ? '' : ' on'}" data-gsel="" title="Ohne Grafik">${ic('x')}<small>Ohne Grafik</small></button>`;
    const pane = () => (tab === 'own'
      ? html`<div class="gown"><button type="button" class="matdrop" data-gpick="1">${ic('upload')}<span><b>${hasImg() ? 'Anderes Bild auswählen' : 'Bild auswählen'}</b><small>Klicken, hierher ziehen oder mit Strg+V einfügen (PNG, JPG, GIF, WebP). Es erscheint klein rechts oben auf der Karte.</small></span></button>
          <button type="button" class="matdrop web" data-gweb="1">${ic('globe')}<span><b>Im Internet suchen</b><small>Freie Bilder aus Wikimedia Commons und Openverse – Urheber und Lizenz werden mit übernommen.</small></span></button>
          ${hasImg() ? html`<p class="covertip">${ic('grip')}<span><b>Ausschnitt wählen:</b> Ziehe das Bild oben in der Vorschau, bis der passende Teil zu sehen ist. <button type="button" class="btn" data-center="1">Mittig</button></span></p><button type="button" class="btn" data-gsel="">${ic('trash')}Bild entfernen</button>` : ''}
          <p class="muted small">Bitte nur Bilder verwenden, die du verwenden darfst (eigene Fotos, freie Lizenzen).</p></div>`
      : tab === 'icon'
      ? html`<div class="gpgrid icons">${none()}${ICON_NAMES.map((n) => html`<button type="button" class="gopt${sel.graphic === 'icon:' + n ? ' on' : ''}" data-gsel="icon:${n}" title="${n}" aria-label="Symbol ${n}">${raw(iconGfx(n))}</button>`)}</div>`
      : html`<div class="gpgrid">${none()}${groups.map((gr) => html`<h4>${gr}</h4>${LIBRARY.filter((g) => g.group === gr).map((g) => html`<button type="button" class="gopt${sel.graphic === 'lib:' + g.name ? ' on' : ''}" data-gsel="lib:${g.name}" title="${g.label}">${raw(libSvg(g.name))}<small>${g.label}</small></button>`)}`)}</div>`);
    const preview = () => { const c = colorOf(sel.color || 'indigo'); return html`<div class="lcard lookcard${sel.color ? ' tint' : ''}" style="--lc:${c.c};--lcs:${c.s}"><div class="lc-band"></div><div class="lc-body"><div class="lc-top"><div class="lc-tt"><div class="lc-meta">${[L.subject, L.grade].filter(Boolean).join(' · ') || 'Lektion'}</div><h3>${L.title}</h3></div>${hasImg() ? html`<span class="lc-gfx photo">${cardImg(imgSrc(), sel.pos)}</span>` : sel.graphic ? html`<span class="lc-gfx">${raw(gfx(sel.graphic))}</span>` : ''}</div></div></div>`; };
    const body = () => html`<h2>Farbe und Bild</h2><p class="ov-sub">So erscheint die Lektion in der Übersicht. An den Folien ändert sich nichts.</p>
      <div class="lookbox" style="${colVars(colorOf(sel.color || 'indigo'))}"><div class="looktop">${preview()}<div><div class="fl-l">Farbe</div><div class="swatches lookcols"><button type="button" class="swt auto${sel.color ? '' : ' on'}" data-col="" title="Automatisch (reihum)" aria-label="Farbe automatisch"></button>${COLOR_NAMES.map((n) => html`<button type="button" class="swt${sel.color === n ? ' on' : ''}" style="--sw:${COLORS[n].c}" data-col="${n}" title="${COLORS[n].name}" aria-label="Farbe ${COLORS[n].name}"></button>`)}</div></div></div>
        <div class="fl-l">Grafik</div><div class="segctl gtabs"><button type="button" class="${tab === 'lib' ? 'on' : ''}" data-gtab="lib">${ic('spark')}Illustrationen</button><button type="button" class="${tab === 'icon' ? 'on' : ''}" data-gtab="icon">${ic('star')}Symbole</button><button type="button" class="${tab === 'own' ? 'on' : ''}" data-gtab="own">${ic('upload')}Eigenes Bild</button></div>
        <div class="gpane lookpane">${pane()}</div></div>
      <input type="file" id="lcFile" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" hidden>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-look="save">${ic('check')}Übernehmen</button></div>`;
    const box = overlay(body(), { wide: true });
    const redraw = () => { const p = box.querySelector('.lookpane'), top = p ? p.scrollTop : 0; box.innerHTML = String(body()); const q = box.querySelector('.lookpane'); if (q) q.scrollTop = top; };
    // klein genug für die Karte: höchstens 320 px
    // file/credit: das neu gewählte Bild in voller Größe (und seine Quellenangabe) – für die Rückfrage „auch auf die Titelfolie?“
    const useFile = async (f, credit = '') => { const im = await coverImage(f, [[320, 0.85], [240, 0.8], [180, 0.75]], CARD_IMAGE_MAX); if (im) { sel.image = im; sel.graphic = ''; sel.pos = { x: 50, y: 50 }; sel.file = f; sel.credit = credit; tab = 'own'; redraw(); } };
    cropDrag(box, '.lookcard .lc-gfx.photo img', sel);
    box.addEventListener('click', (e) => { if (e.target.closest('[data-gweb]')) webImage(useFile); });
    box.addEventListener('click', async (e) => {
      const col = e.target.closest('[data-col]'), g = e.target.closest('[data-gsel]'), t = e.target.closest('[data-gtab]');
      if (col) { sel.color = col.dataset.col; redraw(); }
      else if (e.target.closest('[data-center]')) { sel.pos = { x: 50, y: 50 }; redraw(); }
      else if (e.target.closest('[data-gpick]')) box.querySelector('#lcFile').click();
      else if (g) { sel.graphic = g.dataset.gsel; sel.image = null; sel.file = null; redraw(); } else if (t) { tab = t.dataset.gtab; redraw(); } else if (e.target.closest('[data-look="save"]')) {
        const body2 = { color: sel.color, graphic: sel.graphic, pos: sel.pos };
        if (sel.image !== undefined) body2.image = sel.image;
        try { const r = await api(`/lessons/${L.id}/card`, { method: 'PUT', body: body2 }); L.card = r.card; closeOv(); render(); } catch (err) { toast(err.message, 'err'); return; }
        if (sel.file && sel.image) titleFromCard(L.id, sel.file, sel.credit);
      }
    });
    box.addEventListener('change', (e) => { if (e.target.id === 'lcFile') useFile(e.target.files && e.target.files[0]); });
    box.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    box.addEventListener('drop', (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); useFile(e.dataTransfer.files[0]); });
    const onPaste = (e) => { if (!document.body.contains(box)) { document.removeEventListener('paste', onPaste); return; } const f = [...((e.clipboardData && e.clipboardData.files) || [])][0]; if (f) { e.preventDefault(); useFile(f); } };
    document.addEventListener('paste', onPaste);
  }

  // ---------- Import ----------
  function showImport(prefill = '') {
    const box = overlay(html`<div class="ov-ic">${ic('upload')}</div><h2>Lektion importieren</h2><p class="ov-sub">Eine Lektion (.plenum) oder Themenserie (.plenumserie) wählen – oder den Text einer KI-Antwort bzw. Lektion einfügen.</p>
      <label class="filepick btn big">${ic('file')}Datei wählen …<input type="file" accept=".plenum,.plenumserie,.json,application/json" data-change="importFile" hidden></label>
      <textarea class="field mono" rows="8" id="impText" placeholder="… oder hier einfügen">${prefill}</textarea>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-action="parseImport">${ic('search')}Prüfen</button></div>`, { wide: true });
    box.querySelector('textarea').focus();
  }
  async function parseAndPreview(text) {
    let r;
    try { r = await api('/import/parse', { method: 'POST', body: { text } }); } catch (e) { return toast(e.message, 'err'); }
    if (r.single && r.series) { // Themenserie samt Lektionen
      const S = r.series[0], n = r.bundle.length;
      pending = { bundle: r.bundle.map((x) => x.lesson), series: r.series };
      overlay(html`<div class="ov-ic">${ic('puzzle')}</div><h2>${S.title}</h2><p class="ov-sub">Themenserie mit ${S.cards.length} ${S.cards.length === 1 ? 'Karte' : 'Karten'} und ${n} ${n === 1 ? 'Lektion' : 'Lektionen'}. Lektionen, die es hier schon gibt, werden nicht überschrieben, sondern als Kopie angelegt.</p><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-action="commitBundle">${ic('check')}Importieren</button></div>`);
      return;
    }
    if (r.bundle) {
      const ns = (r.series || []).length, np = (r.plans || []).length;
      overlay(html`<h2>Sicherung importieren</h2><p class="ov-sub">${[`${r.bundle.length} ${r.bundle.length === 1 ? 'Lektion' : 'Lektionen'}`, ns ? `${ns} ${ns === 1 ? 'Themenserie' : 'Themenserien'}` : '', np ? `${np} ${np === 1 ? 'Jahresplan' : 'Jahrespläne'}` : ''].filter(Boolean).join(', ')} gefunden. Vorhandene Lektionen werden nicht überschrieben (Kopien).</p><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-action="commitBundle">Importieren</button></div>`);
      pending = { bundle: r.bundle.map((x) => x.lesson), series: (r.series || []).length ? r.series : null, plans: (r.plans || []).length ? r.plans : null, backup: true };
      return;
    }
    pending = { lesson: r.lesson };
    const exists = r.lesson && lessons.some((x) => x.id === r.lesson.id);
    overlay(html`<h2>${r.lesson ? r.lesson.title : 'Import nicht möglich'}</h2>
      ${r.lesson ? html`<p class="ov-sub">${r.lesson.slides.length} Folien in ${r.lesson.sections.length} Abschnitten${r.truncated ? ' (Antwort war abgeschnitten)' : ''}</p>` : ''}
      ${r.errors.length ? html`<div class="warn">${ic('alert')}<div><b>Probleme</b><ul class="replist">${r.errors.map((x) => html`<li>${x}</li>`)}</ul></div></div>` : ''}
      ${r.repairs.length ? html`<details class="repairs"${r.repairs.length < 6 ? ' open' : ''}><summary>${r.repairs.length} automatische Anpassungen</summary><ul class="replist">${r.repairs.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}
      <div class="ov-actions"><button class="btn" data-action="import" data-keep="1">Zurück</button>${r.lesson ? html`${exists ? html`<button class="btn" data-action="commit" data-mode="replace">Vorhandene ersetzen</button>` : ''}<button class="btn primary" data-action="commit" data-mode="${exists ? 'copy' : 'new'}">${ic('check')}${exists ? 'Als Kopie importieren' : 'Importieren'}</button>` : ''}</div>`, { wide: true });
  }
  let pending = null;

  const actions = {
    close: closeOv,
    // ganze Beschreibung einer Lektion oder Themenserie in einem eigenen Fenster
    descMore: (el) => {
      const S = el.dataset.series ? series.find((x) => x.id === el.dataset.series) : null, L = S ? null : lessons.find((x) => x.id === el.dataset.id);
      if (!S && !L) return;
      overlay(html`<div class="ov-ic">${ic(S ? 'puzzle' : 'book')}</div><h2>${(S || L).title}</h2><p class="ov-sub">${[S ? 'Themenserie' : '', (S || L).subject, (S || L).grade].filter(Boolean).join(' · ')}</p>
        <p class="descfull">${S ? S.description : L.desc}</p>
        <div class="ov-actions"><button class="btn" data-action="close">Schließen</button>${S ? html`<button class="btn primary" data-action="openStack" data-id="${S.id}">${ic('list')}Aufklappen</button>` : html`<button class="btn primary" data-action="edit" data-id="${L.id}">${ic('edit')}Bearbeiten</button>`}</div>`);
    },
    resume: () => onResume(),
    clearFilter: () => { view.subject = ''; view.grade = ''; view.kind = 'all'; saveView(); render(); },
    kind: (el) => { const v = ['series', 'lessons'].includes(el.dataset.v) ? el.dataset.v : 'all'; if (view.kind === v) return; view.kind = v; saveView(); render(); },
    openStack: async (el) => { closeOv(); const from = el.closest('.sstack'); if (edit) await stopEdit(); openStack(el.dataset.id, from && root.contains(from) ? from : root.querySelector(`.sstack[data-stack="${el.dataset.id}"]`)); },
    closeStack: () => closeStack(),
    fillCard: async (el) => { const { chooseFill } = await import('./seriesfill.js'); chooseFill({ api, seriesId: el.dataset.id, cardId: el.dataset.card, onDone: (lessonId) => onEdit(lessonId) }); },
    aiMenu: () => overlay(html`<div class="ov-ic">${ic('sparkles')}</div><h2>Mit KI erstellen</h2><p class="ov-sub">Plenum schreibt den Auftrag für einen KI-Chat deiner Wahl und sendet selbst nichts ins Internet.</p>
      <div class="menu nextmenu"><button class="btn primary" data-action="ai">${ic('book')}<span>Eine Lektion<small>Folien, Aufgaben und Umfragen zu einem Thema</small></span></button><button class="btn" data-action="aiSeries">${ic('puzzle')}<span>Eine Themenserie planen<small>Abfolge der Themen als Platzhalter – die Lektionen entstehen danach aufeinander abgestimmt</small></span></button><button class="btn" data-action="aiPlan">${ic('calendar')}<span>Einen Jahresplan planen<small>Das Schuljahr eines Fachs nach dem Lehrplan: Themenserien mit Zeitraum und Themen als Platzhalter</small></span></button></div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`),
    toSeries: (el) => {
      const L = lessons.find((x) => x.id === el.dataset.id), list = series.filter((s) => !s.cards.some((c) => c.lesson === L.id));
      overlay(html`<h2>Zu Themenserie hinzufügen</h2><p class="ov-sub">„${L.title}“ wird hinten an die Serie angehängt. Über „Reihenfolge bearbeiten“ lässt sie sich danach verschieben.</p><div class="menu">${list.map((s) => html`<button class="btn" data-action="toSeriesGo" data-id="${L.id}" data-series="${s.id}">${ic('puzzle')}${s.title}</button>`)}</div><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`);
    },
    toSeriesGo: (el) => { closeOv(); addToSeries(el.dataset.id, el.dataset.series); },
    detach: (el) => {
      const L = lessons.find((x) => x.id === el.dataset.id), S = series.find((x) => x.id === el.dataset.series);
      overlay(html`<h2>Aus der Serie lösen</h2><p class="ov-sub">„${L.title}“ bleibt als Lektion erhalten und steht danach wieder einzeln in der Übersicht. Was soll mit ihrem Platz in „${S.title}“ geschehen?</p><div class="menu nextmenu"><button class="btn primary" data-action="detachGo" data-id="${L.id}" data-series="${S.id}" data-keep="1">${ic('clock')}<span>Als Platzhalter behalten<small>Das Thema bleibt in der Serie und kann neu gefüllt werden</small></span></button><button class="btn" data-action="detachGo" data-id="${L.id}" data-series="${S.id}">${ic('x')}<span>Thema entfernen<small>Die Karte fällt weg, die folgenden Themen rücken auf</small></span></button></div><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`);
    },
    detachGo: async (el) => { closeOv(); try { await api(`/series/${el.dataset.series}/detach`, { method: 'POST', body: { lesson: el.dataset.id, keep: el.dataset.keep === '1' } }); toast('Aus der Serie gelöst'); load(); } catch (e) { toast(e.message, 'err'); } },
    newSeries: async () => { try { const S = await api('/series', { method: 'POST', body: {} }); await stopEdit(false); await load(); await startEdit(S.id); freshSeries = S.id; } catch (e) { toast(e.message, 'err'); } },
    openSeries: (el) => { closeOv(); startEdit(el.dataset.id); },
    // ---------- Jahresplan ----------
    aiPlan: async () => { closeOv(); const { showAiPlan } = await import('./aiplan.js'); showAiPlan({ api, onCreated: async (P) => { toast(`„${P.title}“ angelegt – bitte mit dem Lehrplan abgleichen`); await stopEdit(false); await planStop(false); query = ''; view.plan = P.id; view.open = ''; if (view.kind === 'lessons') view.kind = 'all'; saveView(); await load(); const p = root.querySelector('.popen'); if (p) p.scrollIntoView({ block: 'start' }); } }); },
    plOpen: async (el) => { closeOv(); if (edit) await stopEdit(false); if (planEdit) await planStop(false); query = ''; view.plan = el.dataset.id; view.open = ''; if (view.kind === 'lessons') view.kind = 'all'; saveView(); await load(); const p = root.querySelector('.popen'); if (p) { const r = p.getBoundingClientRect(); if (r.top < 70 || r.top > innerHeight * 0.55) p.scrollIntoView({ block: 'start', behavior: 'smooth' }); } },
    plClose: async () => { if (edit) await stopEdit(false); if (planEdit) await planStop(false); const id = view.plan; view.plan = ''; view.open = ''; saveView(); await load(); const b = root.querySelector(`[data-planstack="${id}"] [data-action="plOpen"]`); if (b) b.focus({ preventScroll: true }); },
    plNew: async () => { try { const P = await api('/plans', { method: 'POST', body: {} }); await load(); await planStart(P.id, true); } catch (e) { toast(e.message, 'err'); } },
    plEdit: (el) => { closeOv(); planStart(el.dataset.id); },
    // Eben neu angelegt und nichts verändert: speichern oder verwerfen?
    plDone: async () => {
      if (planEdit && planEdit.fresh && !planEdit.touched) {
        const id = planEdit.P.id, k = await askKeep('Neuen Jahresplan', planEdit.P.title);
        if (!k) return;
        if (k === 'drop') { await planStop(false); try { await api(`/plans/${id}`, { method: 'DELETE' }); } catch (e) { toast(e.message, 'err'); } view.plan = ''; saveView(); return load(); }
      }
      return planStop();
    },
    plStep: (el) => { planChange((p) => { const i = p.items.findIndex((x) => x.id === el.dataset.entry), j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= p.items.length) return; [p.items[i], p.items[j]] = [p.items[j], p.items[i]]; }); const b = root.querySelector(`[data-action="plStep"][data-entry="${el.dataset.entry}"][data-d="${el.dataset.d}"]`); if (b) b.focus({ preventScroll: true }); },
    plRemove: (el) => planChange((p) => { p.items = p.items.filter((x) => x.id !== el.dataset.entry); }),
    // Themenserien hinzufügen: alle, die noch in keinem Jahresplan liegen
    plAdd: () => {
      if (!planEdit) return;
      const taken = new Set(plans.map(planOf).flatMap((p) => p.items.map((x) => x.series))), free = series.filter((s) => !taken.has(s.id)), by = lessonsById();
      overlay(html`<div class="ov-ic">${ic('plus')}</div><h2>Themenserie hinzufügen</h2><p class="ov-sub">${free.length ? 'Antippen hängt die Themenserie hinten an den Jahresplan – danach ziehst du sie an die richtige Stelle.' : 'Alle Themenserien liegen schon in einem Jahresplan. Lege zuerst eine neue Themenserie an.'}</p>
        <div class="menu nextmenu">${free.map((s) => html`<button class="btn" data-action="plAddGo" data-id="${s.id}">${ic('puzzle')}<span>${s.title}<small>${[s.subject, s.grade].filter(Boolean).join(' · ')}${[s.subject, s.grade].filter(Boolean).length ? ' · ' : ''}${s.cards.length} ${s.cards.length === 1 ? 'Thema' : 'Themen'}, ${s.cards.filter((c) => by[c.lesson]).length} mit Präsentation</small></span></button>`)}</div>
        <div class="ov-actions"><button class="btn primary" data-action="close">Fertig</button></div>`, { wide: true });
    },
    plAddGo: (el) => { closeOv(); planChange((p) => { if (!p.items.some((x) => x.series === el.dataset.id)) p.items.push({ id: `e-${Date.now().toString(36)}${p.items.length}`, series: el.dataset.id }); }); if (series.some((s) => !plans.map(planOf).some((p) => p.items.some((x) => x.series === s.id)))) actions.plAdd(); },
    plPdf: async (el) => { const p = plans.map(planOf).find((x) => x.id === el.dataset.id); closeOv(); if (!p || !p.items.length) return toast('Der Jahresplan hat noch keine Themenserien.'); if (planEdit) await planSaveNow(); const { exportSeriesPlan } = await import('./series.js'); exportSeriesPlan({ id: p.id, title: p.title, year: true }); },
    plMore: (el) => { const p = plans.find((x) => x.id === el.dataset.id); if (!p) return; overlay(html`<h2>${p.title}</h2><div class="menu"><button class="btn" data-action="plEdit" data-id="${p.id}">${ic('edit')}Plan bearbeiten</button><button class="btn" data-action="plPdf" data-id="${p.id}">${ic('file')}Jahresplanung als PDF (Tabelle) …</button><button class="btn danger" data-action="plDel" data-id="${p.id}">${ic('trash')}Löschen</button></div>`); },
    plDel: async (el) => {
      const p = plans.find((x) => x.id === el.dataset.id);
      if (!p || !(await ask(`Jahresplan „${p.title}“ löschen?`, 'Nur der Jahresplan wird gelöscht. Die Themenserien und Lektionen darin bleiben erhalten.', { ok: 'Löschen', danger: true }))) return;
      if (planEdit && planEdit.P.id === p.id) await planStop(false);
      try { await api(`/plans/${p.id}`, { method: 'DELETE' }); toast('Gelöscht'); if (view.plan === p.id) { view.plan = ''; saveView(); } load(); } catch (e) { toast(e.message, 'err'); }
    },
    // aus dem Menü einer Themenserie
    toPlan: (el) => { const S = series.find((x) => x.id === el.dataset.id); if (!S) return;
      overlay(html`<h2>Zu Jahresplan hinzufügen</h2><p class="ov-sub">„${S.title}“ wird hinten an den Jahresplan angehängt. Über „Plan bearbeiten“ lässt sie sich danach verschieben.</p><div class="menu">${plans.map((p) => html`<button class="btn" data-action="toPlanGo" data-id="${S.id}" data-plan="${p.id}">${ic('calendar')}${p.title}</button>`)}<button class="btn" data-action="toPlanGo" data-id="${S.id}" data-plan="">${ic('plus')}Neuer Jahresplan mit dieser Serie</button></div><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`); },
    toPlanGo: async (el) => {
      closeOv();
      await planStop(false); // ein offener Plan wird erst gespeichert – sonst überschriebe seine Arbeitskopie die Änderung gleich wieder
      try {
        if (!el.dataset.plan) { const P = await api('/plans', { method: 'POST', body: { plan: { items: [{ series: el.dataset.id }] } } }); await load(); return planStart(P.id); }
        const P = await api(`/plans/${el.dataset.plan}`); P.items.push({ series: el.dataset.id });
        await api(`/plans/${P.id}`, { method: 'PUT', body: P }); toast(`Liegt jetzt im Jahresplan „${P.title}“`); view.plan = P.id; view.open = ''; saveView(); load();
      } catch (e) { toast(e.message, 'err'); }
    },
    fromPlan: async (el) => { closeOv(); await planStop(false); const p = planOfSeries(el.dataset.id); if (!p) return; try { const P = await api(`/plans/${p.id}`); P.items = P.items.filter((x) => x.series !== el.dataset.id); await api(`/plans/${P.id}`, { method: 'PUT', body: P }); toast('Aus dem Jahresplan genommen'); if (view.open === el.dataset.id) view.open = ''; saveView(); load(); } catch (e) { toast(e.message, 'err'); } },
    // Planungsansicht (seriesedit.js)
    // Eben neu angelegt und nichts verändert: speichern oder verwerfen?
    seDone: async () => {
      if (edit && freshSeries === edit.id && !edit.touched()) {
        const id = edit.id, k = await askKeep('Neue Themenserie', edit.meta().title);
        if (!k) return;
        if (k === 'drop') { await stopEdit(false); try { await api(`/series/${id}`, { method: 'DELETE' }); } catch (e) { toast(e.message, 'err'); } if (view.open === id) { view.open = ''; saveView(); } freshSeries = ''; return load(); }
      }
      freshSeries = '';
      return stopEdit();
    },
    seUndo: () => edit && edit.undo(),
    seRedo: () => edit && edit.redo(),
    seAdd: () => { if (!edit) return; overlay(html`<div class="ov-ic">${ic('plus')}</div><h2>Thema hinzufügen</h2><p class="ov-sub">Das Thema kommt ans Ende der Abfolge – danach ziehst du es an die richtige Stelle.</p>
      <div class="menu nextmenu"><button class="btn primary" data-action="seAddLesson">${ic('book')}<span>Vorhandene Lektion<small>Eine oder mehrere Lektionen auswählen, die noch in keiner Themenserie liegen</small></span></button>
        <button class="btn" data-action="seAddFree">${ic('clock')}<span>Platzhalter<small>Hält den Platz für ein Thema frei – die Präsentation entsteht später, selbst oder mit KI</small></span></button></div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`); },
    seAddFree: () => { closeOv(); if (edit) edit.editFree(''); },
    seAddLesson: () => { closeOv(); if (edit) edit.pickLessons(new Set(series.filter((s) => s.id !== edit.id).flatMap((s) => s.cards.map((c) => c.lesson).filter(Boolean)))); },
    seFree: (el) => edit && edit.editFree(el.dataset.card),
    seStep: (el) => { if (edit) { edit.ops.step(el.dataset.card, +el.dataset.d); const b = root.querySelector(`[data-action="seStep"][data-card="${el.dataset.card}"][data-d="${el.dataset.d}"]`); if (b) b.focus({ preventScroll: true }); } },
    sePair: (el) => edit && edit.ops.pairPrev(el.dataset.card),
    seUnpair: (el) => edit && edit.ops.unpair(el.dataset.card),
    seRemove: (el) => edit && edit.ops.remove(el.dataset.card),
    // „Weiter“ bei zwei Themen zur Wahl: erst fragen, welchen Weg die Klasse geht
    presentChoice: (el) => { const a = lessons.find((x) => x.id === el.dataset.id), b = lessons.find((x) => x.id === el.dataset.alt); if (!a || !b) return;
      overlay(html`<div class="ov-ic">${ic('play')}</div><h2>Welchen Weg geht ihr?</h2><p class="ov-sub">An dieser Stelle der Themenserie stehen zwei Themen zur Wahl.</p>
        <div class="menu nextmenu">${[a, b].map((x) => html`<button class="btn primary" data-action="present" data-id="${x.id}">${ic('play')}<span>${x.title}<small>${x.slides} ${x.slides === 1 ? 'Folie' : 'Folien'}</small></span></button>`)}</div><div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button></div>`); },
    aiSeries: async () => { closeOv(); const { showAiSeries } = await import('./aiseries.js'); showAiSeries({ api, lessons, onCreated: async (S) => { toast(`„${S.title}“ angelegt – Karten jetzt mit Präsentationen füllen`); await stopEdit(false); pendingOpen = S.id; query = ''; await load(); const p = root.querySelector(`.sopen[data-open="${S.id}"]`); if (p) p.scrollIntoView({ block: 'start' }); } }); },
    moreSeries: (el) => {
      const S = series.find((x) => x.id === el.dataset.id);
      overlay(html`<h2>${S.title}</h2><div class="menu"><button class="btn" data-action="openSeries" data-id="${S.id}">${ic('edit')}Reihenfolge bearbeiten</button><button class="btn" data-action="lookSeries" data-id="${S.id}">${ic('star')}Bild und Farbe …</button>${planOfSeries(S.id) ? html`<button class="btn" data-action="fromPlan" data-id="${S.id}">${ic('x')}Aus dem Jahresplan nehmen</button>` : html`<button class="btn" data-action="toPlan" data-id="${S.id}">${ic('calendar')}Zu Jahresplan hinzufügen …</button>`}<button class="btn" data-action="dupSeries" data-id="${S.id}">${ic('copy')}Duplizieren</button><button class="btn" data-action="exportSeries" data-id="${S.id}">${ic('download')}Exportieren (mit allen Lektionen)</button><button class="btn" data-action="planSeries" data-id="${S.id}">${ic('file')}Als PDF exportieren (Tabelle) …</button><button class="btn" data-action="merkSeries" data-id="${S.id}">${ic('notebook')}Merkblätter der Serie (PDF) …</button><button class="btn danger" data-action="delSeries" data-id="${S.id}">${ic('trash')}Löschen</button></div>`);
    },
    lookSeries: (el) => showSeriesLook(series.find((x) => x.id === el.dataset.id)),
    dupSeries: async (el) => { closeOv(); try { await api(`/series/${el.dataset.id}/duplicate`, { method: 'POST' }); toast('Kopie angelegt'); load(); } catch (e) { toast(e.message, 'err'); } },
    exportSeries: (el) => { closeOv(); download(`/series/${el.dataset.id}/export`); },
    planSeries: async (el) => { const S = series.find((x) => x.id === el.dataset.id); closeOv(); if (!S.cards.length) return toast('Die Serie hat noch keine Karten.'); if (edit) await edit.flush(); const { exportSeriesPlan } = await import('./series.js'); exportSeriesPlan({ id: S.id, title: S.title }); },
    delSeries: async (el) => {
      const S = series.find((x) => x.id === el.dataset.id);
      if (!(await ask(`Themenserie „${S.title}“ löschen?`, 'Nur die Serie wird gelöscht. Die Lektionen darin bleiben erhalten.', { ok: 'Löschen', danger: true }))) return;
      try { await api(`/series/${S.id}`, { method: 'DELETE' }); toast('Gelöscht'); load(); } catch (e) { toast(e.message, 'err'); }
    },
    clearSearch: () => { query = ''; render(); const inp = root.querySelector('#libsearch'); if (inp) inp.focus(); },
    present: (el) => choosePresent(el.dataset.id),
    presentBoard: async (el) => {
      const L = lessons.find((x) => x.id === el.dataset.id);
      let states = [];
      try { states = await api(`/states/${L.id}`); } catch { /* keine */ }
      const { showBoardSetup } = await import('../present/board.js');
      showBoardSetup({ api, lessonId: L.id, title: L.title, states, onStart: (stateId, board) => onPresent(L.id, stateId, board) });
    },
    presentNew: (el) => { closeOv(); onPresent(el.dataset.id); },
    presentState: (el) => { closeOv(); onPresent(el.dataset.id, el.dataset.state); },
    delState: async (el) => {
      const { id, state, name } = el.dataset, L = lessons.find((x) => x.id === id), all = state === '_all';
      let states = null;
      if (await ask(all ? 'Alle Stände löschen?' : `Stand „${name}“ löschen?`, `Die gespeicherten Antworten ${all ? 'aller Stände dieser Lektion' : 'dieses Stands'} gehen verloren. Die Lektion selbst bleibt erhalten.`, { ok: 'Löschen', danger: true })) {
        try { states = await api(`/states/${id}/${state}`, { method: 'DELETE' }); toast(all ? 'Alle Stände gelöscht' : 'Stand gelöscht'); } catch (e) { toast(e.message, 'err'); }
        await load();
      }
      if (!states) { try { states = await api(`/states/${id}`); } catch { states = []; } }
      if (L && states.length) stateDialog(L, states); else closeOv();
    },
    edit: (el) => { closeOv(); onEdit(el.dataset.id); },
    new: async () => { try { const L = await api('/lessons', { method: 'POST', body: {} }); onEdit(L.id, true); } catch (e) { toast(e.message, 'err'); } },
    more: (el) => {
      const L = lessons.find((x) => x.id === el.dataset.id), sid = el.dataset.series || '', free = series.some((s) => !s.cards.some((c) => c.lesson === L.id));
      overlay(html`<h2>${L.title}</h2><div class="menu">${sid ? html`<button class="btn" data-action="detach" data-id="${L.id}" data-series="${sid}">${ic('x')}Aus der Serie lösen …</button>` : ''}${free ? html`<button class="btn" data-action="toSeries" data-id="${L.id}">${ic('puzzle')}Zu Themenserie hinzufügen …</button>` : ''}<button class="btn" data-action="look" data-id="${L.id}">${ic('star')}Farbe und Bild …</button><button class="btn" data-action="dup" data-id="${L.id}">${ic('copy')}Duplizieren</button><button class="btn" data-action="export" data-id="${L.id}">${ic('download')}Exportieren (.plenum)</button><button class="btn" data-action="pdf" data-id="${L.id}">${ic('file')}Als PDF exportieren …</button><button class="btn" data-action="merk" data-id="${L.id}">${ic('notebook')}Merkblatt für Schüler:innen (PDF) …</button>
        <button class="btn" data-action="aiRevise" data-id="${L.id}">${ic('sparkles')}Mit KI überarbeiten</button><button class="btn danger" data-action="del" data-id="${L.id}">${ic('trash')}Löschen</button></div>`);
    },
    look: (el) => showLook(lessons.find((x) => x.id === el.dataset.id)),
    dup: async (el) => { closeOv(); try { await api(`/lessons/${el.dataset.id}/duplicate`, { method: 'POST' }); toast('Kopie angelegt'); load(); } catch (e) { toast(e.message, 'err'); } },
    export: (el) => { closeOv(); download(`/lessons/${el.dataset.id}/export`); },
    merk: async (el) => { const L = lessons.find((x) => x.id === el.dataset.id); closeOv(); const { showHandoutExport } = await import('./pdf.js'); showHandoutExport({ lessonId: L.id, title: L.title, draft: !L.handout }); },
    merkSeries: async (el) => { const S = series.find((x) => x.id === el.dataset.id); closeOv(); const by = lessonsById(); if (!S.cards.some((c) => by[c.lesson] && by[c.lesson].handout)) return toast('In dieser Themenserie hat noch keine Lektion ein Merkblatt.'); const { showHandoutExport } = await import('./pdf.js'); showHandoutExport({ seriesId: S.id, title: S.title }); },
    pdf: async (el) => { const L = lessons.find((x) => x.id === el.dataset.id); closeOv(); const { showPdfExport } = await import('./pdf.js'); showPdfExport({ api, lessonId: L.id, title: L.title, live: presenting === L.id }); },
    del: async (el) => {
      const L = lessons.find((x) => x.id === el.dataset.id);
      const inSeries = series.filter((s) => s.cards.some((c) => c.lesson === L.id)).map((s) => `„${s.title}“`);
      if (!(await ask(`„${L.title}“ löschen?`, `Die Lektion und ihre gespeicherten Stände werden gelöscht. Das lässt sich nicht rückgängig machen.${inSeries.length ? ` Sie ist Teil der ${inSeries.length === 1 ? 'Themenserie' : 'Themenserien'} ${inSeries.join(', ')} – ihre Karte bleibt dort als Platzhalter stehen.` : ''}`, { ok: 'Löschen', danger: true }))) return;
      try { await api(`/lessons/${L.id}`, { method: 'DELETE' }); toast('Gelöscht'); load(); } catch (e) { toast(e.message, 'err'); }
    },
    import: (el) => showImport(el && el.dataset.keep ? lastImportText : ''),
    parseImport: () => { const t = document.getElementById('impText').value; if (t.trim()) { lastImportText = t; parseAndPreview(t); } },
    commit: async (el) => {
      try { const L = await api('/import/commit', { method: 'POST', body: { lesson: pending.lesson, mode: el.dataset.mode } }); closeOv(); toast(`„${L.title}“ importiert`); load(); } catch (e) { toast(e.message, 'err'); }
    },
    commitBundle: async () => {
      try {
        const body = { lessons: pending.bundle, mode: pending.backup ? 'copy' : 'new' };
        if (pending.series) body.series = pending.series;
        if (pending.plans) body.plans = pending.plans;
        const done = await api('/import/commit', { method: 'POST', body });
        closeOv(); toast(pending.backup ? 'Sicherung importiert' : 'Themenserie importiert');
        if (pending.series && !pending.backup) { query = ''; view.kind = 'all'; if (done && done.series && done.series[0]) view.open = done.series[0].id; saveView(); } // die importierte Serie gleich aufgefächert zeigen
        load();
      } catch (e) { toast(e.message, 'err'); }
    },
    ai: async () => { closeOv(); const { showAiCreate } = await import('./ai.js'); showAiCreate({ api, onImported: (L) => { toast(`„${L.title}“ erstellt – jetzt prüfen und anpassen`); onEdit(L.id); } }); },
    aiRevise: async (el) => { closeOv(); const { showAiRevise } = await import('./ai.js'); showAiRevise({ api, lessonId: el.dataset.id, onImported: () => load() }); },
    backup: () => download('/backup'),
    openDir: () => window.plenumApp.openPath(info.lessonsDir),
    settings: async () => { const { showSettings } = await import('./settings.js'); showSettings({ api, info, onChanged: load }); },
    help: async () => { const { showHelp } = await import('./settings.js'); showHelp({ info }); },
  };
  const change = {
    fSubject: (el) => { view.subject = el.value; saveView(); render(); },
    fGrade: (el) => { view.grade = el.value; saveView(); render(); },
    fSort: (el) => { view.sort = el.value; saveView(); render(); },
    importFile: (el) => { const f = el.files && el.files[0]; if (!f) return; lastImportText = ''; const rd = new FileReader(); rd.onload = () => parseAndPreview(String(rd.result)); rd.readAsText(f); },
  };
  undel.push(delegate(document.body, 'click', actions), delegate(document.body, 'change', change, 'change'));
  load();
  undel.push(() => window.removeEventListener('resize', onResize));
  // seriesOf: Liegt die Lektion in der aufgeklappten Serie? Dann führt „Zurück“ aus Editor und Präsentation wieder dorthin.
  return { destroy() { if (offDrag) offDrag(); if (offPlanDrag) offPlanDrag(); if (planEdit && planEdit.timer) planSaveNow(); if (edit) { edit.destroy(); edit = null; } undel.forEach((f) => f()); }, reload: load,
    seriesOf: (lessonId) => { const s = view.open ? series.find((x) => x.id === view.open) : null; return s && s.cards.some((c) => c.lesson === lessonId) ? s.id : null; } };
}
