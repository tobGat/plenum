// Übersicht: Ein Jahresplan reiht Themenserien aneinander – z. B. die Planung eines Schuljahres. Zugeklappt liegt er als Karte
// zwischen den anderen; aufgeklappt zeigt er seine Themenserien als Stapel in Reihenfolge, auf Wunsch mit Zeitraum.
// Zum Ordnen werden die Stapel gezogen (wie die Themen einer Serie).
import { html, whenStr } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { gradeOptions } from '../core/grades.js';
import { colorOf } from '../core/parts.js';
import { seriesInfo } from './libstack.js';
import { AUTO_COLORS as AUTO } from './libutil.js';

// Serien des Plans (nur vorhandene) mit ihrem Stand – und das Thema, mit dem es im Plan weitergeht:
// nach der zuletzt präsentierten Lektion; ist deren Serie zu Ende, das erste Thema der nächsten Serie.
export function planInfo(p, sby, by) {
  const items = (p.items || []).map((it) => ({ it, S: sby[it.series] })).filter((x) => x.S).map((x, n) => ({ ...x, n: n + 1, info: seriesInfo(x.S, by) }));
  let last = -1, when = '';
  items.forEach((x, k) => x.info.items.forEach((c) => { const t = (c.L && c.L.lastState && c.L.lastState.savedAt) || ''; if (t && t > when) { when = t; last = k; } }));
  const from = last < 0 ? items : [items[last], ...items.slice(last + 1).map((x) => ({ ...x, fresh: true }))];
  // in der zuletzt benutzten Serie: ihr „Weiter“; in den folgenden: ihr erstes Thema
  const hit = from.find((x) => x.info.next && (!x.fresh || !x.info.started)) || from.find((x) => x.info.next) || null;
  return { items, series: items.length, topics: items.reduce((n, x) => n + x.info.total, 0), have: items.reduce((n, x) => n + x.info.have, 0),
    next: hit ? hit.info.next : null, alt: hit ? hit.info.alt : null, nextSeries: hit ? hit.S : null, started: last >= 0 };
}
const colOf = (p, i) => colorOf(AUTO[(i + 3) % AUTO.length]);
const nextBtn = (info) => (!info.next ? '' : info.alt
  ? html`<button class="btn primary st-next" data-action="presentChoice" data-id="${info.next.id}" data-alt="${info.alt.id}" title="In „${info.nextSeries.title}“ stehen zwei Themen zur Wahl">${ic('play')}<span>${info.started ? 'Weiter' : 'Starten'}: „${info.next.title}“ oder „${info.alt.title}“</span></button>`
  : html`<button class="btn primary st-next" data-action="present" data-id="${info.next.id}" title="${info.started ? 'Das nächste Thema im Jahresplan' : 'Das erste Thema des Jahresplans'} – aus „${info.nextSeries.title}“">${ic('play')}<span>${info.started ? 'Weiter mit' : 'Starten mit'} „${info.next.title}“</span></button>`);
const sum = (info) => (info.series ? `${info.series} ${info.series === 1 ? 'Themenserie' : 'Themenserien'} · ${info.topics} ${info.topics === 1 ? 'Thema' : 'Themen'}` : 'Noch keine Themenserien');
// Kleine Vorschau: je Themenserie ein Streifen in ihrer Farbe, so breit wie ihr Anteil an den Themen
const strip = (info, sColor) => (info.items.length
  ? html`<div class="pstrip" aria-hidden="true">${info.items.map((x, k) => html`<i style="--pc:${sColor(x.S, k).c};flex-grow:${Math.max(1, x.info.total)}"><b>${x.n}</b></i>`)}</div>`
  : html`<div class="pstrip empty">${ic('calendar')}<span>Noch keine Themenserien</span></div>`);

