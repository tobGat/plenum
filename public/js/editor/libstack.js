// Übersicht: Eine Themenserie erscheint als Stapel ihrer Lektionen mit Deckblatt. Ein Klick fächert sie an Ort und Stelle auf
// (die Karten fliegen aus dem Stapel an ihre Plätze), „Zuklappen“ lässt sie zurückfliegen.
import { html, whenStr } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { gradeOptions } from '../core/grades.js';
import { colorOf } from '../core/parts.js';
import { rowsOf, rowLabel } from '/shared/series.js';
import { AUTO_COLORS as AUTO } from './libutil.js';

// Themen der Serie in Unterrichts-Reihenfolge, Fortschritt und das Thema, mit dem es weitergeht
// (die Stelle nach der zuletzt präsentierten Lektion der Serie – erkennbar am jüngsten gespeicherten Stand).
// rows: Stellen der Abfolge mit ein oder zwei Karten; items: alle Karten in Reihenfolge; n: Nummer („3“, „3a“, „3b“).
export function seriesInfo(s, by) {
  const cards = s.cards || [];
  const rows = rowsOf(cards).map((r) => r.map((c) => ({ c, n: rowLabel(c, cards), L: c.lesson ? by[c.lesson] || null : null })));
  const items = rows.flat(), have = items.filter((x) => x.L);
  let last = null, when = '';
  have.forEach((x) => { const t = (x.L.lastState && x.L.lastState.savedAt) || ''; if (t && t > when) { when = t; last = x; } });
  const after = last ? have.filter((x) => x.c.row > last.c.row) : have;
  const next = after[0] || null, alt = next ? after.find((x) => x !== next && x.c.row === next.c.row) || null : null; // alt: zweites Thema zur Wahl an derselben Stelle
  return { rows, items, total: items.length, have: have.length, todo: have.reduce((n, x) => n + (x.L.todo || 0), 0), next: next ? next.L : null, alt: alt ? alt.L : null, started: !!last };
}
const lookOf = (s, i) => { const k = s.look || {}; return { k, c: colorOf(k.color || AUTO[i % AUTO.length]) }; };
const nextBtn = (info) => (!info.next ? '' : info.alt
  ? html`<button class="btn primary st-next" data-action="presentChoice" data-id="${info.next.id}" data-alt="${info.alt.id}" title="Zwei Themen stehen zur Wahl: „${info.next.title}“ oder „${info.alt.title}“">${ic('play')}<span>${info.started ? 'Weiter' : 'Starten'}: „${info.next.title}“ oder „${info.alt.title}“</span></button>`
  : html`<button class="btn primary st-next" data-action="present" data-id="${info.next.id}" title="${info.started ? 'Das Thema nach der zuletzt präsentierten Lektion dieser Serie' : 'Das erste Thema der Serie'}: „${info.next.title}“">${ic('play')}<span>${info.started ? 'Weiter mit' : 'Starten mit'} „${info.next.title}“</span></button>`);
const progress = (info) => (info.total ? `${info.have} von ${info.total} ${info.total === 1 ? 'Thema' : 'Themen'} mit Präsentation` : 'Noch keine Themen');

// Geschlossener Stapel. cover(s, k, c) zeichnet das Deckblatt (Bild, Grafik oder kleine Vorschau der Abfolge).
export function stackHtml(s, i, { by, cover }) {
  const { k, c } = lookOf(s, i), info = seriesInfo(s, by);
  const tint = (x) => (x ? colorOf(x.L ? (x.L.card && x.L.card.color) || 'indigo' : x.c.color || 'slate').c : c.c);
  return html`<div class="sstack anim" data-stack="${s.id}" style="--i:${i};--lc:${c.c};--lcs:${c.s};--s1:${tint(info.items[1])};--s2:${tint(info.items[2])}">
    ${info.total > 2 ? html`<i class="st-b st-b2"></i>` : ''}${info.total > 1 ? html`<i class="st-b st-b1"></i>` : ''}
    <article class="lcard serieslist${k.color ? ' tint' : ''}" data-color="${k.color || ''}"><div class="lc-band"></div>
      <button type="button" class="sminibtn" data-action="openStack" data-id="${s.id}" aria-expanded="false" aria-label="Themenserie „${s.title}“ aufklappen">${cover(s, k, c)}<span class="st-badge">${ic('puzzle')}Themenserie · ${info.total} ${info.total === 1 ? 'Thema' : 'Themen'}</span></button>
      <div class="lc-body"><div class="lc-meta">${[s.subject, s.grade].filter(Boolean).join(' · ') || 'Themenserie'}</div><h3>${s.title}</h3>
        ${s.description ? html`<p class="lc-desc">${s.description}</p><button type="button" class="lc-more" data-action="descMore" data-series="${s.id}" hidden>mehr anzeigen</button>` : ''}
        <div class="lc-info">${ic('list')}${info.total ? progress(info) : 'Noch keine Themen – aufklappen oder Lektionen hierher ziehen'} · geändert ${whenStr(s.updatedAt)}</div>
        ${info.todo ? html`<div class="lc-todo static">${ic('alert')}<span><b>${info.todo === 1 ? '1 Folie ist' : `${info.todo} Folien sind`} noch unvollständig</b></span></div>` : ''}</div>
      <div class="lc-actions">${nextBtn(info)}<button class="btn${info.next ? '' : ' primary'}" data-action="openStack" data-id="${s.id}">${ic('list')}Aufklappen</button><button class="btn icon" data-action="moreSeries" data-id="${s.id}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${s.title}">${ic('more')}</button></div>
    </article></div>`;
}

