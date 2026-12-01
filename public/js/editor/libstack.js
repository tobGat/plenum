// Übersicht: Eine Themenserie erscheint als Stapel ihrer Lektionen mit Deckblatt. Ein Klick fächert sie an Ort und Stelle auf
// (die Karten fliegen aus dem Stapel an ihre Plätze), „Zuklappen“ lässt sie zurückfliegen.
import { html, whenStr } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { colorOf } from '../core/parts.js';
import { orderedCards } from '/shared/series.js';
import { AUTO_COLORS as AUTO } from './libutil.js';

// Themen der Serie in Unterrichts-Reihenfolge, Fortschritt und das Thema, mit dem es weitergeht
// (nach der zuletzt präsentierten Lektion der Serie – erkennbar am jüngsten gespeicherten Stand).
export function seriesInfo(s, by) {
  const items = orderedCards({ cards: s.cards || [], links: s.arrows || [] }).map((c, n) => ({ c, n: n + 1, L: c.lesson ? by[c.lesson] || null : null }));
  const have = items.filter((x) => x.L);
  let last = -1, when = '';
  have.forEach((x, k) => { const t = (x.L.lastState && x.L.lastState.savedAt) || ''; if (t && t > when) { when = t; last = k; } });
  const next = have.length ? (last < 0 ? have[0] : have[last + 1] || null) : null;
  return { items, total: items.length, have: have.length, todo: have.reduce((n, x) => n + (x.L.todo || 0), 0), next: next ? next.L : null, started: last >= 0 };
}
const lookOf = (s, i) => { const k = s.look || {}; return { k, c: colorOf(k.color || AUTO[i % AUTO.length]) }; };
const nextBtn = (info) => (info.next ? html`<button class="btn primary st-next" data-action="present" data-id="${info.next.id}" title="${info.started ? 'Das Thema nach der zuletzt präsentierten Lektion dieser Serie' : 'Das erste Thema der Serie'}: „${info.next.title}“">${ic('play')}<span>${info.started ? 'Weiter mit' : 'Starten mit'} „${info.next.title}“</span></button>` : '');
const progress = (info) => (info.total ? `${info.have} von ${info.total} ${info.total === 1 ? 'Thema' : 'Themen'} mit Präsentation` : 'Noch keine Themen');

// Geschlossener Stapel. cover(s, k, c) zeichnet das Deckblatt (Bild, Grafik oder Mini-Matrix).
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
// card(L, n, opts) zeichnet eine Lektionskarte.
export function openHtml(s, i, { by, cover, card }) {
  const { k, c } = lookOf(s, i), info = seriesInfo(s, by);
  const free = (x) => html`<article class="lcard sfree"><div class="lc-body"><div class="lc-meta">Platzhalter</div><h3>${x.c.title}</h3><div class="lc-info">${ic('clock')}noch ohne Präsentation</div></div>
    <div class="lc-actions"><button class="btn primary" data-action="fillCard" data-id="${s.id}" data-card="${x.c.id}" title="Präsentation für dieses Thema – selbst oder mit KI erstellen">${ic('plus')}Thema erstellen</button></div></article>`;
  return html`<section class="sopen${k.color ? ' tint' : ''}" data-open="${s.id}" style="--lc:${c.c};--lcs:${c.s}" aria-label="Themenserie „${s.title}“">
    <div class="so-head"><button type="button" class="so-cover" data-action="closeStack" title="Zuklappen" aria-label="Themenserie zuklappen" aria-expanded="true">${cover(s, k, c)}</button>
      <div class="so-tt"><div class="lc-meta">${ic('puzzle')}Themenserie${[s.subject, s.grade].filter(Boolean).length ? ` · ${[s.subject, s.grade].filter(Boolean).join(' · ')}` : ''}</div><h2>${s.title}</h2>
        <p>${s.description ? html`${s.description}<br>` : ''}<span class="muted">${progress(info)}${info.todo ? ` · ⚠ ${info.todo} ${info.todo === 1 ? 'Folie' : 'Folien'} unvollständig` : ''}</span></p></div>
      <div class="so-btns">${nextBtn(info)}<button class="btn" data-action="openSeries" data-id="${s.id}" title="Themen auf der Matrix anordnen, verbinden und ergänzen">${ic('edit')}Matrix bearbeiten</button><button class="btn" data-action="planSeries" data-id="${s.id}" title="Planung als Tabelle (PDF)">${ic('file')}Planung (PDF)</button><button class="btn icon" data-action="moreSeries" data-id="${s.id}" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${s.title}">${ic('more')}</button><button class="btn" data-action="closeStack">${ic('up')}Zuklappen</button></div></div>
    ${info.total ? html`<div class="lgrid so-grid">${info.items.map((x) => html`<div class="so-item"><span class="so-nr">${x.n}</span>${x.L ? card(x.L, x.n - 1, { plain: true, series: s.id }) : free(x)}</div>`)}</div>`
    : html`<p class="so-empty">${ic('puzzle')}Diese Serie hat noch keine Themen. Öffne die Matrix, um Themen anzulegen – oder klappe sie zu und ziehe Lektionen auf den Stapel.</p>`}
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
