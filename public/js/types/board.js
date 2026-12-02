// Tafel-Ansichten der Aufgaben (Tafelmodus, ohne Geräte der Klasse): groß genug, um sie aus der Klasse zu lesen,
// Bedienung in der unteren Hälfte (kleine Kinder erreichen den oberen Teil eines Smartboards nicht).
// Falsche Antworten werden kurz markiert und zurückgenommen – die Klasse versucht es noch einmal.
// An den Dienst geht dieselbe Antwortform wie von einem Gerät, und zwar der ERSTE Versuch (c.submit).
// Kontext c: { s (Folie), local (Zustand an der Tafel), render(), submit(data), wheel (Glücksrad vorhanden), key }
import { html, md } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { withChart, fb } from '../core/parts.js';
import { gapAlts } from '/shared/types/content.js';
import { shuffled } from '/shared/types/common.js';

const L6 = 'ABCDEF';
const wheelBtn = (c) => (c.wheel ? html`<button type="button" class="btn big" data-action="wheel">${ic('refresh')}Nächstes Kind</button>` : '');
const dots = (n, cur, okAt) => html`<div class="bdots" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<i class="${i === cur ? 'cur' : ''}${okAt(i) ? ' ok' : ''}"></i>`)}</div>`;

// ---------- Multiple Choice: Frage oben, Antworten als große Kacheln unten ----------
const mc = {
  view(s, c) {
    const st = c.local, wrong = st.wrong || (st.wrong = []), done = !!st.done;
    return withChart(s.chart, c.key, html`<div class="bview bmc"><div class="bq anim">${md(s.question)}</div>
      <div class="btiles n${s.options.length} anim" style="--i:1">${s.options.map((o, i) => { const no = wrong.includes(i), ok = done && o.correct;
        return html`<button type="button" class="btile${no ? ' no' : ''}${ok ? ' ok' : ''}" data-action="t:pick" data-i="${i}" ${no || done ? 'disabled' : ''}><span class="bl">${L6[i]}</span><span class="bt">${o.text}</span>${ok ? ic('check', 'mk') : no ? ic('x', 'mk') : ''}</button>`; })}</div>
      ${done ? html`${fb(true, `${st.first === s.options.findIndex((o) => o.correct) ? 'Richtig! ' : 'Jetzt stimmt es. '}${s.explanation || ''}`)}<div class="bnav">${wheelBtn(c)}</div>` : wrong.length ? html`<div class="bhint no anim">${ic('x')}Das stimmt nicht – versucht es noch einmal.</div>` : ''}</div>`, s.source);
  },
  actions: {
    pick(el, c) {
      const st = c.local, s = c.s, i = +el.dataset.i;
      if (st.done || (st.wrong || []).includes(i)) return;
      if (st.first == null) { st.first = i; c.submit({ choice: i }); c.log(s.question, s.options[i].text, !!s.options[i].correct); }
      if (s.options[i].correct) st.done = true; else (st.wrong || (st.wrong = [])).push(i);
      c.render();
    },
  },
};

// ---------- Richtig/Falsch: eine Aussage nach der anderen ----------
const truefalse = {
  view(s, c) {
    const st = c.local, n = s.items.length, labels = s.labels || ['Richtig', 'Falsch'];
    if (!st.first) { st.first = s.items.map(() => null); st.solved = s.items.map(() => false); st.idx = 0; st.bad = null; }
    if (st.end) { // Übersicht am Ende
      const ok = s.items.filter((it, i) => st.first[i] === it.correct).length;
      return withChart(s.chart, c.key, html`<div class="bview btf"><div class="bq small anim">${md(s.question || 'Richtig oder falsch?')}</div>
        <div class="bsum anim" style="--i:1">${s.items.map((it, i) => html`<div class="bsum-row"><span class="bsum-m ${st.first[i] === it.correct ? 'ok' : 'no'}">${ic(st.first[i] === it.correct ? 'check' : 'refresh')}</span><span class="bsum-t">${it.text}</span><b class="bsum-a">${labels[it.correct ? 0 : 1]}</b></div>`)}</div>
        <div class="bhint anim" style="--i:2">${ic('check')}${ok} von ${n} beim ersten Versuch richtig.</div></div>`, s.source);
    }
    const i = st.idx, it = s.items[i], solved = st.solved[i];
    const btn = (v, l) => { const picked = solved && v === it.correct, bad = st.bad === v; return html`<button type="button" class="bchoice${picked ? ' ok' : ''}${bad ? ' no' : ''}" data-action="t:answer" data-v="${String(v)}" ${solved || bad ? 'disabled' : ''}>${picked ? ic('check') : bad ? ic('x') : ''}${l}</button>`; };
    return withChart(s.chart, c.key, html`<div class="bview btf"><div class="bq small anim">${md(s.question || 'Richtig oder falsch?')}</div>
      <div class="bstep">${dots(n, i, (k) => st.solved[k])}<span>Aussage ${i + 1} von ${n}</span></div>
      <div class="bstate anim">${it.text}</div>
      <div class="bchoices">${btn(true, labels[0])}${btn(false, labels[1])}</div>
      ${solved ? html`${fb(true, `${st.first[i] === it.correct ? 'Richtig! ' : 'Jetzt stimmt es. '}${it.explanation || ''}`)}<div class="bnav">${wheelBtn(c)}<button type="button" class="btn primary big" data-action="t:next">${i + 1 < n ? html`Nächste Aussage${ic('arrow')}` : html`Zur Übersicht${ic('arrow')}`}</button></div>`
      : st.bad !== null ? html`<div class="bhint no anim">${ic('x')}Das stimmt nicht – überlegt noch einmal.</div>` : ''}</div>`, s.source);
  },
  actions: {
    answer(el, c) {
      const st = c.local, s = c.s, i = st.idx, v = el.dataset.v === 'true';
      if (st.solved[i]) return;
      if (st.first[i] === null) { st.first[i] = v; c.submit({ answers: st.first }); c.log(s.items[i].text, (s.labels || ['Richtig', 'Falsch'])[v ? 0 : 1], v === s.items[i].correct); }
      if (v === s.items[i].correct) { st.solved[i] = true; st.bad = null; } else st.bad = v;
      c.render();
    },
    next(el, c) { const st = c.local; st.bad = null; if (st.idx + 1 < c.s.items.length) st.idx++; else st.end = true; c.render(); },
  },
};

// ---------- Zuordnen: Kategorien als Spalten, Begriffe als Karten im Vorrat unten ----------
const flat = (s) => s.categories.flatMap((cat, ci) => cat.items.map((text) => ({ text, cat: ci })));
const sortInit = (s, st) => { if (!st.order) { const fl = flat(s); st.order = shuffled(fl.map((_, i) => i), `tafel${s.id}`); st.first = fl.map(() => null); st.place = {}; st.pick = null; st.bad = null; } return flat(s); };
// Versuch: Begriff i in Kategorie k
function sortTry(c, i, k) {
  const st = c.local, fl = flat(c.s);
  if (!fl[i] || st.place[i] !== undefined) return;
  if (st.first[i] === null) { st.first[i] = k; c.submit({ answers: st.first }); c.log(fl[i].text, c.s.categories[k].name, fl[i].cat === k); }
  if (fl[i].cat === k) { st.place[i] = k; st.bad = null; st.last = i; } else { st.bad = i; st.badCat = k; }
  st.pick = null;
  c.render();
}
const sort = {
  view(s, c) {
    const st = c.local, fl = sortInit(s, st), n = fl.length;
    const rest = st.order.filter((i) => st.place[i] === undefined), placed = n - rest.length, all = !rest.length;
    const pool = rest.slice(0, n > 8 ? 6 : 8); // bei vielen Begriffen immer nur die nächsten sechs
    const cols = s.categories.map((cat, k) => { const mine = st.order.filter((i) => st.place[i] === k);
      return html`<div class="bcol${st.pick !== null ? ' target' : ''}${st.bad !== null && st.badCat === k ? ' shake' : ''}${mine.length > 8 ? ' dense' : ''}" data-action="t:drop" data-bdrop="${k}" data-k="${k}" role="button" tabindex="0" aria-label="Kategorie ${cat.name}"><div class="bcol-h">${cat.name}<small>${mine.length}</small></div>
        <div class="bcol-b">${mine.map((i) => html`<span class="bcard ok${st.last === i ? ' new' : ''}">${ic('check')}${fl[i].text}</span>`)}</div></div>`; });
    const ok1 = fl.filter((it, i) => st.first[i] === it.cat).length;
    return html`<div class="bview bsort"><div class="bq small anim">${md(s.question)}</div>
      <div class="bcols n${s.categories.length}">${cols}</div>
      ${all ? html`${fb(true, `Alles zugeordnet! ${ok1} von ${n} beim ersten Versuch richtig.`)}`
      : html`<div class="bpool"><div class="bpool-h">${st.pick !== null ? html`<b>„${fl[st.pick].text}“</b> – jetzt die passende Spalte antippen` : st.bad !== null ? html`<span class="no">${ic('x')}„${fl[st.bad].text}“ passt dort nicht – versucht es noch einmal.</span>` : 'Begriff antippen (oder ziehen), dann die Spalte antippen'}<small>${placed} von ${n} zugeordnet${rest.length > pool.length ? ` · ${rest.length - pool.length} weitere folgen` : ''}</small></div>
          <div class="bpool-c">${pool.map((i) => html`<button type="button" class="bcard${st.pick === i ? ' on' : ''}${st.bad === i ? ' back' : ''}" data-action="t:take" data-bdrag="${i}" data-i="${i}">${fl[i].text}</button>`)}</div></div>
        <div class="bnav">${wheelBtn(c)}</div>`}</div>`;
  },
  actions: {
    take(el, c) { const st = c.local, i = +el.dataset.i; st.pick = st.pick === i ? null : i; st.bad = null; c.render(); },
    drop(el, c) { const st = c.local; if (st.pick === null) return; sortTry(c, st.pick, +el.dataset.k); },
  },
  // Ziehen: Karte auf einer Spalte losgelassen
  dragDrop(c, value, dropValue) { sortTry(c, +value, +dropValue); },
};

// ---------- Lückentext: großer Text, Wortkasten unten, geprüft wird sofort beim Einsetzen ----------
const GAP_SPLIT = /(\[\[[^\]]+\]\])/;
const gapInit = (s, st) => { const alts = gapAlts(s.text); if (!st.bank) { st.bank = shuffled([...alts.map((a) => a[0]), ...(s.extra || [])].map((text, id) => ({ id, text })), `tafel${s.id}`); st.ok = {}; st.first = alts.map(() => null); st.pick = null; st.bad = null; } return alts; };
function gapTry(c, id, i) {
  const st = c.local, alts = gapAlts(c.s.text), chip = st.bank.find((x) => x.id === id);
  if (!chip || !alts[i] || st.ok[i] !== undefined || Object.values(st.ok).includes(id)) return;
  const right = alts[i].includes(chip.text);
  st.tried = st.tried || {};
  if (!st.tried[i]) { st.tried[i] = true; if (right) { st.first[i] = chip.text; st.firstOk = (st.firstOk || 0) + 1; } c.submit({ answers: st.first }); c.log(`Lücke ${i + 1} (${alts[i][0]})`, chip.text, right); } // nur der erste Versuch zählt
  if (right) { st.ok[i] = id; st.bad = null; } else { st.bad = i; st.badChip = id; }
  st.pick = null;
  c.render();
}
const gap = {
  view(s, c) {
    const st = c.local, alts = gapInit(s, st), n = alts.length, used = new Set(Object.values(st.ok)), byId = new Map(st.bank.map((x) => [x.id, x]));
    let i = -1;
    const parts = String(s.text || '').split(GAP_SPLIT).map((part) => {
      if (!GAP_SPLIT.test(part)) return md(part);
      i++;
      if (st.ok[i] !== undefined) return html`<span class="bgap ok">${byId.get(st.ok[i]).text}</span>`;
      return html`<button type="button" class="bgap blank${st.pick !== null ? ' target' : ''}${st.bad === i ? ' shake' : ''}" data-action="t:put" data-bdrop="${i}" data-i="${i}" aria-label="Lücke ${i + 1}"></button>`;
    });
    const okN = Object.keys(st.ok).length, all = n > 0 && okN === n, rest = st.bank.filter((x) => !used.has(x.id));
    return withChart(s.chart, c.key, html`<div class="bview bgapv">${s.tip ? html`<div class="tip anim">${ic('bulb')}<span>${md(s.tip)}</span></div>` : ''}
      <div class="btext anim">${parts}</div>
      ${all ? fb(true, `Alle Lücken gefüllt! ${st.firstOk || 0} von ${n} beim ersten Versuch richtig.`)
      : html`<div class="bpool"><div class="bpool-h">${st.pick !== null ? html`<b>„${byId.get(st.pick).text}“</b> – jetzt die passende Lücke antippen` : st.bad !== null ? html`<span class="no">${ic('x')}Das Wort passt dort nicht – versucht es noch einmal.</span>` : 'Wort antippen (oder ziehen), dann die Lücke antippen'}<small>${okN} von ${n} Lücken gefüllt</small></div>
          <div class="bpool-c">${rest.map((x) => html`<button type="button" class="bcard${st.pick === x.id ? ' on' : ''}${st.bad !== null && st.badChip === x.id ? ' back' : ''}" data-action="t:word" data-bdrag="${x.id}" data-id="${x.id}">${x.text}</button>`)}</div></div>
        <div class="bnav">${wheelBtn(c)}</div>`}</div>`, s.source);
  },
  actions: {
    word(el, c) { const st = c.local, id = +el.dataset.id; st.pick = st.pick === id ? null : id; st.bad = null; c.render(); },
    put(el, c) { const st = c.local; if (st.pick === null) return; gapTry(c, st.pick, +el.dataset.i); },
  },
  dragDrop(c, value, dropValue) { gapTry(c, +value, +dropValue); },
};

export const BOARD = { mc, truefalse, sort, gap };