// Aufgefächerte Serie (volle Breite): Kopf mit Deckblatt und Aktionen, darunter die Themen nummeriert in Reihenfolge.
// card(L, n, opts) zeichnet eine Lektionskarte. edit = { canUndo, canRedo, status, error }: Planungsansicht (seriesedit.js) –
// Karten lassen sich ziehen, Stellen teilen („oder“), Themen hinzufügen und entfernen.
export function openHtml(s, i, { by, cover, card, edit = null }) {
  const { k, c } = lookOf(s, i), info = seriesInfo(s, by), n = info.rows.length;
  const free = (x) => html`<article class="lcard sfree"${x.c.color ? html` style="--lc:${colorOf(x.c.color).c}"` : ''}><div class="lc-body"><div class="lc-meta">Platzhalter</div><h3>${x.c.title}</h3><div class="lc-info">${ic('clock')}${x.c.note || 'noch ohne Präsentation'}</div></div>
    <div class="lc-actions">${edit ? html`<button class="btn" data-action="seFree" data-card="${x.c.id}" title="Titel, Notiz, Inhalte, Farbe und Symbol ändern">${ic('edit')}Bearbeiten</button>`
      : html`<button class="btn primary" data-action="fillCard" data-id="${s.id}" data-card="${x.c.id}" title="Präsentation für dieses Thema – selbst oder mit KI erstellen">${ic('plus')}Thema erstellen</button>`}</div></article>`;
  // Werkzeuge einer Karte in der Planungsansicht
  const tools = (x, r, pair) => html`<div class="so-tools"><span class="so-grip" title="Ziehen, um die Reihenfolge zu ändern">${ic('grip')}</span>
    <button type="button" class="btn icon" data-action="seStep" data-card="${x.c.id}" data-d="-1" ${r === 0 ? 'disabled' : ''} title="Eine Stelle nach vorne" aria-label="„${x.c.title}“ eine Stelle nach vorne">${ic('arrowl')}</button>
    <button type="button" class="btn icon" data-action="seStep" data-card="${x.c.id}" data-d="1" ${r === n - 1 ? 'disabled' : ''} title="Eine Stelle nach hinten" aria-label="„${x.c.title}“ eine Stelle nach hinten">${ic('arrow')}</button>
    ${pair ? html`<button type="button" class="btn sm" data-action="seUnpair" data-card="${x.c.id}" title="Die beiden Themen wieder hintereinander stellen">Wahl auflösen</button>`
      : html`<button type="button" class="btn sm" data-action="sePair" data-card="${x.c.id}" ${r === 0 || info.rows[r - 1].length > 1 ? 'disabled' : ''} title="Dieses Thema und das davor stehen dann zur Wahl („oder“)">Zur Wahl mit ${r === 0 ? 'davor' : info.rows[r - 1][0].n}</button>`}
    <span class="hspace"></span><button type="button" class="btn icon danger" data-action="seRemove" data-card="${x.c.id}" title="${x.L ? 'Aus der Serie nehmen – die Lektion bleibt erhalten' : 'Platzhalter löschen'}" aria-label="„${x.c.title}“ aus der Serie nehmen">${ic('x')}</button></div>`;
  const item = (x, r, pair) => html`<div class="so-item" data-card="${x.c.id}"><span class="so-nr">${x.n}</span>${edit ? tools(x, r, pair) : ''}${x.L ? card(x.L, r, { plain: true, series: s.id, bare: !!edit }) : free(x)}</div>`;
  const head = edit
    ? html`<div class="so-tt so-form"><div class="lc-meta">${ic('puzzle')}Themenserie bearbeiten</div>
        <label class="fl so-f-title"><span class="fl-l">Titel</span><input class="field" data-se="title" maxlength="90" value="${s.title}" placeholder="Titel der Themenserie"></label>
        <label class="fl"><span class="fl-l">Fach</span><input class="field" data-se="subject" maxlength="40" value="${s.subject || ''}"></label>
        <label class="fl"><span class="fl-l">Schulstufe</span><select class="field" data-se="grade">${gradeOptions(s.grade)}</select></label>
        <label class="fl so-f-desc"><span class="fl-l">Beschreibung <small class="muted">(für das Deckblatt)</small></span><textarea class="field" data-se="description" maxlength="400" rows="2">${s.description || ''}</textarea></label></div>
      <div class="so-btns"><span class="savestate${edit.error ? ' err' : ''}" id="sestatus" role="status">${edit.status}</span><button class="btn icon" data-action="seUndo" ${edit.canUndo ? '' : 'disabled'} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">${ic('undo')}</button><button class="btn icon flipx" data-action="seRedo" ${edit.canRedo ? '' : 'disabled'} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">${ic('undo')}</button>
        <button class="btn" data-action="seAdd">${ic('plus')}Thema hinzufügen</button><button class="btn primary" data-action="seDone">${ic('check')}Fertig</button></div>`
    : html`<div class="so-tt"><div class="lc-meta">${ic('puzzle')}Themenserie${[s.subject, s.grade].filter(Boolean).length ? ` · ${[s.subject, s.grade].filter(Boolean).join(' · ')}` : ''}</div><h2>${s.title}</h2>
        <p>${s.description ? html`${s.description}<br>` : ''}<span class="muted">${progress(info)}${info.todo ? ` · ⚠ ${info.todo} ${info.todo === 1 ? 'Folie' : 'Folien'} unvollständig` : ''}</span></p></div>
      <div class="so-btns">${nextBtn(info)}<button class="btn" data-action="openSeries" data-id="${s.id}" title="Reihenfolge ändern, Themen hinzufügen, zwei Themen zur Wahl stellen">${ic('edit')}Reihenfolge bearbeiten</button><button class="btn" data-action="planSeries" data-id="${s.id}" title="Planung als Tabelle (PDF)">${ic('file')}Planung (PDF)</button><button class="btn icon" data-action="moreSeries" data-id="${s.id}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${s.title}">${ic('more')}</button><button class="btn" data-action="closeStack">${ic('up')}Zuklappen</button></div>`;
  return html`<section class="sopen${k.color ? ' tint' : ''}${edit ? ' editing' : ''}" data-open="${s.id}" style="--lc:${c.c};--lcs:${c.s}" aria-label="Themenserie „${s.title}“">
    <div class="so-head">${edit ? html`<div class="so-cover static">${cover(s, k, c)}</div>` : html`<button type="button" class="so-cover" data-action="closeStack" title="Zuklappen" aria-label="Themenserie zuklappen" aria-expanded="true">${cover(s, k, c)}</button>`}${head}</div>
    ${edit ? html`<p class="so-hint">${ic('info')}<span>Karte an eine andere Stelle ziehen, um die Reihenfolge zu ändern. Auf die <b>Mitte</b> einer anderen Karte gezogen, stehen beide Themen zur Wahl („oder“) – so kann die Klasse mitbestimmen, welchen Weg ihr geht.</span></p>` : ''}
    ${n || edit ? html`<div class="lgrid so-grid">${info.rows.map((row, r) => (row.length > 1
      ? html`<div class="so-pair">${item(row[0], r, true)}<span class="so-or">oder</span>${item(row[1], r, true)}</div>` : item(row[0], r, false)))}
      ${edit ? html`<button type="button" class="so-add" data-action="seAdd">${ic('plus')}<b>Thema hinzufügen</b><small>Platzhalter oder vorhandene Lektion</small></button>` : ''}</div>`
    : html`<p class="so-empty">${ic('puzzle')}Diese Serie hat noch keine Themen. Über „Reihenfolge bearbeiten“ legst du Themen an – oder klappe sie zu und ziehe Lektionen auf den Stapel.</p>`}
  </section>`;
}

