// Themenserie direkt in der Übersicht bearbeiten: Der aufgeklappte Stapel wird zur Planungsansicht.
// Die Abfolge besteht aus Stellen; an einer Stelle steht ein Thema – oder zwei zur Wahl („3a / 3b“).
// Dieses Modul hält die Arbeitskopie der Serie, die Änderungen (mit Rückgängig), das Speichern und das Ziehen der Karten;
// gezeichnet wird in libstack.js (openHtml mit edit).
import { html, toast, whenStr } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';
import { colorOf } from '../core/parts.js';
import { COLORS, COLOR_NAMES, ICON_NAMES } from '/shared/palette.js';
import { MAX_CARDS, LAYOUT, rowsOf, fromRows } from '/shared/series.js';
import { newId } from '/shared/util.js';
import { norm } from './libutil.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

// base: Eintrag der Serie aus der Übersicht (für Deckblatt und Aussehen). lessons(): aktuelle Lektionsliste.
// onChange(): neu zeichnen · onStatus(): nur die Speicheranzeige hat sich geändert
export async function createSeriesEdit({ api, base, lessons, onChange, onStatus = () => {} }) {
  const S = await api(`/series/${base.id}`);
  let rows = rowsOf(S.cards);
  let dirty = false, saving = false, again = false, timer = null, err = '', alive = true;
  const undoStack = [], redoStack = [];
  let snapKey = '', snapAt = 0, touched = false;

  // ---------- Speichern ----------
  const apply = () => { const r = fromRows(rows); S.cards = r.cards; S.links = r.links; S.layout = LAYOUT; rows = rowsOf(S.cards); };
  async function save() {
    if (saving) { again = true; return; }
    clearTimeout(timer);
    saving = true; dirty = false; onStatus();
    try { const r = await api(`/series/${S.id}`, { method: 'PUT', body: S }); S.updatedAt = r.updatedAt; err = ''; }
    catch (e) { dirty = true; err = e.message || 'Fehler'; clearTimeout(timer); if (alive) timer = setTimeout(save, 4000); }
    saving = false;
    if (again) { again = false; return save(); }
    onStatus();
  }
  async function flush() { clearTimeout(timer); for (let i = 0; i < 100 && saving; i++) await sleep(50); if (dirty) await save(); }
  const changed = () => { dirty = true; touched = true; onStatus(); clearTimeout(timer); timer = setTimeout(save, 600); };
  const done = () => { apply(); changed(); onChange(); };

  // ---------- Rückgängig ----------
  const snapText = () => JSON.stringify({ title: S.title, subject: S.subject, grade: S.grade, description: S.description, rows });
  function snap(key = '') {
    const now = Date.now();
    if (key && key === snapKey && now - snapAt < 1500) { snapAt = now; return; }
    undoStack.push(snapText());
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0; snapKey = key; snapAt = now;
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snapText());
    const v = JSON.parse(from.pop());
    S.title = v.title; S.subject = v.subject; S.grade = v.grade; S.description = v.description; rows = v.rows;
    snapKey = '';
    done();
  }

  // ---------- Änderungen ----------
  const rowOf = (id) => rows.findIndex((r) => r.some((c) => c.id === id));
  const cardOf = (id) => S.cards.find((c) => c.id === id) || null;
  const take = (id) => { const i = rowOf(id); if (i < 0) return null; const k = rows[i].findIndex((c) => c.id === id), c = rows[i].splice(k, 1)[0]; if (!rows[i].length) rows.splice(i, 1); return c; };
  const usedLessons = () => new Set(S.cards.map((c) => c.lesson).filter(Boolean));
  const room = () => { if (S.cards.length >= MAX_CARDS) { toast(`Eine Serie fasst höchstens ${MAX_CARDS} Karten.`, 'err'); return false; } return true; };
  const ops = {
    // vor oder hinter die Stelle einer anderen Karte; im selben Paar: die beiden tauschen
    moveNear(id, targetId, after) {
      if (id === targetId || rowOf(id) < 0 || rowOf(targetId) < 0) return false;
      snap();
      if (rowOf(id) === rowOf(targetId)) { rows[rowOf(id)].reverse(); done(); return true; }
      const c = take(id);
      rows.splice(rowOf(targetId) + (after ? 1 : 0), 0, [c]);
      done(); return true;
    },
    moveEnd(id) { const i = rowOf(id); if (i < 0 || (i === rows.length - 1 && rows[i].length === 1)) return false; snap(); rows.push([take(id)]); done(); return true; },
    // zwei Themen zur Wahl an einer Stelle
    pairWith(id, targetId) {
      const t = rowOf(targetId);
      if (id === targetId || rowOf(id) < 0 || t < 0 || rowOf(id) === t) return false;
      if (rows[t].length > 1) { toast('An dieser Stelle stehen schon zwei Themen zur Wahl.'); return false; }
      snap();
      const c = take(id);
      rows[rowOf(targetId)].push(c);
      done(); return true;
    },
    // mit der Stelle davor zusammenlegen (Knopf „Als Wahl zur vorigen Karte“)
    pairPrev(id) { const i = rowOf(id); if (i < 1 || rows[i].length > 1 || rows[i - 1].length > 1) return false; return ops.pairWith(id, rows[i - 1][0].id); },
    unpair(id) { const i = rowOf(id); if (i < 0 || rows[i].length < 2) return false; snap(); const c = take(id); rows.splice(i + 1, 0, [c]); done(); return true; },
    // ganze Stelle um eins nach vorne oder hinten
    step(id, d) { const i = rowOf(id), j = i + d; if (i < 0 || j < 0 || j >= rows.length) return false; snap(); [rows[i], rows[j]] = [rows[j], rows[i]]; done(); return true; },
    remove(id) { if (rowOf(id) < 0) return false; snap(); take(id); done(); return true; },
    addLesson(lessonId) {
      const L = lessons().find((l) => l.id === lessonId);
      if (!L || !room()) return false;
      if (usedLessons().has(lessonId)) { toast('Diese Lektion ist schon in der Serie.', 'err'); return false; }
      snap();
      rows.push([{ id: newId('k'), col: 0, row: rows.length, title: L.title, lesson: lessonId }]);
      done(); return true;
    },
    setMeta(key, value) { if (!['title', 'subject', 'grade', 'description'].includes(key)) return; snap(`meta:${key}`); S[key] = String(value).slice(0, key === 'title' ? 90 : key === 'description' ? 400 : 40); changed(); },
  };

  // ---------- Dialoge ----------
  // Platzhalter anlegen oder ändern: Titel, Notiz, Inhalte, Farbe, Symbol
  function editFree(cardId) {
    const card = cardId ? cardOf(cardId) : null, fresh = !card;
    if (cardId && (!card || card.lesson)) return;
    if (fresh && !room()) return;
    const st = { color: (card && card.color) || 'slate', icon: (card && card.icon) || '' };
    const body = () => html`<h2>${fresh ? 'Neuer Platzhalter' : 'Platzhalter'}</h2><p class="ov-sub">Die Karte hält einen Platz in der Serie frei, bis es eine Präsentation dazu gibt – oder steht für etwas ohne Präsentation, z. B. „Schularbeit“.</p>
      <div class="freeform"><label class="fl"><span class="fl-l">Titel</span><input class="field" id="fcTitle" maxlength="60" placeholder="z. B. Schularbeit"></label>
      <label class="fl"><span class="fl-l">Notiz <small class="muted">(optional)</small></span><input class="field" id="fcNote" maxlength="160" placeholder="z. B. Termin, Material, Hinweis"></label>
      <label class="fl"><span class="fl-l">Inhalte <small class="muted">(optional) – was gehört in dieses Thema? Daran richten sich die anderen Themen der Serie aus, damit sich nichts überschneidet.</small></span><textarea class="field" id="fcScope" rows="2" maxlength="300" placeholder="z. B. Brüche erweitern und kürzen; gleichnamig machen; Brüche vergleichen"></textarea></label>
      <div class="fl"><span class="fl-l">Farbe</span><div class="swatches lookcols">${COLOR_NAMES.map((n) => html`<button type="button" class="swt${st.color === n ? ' on' : ''}" style="--sw:${COLORS[n].c}" data-col="${n}" title="${COLORS[n].name}" aria-label="Farbe ${COLORS[n].name}"></button>`)}</div></div>
      <div class="fl"><span class="fl-l">Symbol</span><div class="icongrid freeicons"><button type="button" class="iconopt${st.icon ? '' : ' on'}" data-icon="" title="Ohne Symbol" aria-label="Ohne Symbol">${ic('x')}</button>${ICON_NAMES.map((n) => html`<button type="button" class="iconopt${n === st.icon ? ' on' : ''}" data-icon="${n}" title="${n}" aria-label="Symbol ${n}">${ic(n)}</button>`)}</div></div></div>
      <div class="ov-actions"><button class="btn" data-x="cancel">Abbrechen</button><button class="btn primary" data-x="ok">${ic('check')}${fresh ? 'Hinzufügen' : 'Übernehmen'}</button></div>`;
    const box = overlay(body(), { wide: true });
    const keep = () => ({ t: box.querySelector('#fcTitle').value, n: box.querySelector('#fcNote').value, s: box.querySelector('#fcScope').value });
    const put = (v) => { box.querySelector('#fcTitle').value = v.t; box.querySelector('#fcNote').value = v.n; box.querySelector('#fcScope').value = v.s; };
    const redraw = (v) => { box.innerHTML = String(body()); put(v); };
    put({ t: card ? card.title : '', n: (card && card.note) || '', s: (card && card.scope) || '' });
    const ok = () => {
      const v = keep(), title = clean(v.t, 60);
      if (!title) { toast('Bitte einen Titel eingeben', 'err'); box.querySelector('#fcTitle').focus(); return; }
      snap();
      const c = card || { id: newId('k'), col: 0, row: rows.length };
      c.title = title;
      const note = clean(v.n, 160), scope = clean(v.s, 300);
      if (note) c.note = note; else delete c.note;
      if (scope) c.scope = scope; else delete c.scope;
      c.color = st.color; if (st.icon) c.icon = st.icon; else delete c.icon;
      if (fresh) rows.push([c]);
      closeOv(); done();
    };
    box.addEventListener('click', (e) => {
      const col = e.target.closest('[data-col]'), icn = e.target.closest('[data-icon]'), x = e.target.closest('[data-x]');
      if (col) { st.color = col.dataset.col; redraw(keep()); } else if (icn) { st.icon = icn.dataset.icon; redraw(keep()); } else if (x && x.dataset.x === 'ok') ok(); else if (x) closeOv();
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
    box.querySelector('#fcTitle').focus();
  }
  // Vorhandene Lektionen ans Ende hängen: nur solche, die noch in keiner Themenserie liegen (taken = IDs aus anderen Serien)
  function pickLessons(taken = new Set()) {
    let q = '';
    const list = () => { const used = usedLessons(), ws = norm(q).split(/\s+/).filter(Boolean); return lessons().filter((l) => !taken.has(l.id) && ws.every((w) => norm([l.title, l.subject, l.grade, l.desc].join(' ')).includes(w))).map((l) => ({ l, used: used.has(l.id) })); };
    const items = () => { const all = list(); return all.length ? html`${all.map(({ l, used }) => { const c = colorOf((l.card && l.card.color) || 'indigo'); return html`<button type="button" class="sitem${used ? ' used' : ''}" data-add="${l.id}" ${used ? 'disabled' : ''} style="--lc:${c.c};--lcs:${c.s}"><span class="si-b"><span class="si-m">${[l.subject, l.grade].filter(Boolean).join(' · ') || 'Lektion'}</span><span class="si-t">${l.title}</span><span class="si-i">${used ? html`${ic('check')}in der Serie` : `${l.slides} ${l.slides === 1 ? 'Folie' : 'Folien'} · ${whenStr(l.updatedAt)}`}</span></span></button>`; })}`
      : html`<p class="muted small sempty">${q ? 'Keine Lektion passt zur Suche.' : 'Es gibt keine Lektion, die noch in keiner Themenserie liegt.'}</p>`; };
    const box = overlay(html`<h2>Lektionen hinzufügen</h2><p class="ov-sub">Antippen hängt die Lektion hinten an die Abfolge. Zu sehen sind Lektionen, die noch in keiner Themenserie liegen.</p>
      <label class="libsel libsearch"><span>Suchen</span><span class="ls-box">${ic('search')}<input class="field" type="search" id="sePickQ" placeholder="Stichwort" autocomplete="off" spellcheck="false" aria-label="Lektionen suchen"></span></label>
      <div class="ss-list sepick" id="sePickList">${items()}</div><div class="ov-actions"><button class="btn primary" data-x="close">Fertig</button></div>`, { wide: true });
    const refresh = () => { const el = box.querySelector('#sePickList'); if (el) el.innerHTML = String(items()); };
    box.querySelector('#sePickQ').addEventListener('input', (e) => { q = e.target.value; refresh(); });
    box.addEventListener('click', (e) => { const a = e.target.closest('[data-add]'); if (a) { if (ops.addLesson(a.dataset.add)) refresh(); } else if (e.target.closest('[data-x]')) closeOv(); });
    box.querySelector('#sePickQ').focus();
  }

  // ---------- Ziehen (Pointer-Events: Maus, Stift, Finger) ----------
  // Ziel ist eine andere Karte: linkes Drittel = davor, rechtes Drittel = dahinter, Mitte = als Wahl daneben („oder“).
  let drag = null;
  const MARKS = ['drop-before', 'drop-after', 'drop-pair'];
  const clearMarks = (root) => root.querySelectorAll(MARKS.map((m) => `.${m}`).join(',')).forEach((el) => el.classList.remove(...MARKS));
  const scrollerOf = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p; } return document.scrollingElement || document.documentElement; };
  function attach(root) {
    const panel = () => root.querySelector('.sopen.editing');
    const onDown = (e) => {
      if (e.button > 0 || drag) return;
      const item = e.target.closest && e.target.closest('.sopen.editing .so-item[data-card]');
      if (!item || e.target.closest('button,a,input,textarea,select')) return;
      // Finger und Stift ziehen nur am Griff, damit sich die Seite weiter schieben lässt
      if (e.pointerType !== 'mouse' && !e.target.closest('.so-grip')) return;
      drag = { id: item.dataset.card, x: e.clientX, y: e.clientY, moved: false };
    };
    const onMove = (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const p = panel();
      if (!p) { drag = null; return; }
      if (!drag.moved) {
        drag.moved = true;
        const c = cardOf(drag.id), L = c && c.lesson ? lessons().find((l) => l.id === c.lesson) : null, col = colorOf(L ? (L.card && L.card.color) || 'indigo' : (c && c.color) || 'slate');
        const g = document.createElement('div');
        g.className = 'sghost'; g.textContent = L ? L.title : c ? c.title : ''; g.style.setProperty('--lc', col.c); g.style.setProperty('--lcs', col.s);
        document.body.appendChild(g); drag.ghost = g; drag.scroller = scrollerOf(p);
        const el = p.querySelector(`.so-item[data-card="${drag.id}"]`); if (el) el.classList.add('dragging');
        document.body.classList.add('sdragging');
      }
      e.preventDefault();
      drag.ghost.style.left = `${e.clientX}px`; drag.ghost.style.top = `${e.clientY}px`;
      if (e.clientY < 90) drag.scroller.scrollTop -= 14; else if (e.clientY > innerHeight - 70) drag.scroller.scrollTop += 14;
      clearMarks(p); drag.to = null;
      const over = document.elementFromPoint(e.clientX, e.clientY);
      if (over && over.closest('.so-add') && p.contains(over)) { drag.to = { end: true }; over.closest('.so-add').classList.add('drop-pair'); return; }
      const t = over && over.closest('.so-item[data-card]');
      if (!t || !p.contains(t) || t.dataset.card === drag.id) return;
      const r = t.getBoundingClientRect(), rel = (e.clientX - r.left) / Math.max(1, r.width), same = rowOf(drag.id) === rowOf(t.dataset.card);
      const canPair = !same && rows[rowOf(t.dataset.card)].length === 1;
      const mode = same ? (rel < 0.5 ? 'before' : 'after') : rel < 0.3 || (!canPair && rel < 0.5) ? 'before' : rel > 0.7 || !canPair ? 'after' : 'pair';
      drag.to = { id: t.dataset.card, mode };
      t.classList.add(`drop-${mode}`);
    };
    const end = (commit) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.ghost) d.ghost.remove();
      document.body.classList.remove('sdragging');
      const p = panel();
      if (p) { clearMarks(p); p.querySelectorAll('.so-item.dragging').forEach((el) => el.classList.remove('dragging')); }
      if (!commit || !d.moved || !d.to) return;
      if (d.to.end) ops.moveEnd(d.id); else if (d.to.mode === 'pair') ops.pairWith(d.id, d.to.id); else ops.moveNear(d.id, d.to.id, d.to.mode === 'after');
    };
    const onUp = () => end(true), onCancel = () => end(false);
    root.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => { end(false); root.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel); };
  }

  return {
    id: S.id, ops, editFree, pickLessons, attach, flush, touched: () => touched,
    undo: () => restore(undoStack, redoStack), redo: () => restore(redoStack, undoStack),
    // Eintrag wie in der Übersicht – mit dem Stand der Arbeitskopie
    meta: () => ({ ...base, title: S.title, subject: S.subject, grade: S.grade, description: S.description, updatedAt: S.updatedAt,
      cards: S.cards.map((c) => ({ id: c.id, col: c.col, row: c.row, title: c.title, lesson: c.lesson || '', color: c.color || '', note: c.note || '' })), arrows: S.links, links: S.links.length }),
    state: () => ({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0, status: err ? `Nicht gespeichert – ${err}` : dirty || saving ? 'Speichert …' : 'Gespeichert', error: !!err }),
    destroy() { alive = false; clearTimeout(timer); if (dirty) save(); if (drag && drag.ghost) drag.ghost.remove(); document.body.classList.remove('sdragging'); },
  };
}