// Zugeklappt: Karte wie ein Stapel. sColor(S, k) liefert die Farbe einer Serie.
export function planCardHtml(p, i, { sby, by, sColor }) {
  const c = colOf(p, i), info = planInfo(p, sby, by);
  return html`<div class="sstack pstack anim" data-planstack="${p.id}" style="--i:${i};--lc:${c.c};--lcs:${c.s};--s1:${c.c};--s2:${c.c}">
    ${info.series > 2 ? html`<i class="st-b st-b2"></i>` : ''}${info.series > 1 ? html`<i class="st-b st-b1"></i>` : ''}
    <article class="lcard serieslist pcard"><div class="lc-band"></div>
      <button type="button" class="sminibtn" data-action="plOpen" data-id="${p.id}" aria-expanded="false" aria-label="Jahresplan „${p.title}“ aufklappen">${strip(info, sColor)}<span class="st-badge">${ic('calendar')}Jahresplan · ${info.series} ${info.series === 1 ? 'Serie' : 'Serien'}</span></button>
      <div class="lc-body"><div class="lc-meta">${[p.subject, p.grade].filter(Boolean).join(' · ') || 'Jahresplan'}</div><h3>${p.title}</h3>
        ${p.description ? html`<p class="lc-desc">${p.description}</p>` : ''}
        <div class="lc-info">${ic('list')}${sum(info)} · geändert ${whenStr(p.updatedAt)}</div></div>
      <div class="lc-actions">${nextBtn(info)}<button class="btn${info.next ? '' : ' primary'}" data-action="plOpen" data-id="${p.id}">${ic('list')}Aufklappen</button><button class="btn icon" data-action="plMore" data-id="${p.id}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${p.title}">${ic('more')}</button></div>
    </article></div>`;
}

// Aufgeklappt (volle Breite). stack(S, n) zeichnet den Stapel einer Serie, open(S, n) die aufgeklappte Serie; openId: aufgeklappte Serie.
// edit = { status, error }: Themenserien ordnen, hinzufügen, herausnehmen; Titel und Zeiträume ändern.
export function planOpenHtml(p, i, { sby, by, sColor, stack, open, openId = '', edit = null }) {
  const c = colOf(p, i), info = planInfo(p, sby, by), n = info.items.length, anySpan = info.items.some((x) => x.it.span);
  const tools = (x, k) => html`<div class="so-tools"><span class="so-grip" title="Ziehen, um die Reihenfolge zu ändern">${ic('grip')}</span>
    <button type="button" class="btn icon" data-action="plStep" data-entry="${x.it.id}" data-d="-1" ${k === 0 ? 'disabled' : ''} title="Eine Stelle nach vorne" aria-label="„${x.S.title}“ eine Stelle nach vorne">${ic('arrowl')}</button>
    <button type="button" class="btn icon" data-action="plStep" data-entry="${x.it.id}" data-d="1" ${k === n - 1 ? 'disabled' : ''} title="Eine Stelle nach hinten" aria-label="„${x.S.title}“ eine Stelle nach hinten">${ic('arrow')}</button>
    <input class="field po-spanin" data-plspan="${x.it.id}" maxlength="40" value="${x.it.span || ''}" placeholder="Zeitraum, z. B. Sept.–Okt." aria-label="Zeitraum für „${x.S.title}“">
    <button type="button" class="btn icon danger" data-action="plRemove" data-entry="${x.it.id}" title="Aus dem Jahresplan nehmen – die Themenserie bleibt erhalten" aria-label="„${x.S.title}“ aus dem Jahresplan nehmen">${ic('x')}</button></div>`;
  const head = edit
    ? html`<div class="so-tt so-form"><div class="lc-meta">${ic('calendar')}Jahresplan bearbeiten</div>
        <label class="fl so-f-title"><span class="fl-l">Titel</span><input class="field" data-pl="title" maxlength="90" value="${p.title}" placeholder="z. B. Mathematik 2. Klasse – Schuljahr 2026/27"></label>
        <label class="fl"><span class="fl-l">Fach</span><input class="field" data-pl="subject" maxlength="40" value="${p.subject || ''}"></label>
        <label class="fl"><span class="fl-l">Schulstufe</span><select class="field" data-pl="grade">${gradeOptions(p.grade)}</select></label>
        <label class="fl so-f-desc"><span class="fl-l">Beschreibung</span><textarea class="field" data-pl="description" maxlength="400" rows="2">${p.description || ''}</textarea></label></div>
      <div class="so-btns"><span class="savestate${edit.error ? ' err' : ''}" id="plstatus" role="status">${edit.status}</span><button class="btn" data-action="plAdd">${ic('plus')}Themenserie hinzufügen</button><button class="btn primary" data-action="plDone">${ic('check')}Fertig</button></div>`
    : html`<div class="so-tt"><div class="lc-meta">${ic('calendar')}Jahresplan${[p.subject, p.grade].filter(Boolean).length ? ` · ${[p.subject, p.grade].filter(Boolean).join(' · ')}` : ''}</div><h2>${p.title}</h2>
        <p>${p.description ? html`${p.description}<br>` : ''}<span class="muted">${sum(info)}${info.topics ? ` · ${info.have} mit Präsentation` : ''}</span></p></div>
      <div class="so-btns">${nextBtn(info)}<button class="btn" data-action="plEdit" data-id="${p.id}" title="Themenserien ordnen, hinzufügen, Zeiträume eintragen">${ic('edit')}Plan bearbeiten</button><button class="btn" data-action="plPdf" data-id="${p.id}" title="Jahresplanung als Tabelle (PDF): alle Themenserien mit ihren Themen">${ic('file')}Jahresplanung (PDF)</button><button class="btn icon" data-action="plMore" data-id="${p.id}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${p.title}">${ic('more')}</button><button class="btn" data-action="plClose">${ic('up')}Zuklappen</button></div>`;
  return html`<section class="popen${edit ? ' editing' : ''}" data-plan="${p.id}" style="--lc:${c.c};--lcs:${c.s}" aria-label="Jahresplan „${p.title}“">
    <div class="so-head"><div class="po-ic">${ic('calendar')}</div>${head}</div>
    ${edit ? html`<p class="so-hint">${ic('info')}<span>Stapel an eine andere Stelle ziehen, um die Reihenfolge zu ändern. Im Feld über dem Stapel kannst du einen Zeitraum eintragen – er steht dann auch in der Jahresplanung (PDF).</span></p>` : ''}
    ${n || edit ? html`<div class="lgrid so-grid po-grid">${info.items.map((x, k) => (!edit && x.S.id === openId ? open(x.S, k)
      : html`<div class="so-item po-item" data-entry="${x.it.id}"><span class="so-nr">${x.n}</span>${edit ? tools(x, k) : x.it.span ? html`<span class="po-span">${ic('clock')}${x.it.span}</span>` : anySpan ? html`<span class="po-span none" aria-hidden="true">–</span>` : ''}${stack(x.S, k, !!edit)}</div>`))}
      ${edit ? html`<button type="button" class="so-add" data-action="plAdd">${ic('plus')}<b>Themenserie hinzufügen</b><small>Serien, die noch in keinem Jahresplan liegen</small></button>` : ''}</div>`
    : html`<p class="so-empty">${ic('calendar')}Dieser Jahresplan hat noch keine Themenserien. Über „Plan bearbeiten“ fügst du sie hinzu.</p>`}
  </section>`;
}