// ---------- Animation: Karten fliegen aus dem Stapel an ihre Plätze und zurück ----------
const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const flight = (el, from, i) => { const r = el.getBoundingClientRect(); return `translate(${Math.round(from.left + from.width / 2 - (r.left + r.width / 2))}px,${Math.round(from.top + from.height / 2 - (r.top + r.height / 2))}px) scale(.5) rotate(${(i % 2 ? -1 : 1) * (3 + (i % 3) * 2)}deg)`; };
export function flyOpen(panel, from) {
  if (!panel || !from || still() || !panel.animate) return;
  panel.querySelectorAll('.so-item').forEach((el, i) => el.animate([{ transform: flight(el, from, i), opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 440, delay: Math.min(i, 16) * 32, easing: 'cubic-bezier(.2,.85,.25,1)', fill: 'backwards' }));
  const head = panel.querySelector('.so-head');
  if (head) head.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
}
export function flyClose(panel, done) {
  const cover = panel && panel.querySelector('.so-cover');
  if (!panel || !cover || still() || !panel.animate) return done();
  const to = cover.getBoundingClientRect(), items = [...panel.querySelectorAll('.so-item')];
  items.forEach((el, i) => el.animate([{ transform: 'none', opacity: 1 }, { transform: flight(el, to, i), opacity: 0 }], { duration: 230, delay: Math.min(items.length - 1 - i, 10) * 14, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }));
  setTimeout(done, 240 + Math.min(items.length, 10) * 14);
}