// Ziehen der Stapel im Bearbeiten-Modus (Pointer-Events): Ziel ist ein anderer Stapel – linke Hälfte = davor, rechte = dahinter.
export function attachPlanDrag(root, { move, title }) {
  let drag = null;
  const panel = () => root.querySelector('.popen.editing');
  const clear = () => root.querySelectorAll('.po-item.drop-before,.po-item.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  const onDown = (e) => {
    if (e.button > 0 || drag) return;
    const item = e.target.closest && e.target.closest('.popen.editing .po-item[data-entry]');
    if (!item || e.target.closest('button,a,input,textarea,select')) return;
    if (e.pointerType !== 'mouse' && !e.target.closest('.so-grip')) return; // Finger und Stift ziehen nur am Griff
    drag = { id: item.dataset.entry, x: e.clientX, y: e.clientY, moved: false };
  };
  const onMove = (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    const p = panel();
    if (!p) { drag = null; return; }
    if (!drag.moved) {
      drag.moved = true;
      const g = document.createElement('div');
      g.className = 'sghost'; g.textContent = title(drag.id);
      document.body.appendChild(g); drag.ghost = g;
      const el = p.querySelector(`.po-item[data-entry="${drag.id}"]`); if (el) el.classList.add('dragging');
      document.body.classList.add('sdragging');
    }
    e.preventDefault();
    drag.ghost.style.left = `${e.clientX}px`; drag.ghost.style.top = `${e.clientY}px`;
    clear(); drag.to = null;
    const over = document.elementFromPoint(e.clientX, e.clientY), t = over && over.closest('.po-item[data-entry]');
    if (!t || !p.contains(t) || t.dataset.entry === drag.id) return;
    const r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    drag.to = { id: t.dataset.entry, after };
    t.classList.add(after ? 'drop-after' : 'drop-before');
  };
  const end = (commit) => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    document.body.classList.remove('sdragging'); clear();
    root.querySelectorAll('.po-item.dragging').forEach((el) => el.classList.remove('dragging'));
    if (commit && d.moved && d.to) move(d.id, d.to.id, d.to.after);
  };
  const onUp = () => end(true), onCancel = () => end(false);
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  return () => { end(false); root.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel); };
}
