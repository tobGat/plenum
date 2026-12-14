// Darstellung: Multiple Choice, Richtig/Falsch, Zuordnen, Reihenfolge, Paare verbinden, Kurzantwort (mit Auswertung) und Arbeitsauftrag
import { html, raw, md, richLines, fmt, pct } from '../core/dom.js';
import { ic } from '../core/icons.js';
// Erklärung als eigenes Element – so findet die Übersetzungshilfe den Text auch hinter „Richtig!“
const expl = (t) => (t ? html`<span>${t}</span>` : '');
import { withChart, fb, ring, seg, eRow, OKC, NOCS, srcLine, timerHtml, timerBar, gfxHtml } from '../core/parts.js';
import { shuffled } from '/shared/types/common.js';
import { mixed, shortOk, mcRight, mcMulti, mcOk } from '/shared/types/exercises.js';

const L6 = 'ABCDEF';
const MULTI_TIP = html`<div class="tip anim">${ic('check')}<span>Mehrere Antworten sind richtig – wähle alle aus.</span></div>`;
// Auswertung als Balkenzeilen (nur Lehrkraft)
function evalBox(s, c, rows, legend) {
  const a = c.agg || {}, students = a.students ?? a.n ?? 0, avg = a.total ? fmt((a.ok / a.total) * 100) : null;
  return html`<div class="chartbox evalbox anim${s.chart ? ' stack' : ''}"><div class="ev-h">${ic('bars')}<h4>Auswertung: So hat die Klasse geantwortet</h4></div>
    <div class="esum">${students ? `${students} ${students === 1 ? 'Person hat' : 'Personen haben'} geantwortet${avg ? ` · im Schnitt ${avg} % richtig` : ''}` : 'Noch keine Antworten. Das Diagramm füllt sich live, sobald die Klasse arbeitet.'}</div>
    <div class="elg">${legend}</div><div class="erows${rows.length >= 7 && !s.chart ? ' cols' : ''}">${rows}</div>
    <div class="src">Quelle: Übung in unserer Klasse, ${(c.date ? new Date(c.date) : new Date()).toLocaleDateString('de-AT')}, ${students} Teilnehmende.</div></div>`;
}
const lg = (a, b) => html`<span><i style="background:${OKC}"></i>${a}</span><span><i style="background:${NOCS[0]}"></i>${b}</span>`;

export const mc = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>${mcMulti(s) ? MULTI_TIP : ''}`;
    if (c.prefs.eval) {
      const a = c.agg || { counts: {}, n: 0 }, K = (i) => `${s.id}|${i}`;
      const rows = s.options.map((o, i) => { const v = a.counts[i] || 0; return eRow(html`<b>${L6[i]}</b> ${o.text}`, o.correct ? '✓ richtig' : '', seg(K(i), v, a.n, o.correct ? OKC : NOCS[0], ''), `${v} von ${a.n}`); });
      return withChart(s.chart, c.key, html`${q}${evalBox(s, c, rows, lg(mcMulti(s) ? 'richtige Antworten' : 'richtige Antwort', 'falsche Antworten'))}${s.explanation ? fb(true, s.explanation) : ''}`, s.source);
    }
    // c.solution (PDF „Mit Lösungen“): richtige Antwort markiert, Erklärung darunter
    const sol = !!c.solution;
    return withChart(s.chart, c.key, html`${q}<div class="opts">${s.options.map((o, i) => html`<div class="opt static anim${sol && o.correct ? ' ok' : ''}" style="--i:${i + 1}"><span class="bd">${L6[i]}</span><span class="ot">${o.text}</span>${sol && o.correct ? ic('check', 'mk') : ''}</div>`)}</div>${sol && s.explanation ? fb(true, s.explanation) : ''}`, s.source);
  },
  student(d, c) {
    if (d.multi) { // mehrere richtige Antworten: auswählen, dann prüfen
      const done = c.local.mcDone ?? d.mine != null, sel = c.local.mcSel || (c.local.mcSel = Array.isArray(d.mine) ? d.mine.slice() : []), all = done && d.right.length === sel.length && d.right.every((i) => sel.includes(i));
      return withChart(d.chart, c.key, html`<div class="qbox anim">${md(d.question)}</div>${MULTI_TIP}<div class="opts">${d.options.map((o, i) => {
        const on = sel.includes(i), right = d.right.includes(i), cl = done ? (right ? (on ? 'ok' : 'ok miss') : on ? 'no' : '') : on ? 'sel' : '';
        return html`<button class="opt anim ${cl}" style="--i:${i + 1}" ${done ? 'disabled' : ''} data-action="t:toggle" data-i="${i}" aria-pressed="${String(on)}"><span class="bd${on ? ' on' : ''}">${L6[i]}</span><span class="ot">${o}</span>${done && right ? ic('check', 'mk') : done && on ? ic('x', 'mk') : ''}</button>`;
      })}</div>${done ? fb(all, html`${all ? 'Richtig! ' : 'Noch nicht ganz – grün sind die richtigen Antworten. '}${expl(d.explanation)}`)
        : html`<div class="taprow"><small class="muted">${sel.length ? `${sel.length} gewählt` : 'Wähle alle richtigen Antworten.'}</small><button type="button" class="btn primary big" data-action="t:check" ${sel.length ? '' : 'disabled'}>${ic('check')}Prüfen</button></div>`}`, d.source);
    }
    const st = c.local.mc ?? d.mine, done = st != null;
    return withChart(d.chart, c.key, html`<div class="qbox anim">${md(d.question)}</div><div class="opts">${d.options.map((o, i) => {
      const cl = done ? (i === d.correct ? 'ok' : i === st ? 'no' : '') : '';
      return html`<button class="opt anim ${cl}" style="--i:${i + 1}" ${done ? 'disabled' : ''} data-action="t:pick" data-i="${i}"><span class="bd">${L6[i]}</span><span class="ot">${o}</span>${cl === 'ok' ? ic('check', 'mk') : cl === 'no' ? ic('x', 'mk') : ''}</button>`;
    })}</div>${done ? fb(st === d.correct, html`${st === d.correct ? 'Richtig! ' : 'Leider nicht. '}${expl(d.explanation)}`) : ''}`, d.source);
  },
  studentActions: {
    pick(el, c) { if ((c.local.mc ?? c.p.data.mine) != null) return; c.local.mc = +el.dataset.i; c.render(); c.submit({ choice: +el.dataset.i }); },
    toggle(el, c) { const sel = c.local.mcSel, i = +el.dataset.i; if (!sel || (c.local.mcDone ?? c.p.data.mine != null)) return; const k = sel.indexOf(i); if (k >= 0) sel.splice(k, 1); else sel.push(i); c.render(); },
    check(el, c) {
      const d = c.p.data, sel = c.local.mcSel || [];
      if (!sel.length || (c.local.mcDone ?? d.mine != null)) return;
      c.local.mcDone = true; c.render(); c.submit({ choices: sel });
      if (c.log) c.log(d.question, sel.slice().sort((a, b) => a - b).map((i) => d.options[i]).join(' · '), d.right.length === sel.length && d.right.every((i) => sel.includes(i)));
    },
  },
};

function scoreBox(ok, n) { return html`<div class="score">${ring(ok / n, null, 48, ok === n ? 'ok' : '')}<div><b>${ok} von ${n}</b> richtig</div></div>`; }

export const truefalse = {
  host(s, c) {
    const L = s.labels || ['Richtig', 'Falsch'], q = html`<div class="qbox anim">${md(s.question)}</div>`;
    if (c.prefs.eval) {
      const a = c.agg || { items: [] };
      const rows = s.items.map((it, i) => { const x = a.items[i] || { right: 0, wrong: 0, n: 0 }; return eRow(it.text, `Lösung: ${it.correct ? L[0] : L[1]}`, html`${seg(`${s.id}|${i}|r`, x.right, x.n, OKC, '✓')}${seg(`${s.id}|${i}|w`, x.wrong, x.n, NOCS[0], '✗')}`, `n = ${x.n}`, it.explanation); });
      return withChart(s.chart, c.key, html`${q}${evalBox(s, c, rows, lg('richtig beurteilt', 'falsch beurteilt'))}`, s.source);
    }
    const sol = !!c.solution, ch = (it, v) => html`<span class="choice${sol && it.correct === v ? ` good${v ? '' : ' isno'}` : ''}">${L[v ? 0 : 1]}</span>`;
    return withChart(s.chart, c.key, html`${q}<div class="items${s.items.length >= 6 ? ' two' : ''}">${s.items.map((it, i) => html`<div class="item anim" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx">${it.text}</div><div class="choices">${ch(it, true)}${ch(it, false)}</div>${sol && it.explanation ? html`<div class="ex">${it.explanation}</div>` : ''}</div>`)}</div>`, s.source);
  },
  student(d, c) {
    const st = c.local.tf || (c.local.tf = d.mine ? d.mine.slice() : d.items.map(() => null));
    let n = 0, ok = 0;
    const rows = d.items.map((it, i) => {
      const a = st[i], done = a !== null && a !== undefined;
      if (done) { n++; if (a === it.correct) ok++; }
      const b = (v, l) => { const pick = done && a === v; return html`<button class="choice${pick ? (a === it.correct ? ' good' : ' bad') : ''}${done && !pick && v === it.correct ? ' right' : ''}" ${done ? 'disabled' : ''} data-action="t:answer" data-i="${i}" data-v="${String(v)}">${l}</button>`; };
      return html`<div class="item anim ${done ? (a === it.correct ? 'ok' : 'no') : ''}" style="--i:${i + 1}"><span class="inr">${done ? ic(a === it.correct ? 'check' : 'x') : i + 1}</span><div class="tx">${it.text}</div><div class="choices">${b(true, d.labels[0])}${b(false, d.labels[1])}</div>${done && it.explanation ? html`<div class="ex">${it.explanation}</div>` : ''}</div>`;
    });
    return withChart(d.chart, c.key, html`<div class="qbox anim">${md(d.question)}</div><div class="items">${rows}</div>${n === d.items.length ? scoreBox(ok, n) : ''}`, d.source);
  },
  studentActions: { answer(el, c) { const st = c.local.tf, i = +el.dataset.i; if (st[i] !== null && st[i] !== undefined) return; st[i] = el.dataset.v === 'true'; c.render(); c.submit({ answers: st }); } },
};

export const sort = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`;
    const flat = s.categories.flatMap((cat, ci) => cat.items.map((text) => ({ text, cat: ci })));
    if (c.prefs.eval) {
      const a = c.agg || { items: [] };
      const rows = flat.map((it, i) => {
        const x = a.items[i] || { c: {}, n: 0 }, wrong = s.categories.map((cat, k) => [k, x.c[k] || 0]).filter(([k, v]) => k !== it.cat && v).sort((p, q2) => q2[1] - p[1]);
        return eRow(it.text, `Lösung: ${s.categories[it.cat].name}`, html`${seg(`${s.id}|${i}|c${it.cat}`, x.c[it.cat] || 0, x.n, OKC, s.categories[it.cat].name)}${wrong.map(([k, v], j) => seg(`${s.id}|${i}|c${k}`, v, x.n, NOCS[j % NOCS.length], s.categories[k].name))}`, `n = ${x.n}`);
      });
      return html`${q}${evalBox(s, c, rows, lg('richtig zugeordnet', 'falsch zugeordnet (mit gewählter Spalte)'))}${srcLine(s.source)}`;
    }
    // c.solution (PDF „Mit Lösungen“): Begriffe unter ihrer Kategorie
    // Kategorien als farbige Kisten: in der Aufgabe leer, in der Lösung (auch PDF „Mit Lösungen“) mit ihren Begriffen
    const bucket = (cat, ci, cards) => html`<div class="bucket anim" style="--i:${ci + 1}"><div class="bk-h">${cat.name}</div><div class="bk-b${cards ? '' : ' empty'}">${cards || html`<span aria-hidden="true">?</span>`}</div></div>`;
    if (c.solution) return html`${q}<div class="buckets">${s.categories.map((cat, ci) => bucket(cat, ci, cat.items.map((text) => html`<span class="sortcard">${text}</span>`)))}</div>${srcLine(s.source)}`;
    // Begriffe gemischt zeigen – in der Reihenfolge der Kategorien wäre die Lösung schon abzulesen
    return html`${q}<div class="buckets">${s.categories.map((cat, ci) => bucket(cat, ci, null))}</div><div class="sortpool kpool">${shuffled(flat, `beamer${s.id}`).map((it, i) => html`<span class="sortcard anim" style="--i:${i}">${it.text}</span>`)}</div>${srcLine(s.source)}`;
  },
  student(d, c) {
    const n = d.items.length, st = c.local.sort || (c.local.sort = d.mine ? d.mine.slice() : Array(n).fill(null));
    let cnt = 0, ok = 0;
    const two = n >= 6 && d.categories.join('').length <= 26;
    const rows = d.items.map((it, j) => {
      const a = st[it.i], done = a !== null && a !== undefined;
      if (done) { cnt++; if (a === it.cat) ok++; }
      return html`<div class="item anim ${done ? (a === it.cat ? 'ok' : 'no') : ''}" style="--i:${j + 1}"><span class="inr">${done ? ic(a === it.cat ? 'check' : 'x') : j + 1}</span><div class="tx">${it.text}</div><div class="choices">${d.categories.map((cat, k) => {
        const pick = done && a === k;
        return html`<button class="choice${pick ? (k === it.cat ? ' good' : ' bad') : ''}${done && !pick && k === it.cat ? ' right' : ''}" ${done ? 'disabled' : ''} data-action="t:place" data-i="${it.i}" data-k="${k}">${cat}</button>`;
      })}</div></div>`;
    });
    return html`<div class="qbox anim">${md(d.question)}</div><div class="items${two ? ' two' : ''}">${rows}</div>${cnt === n ? scoreBox(ok, n) : ''}${srcLine(d.source)}`;
  },
  studentActions: { place(el, c) { const st = c.local.sort, i = +el.dataset.i; if (st[i] !== null && st[i] !== undefined) return; st[i] = +el.dataset.k; c.render(); c.submit({ answers: st }); } },
};

// ---------- Reihenfolge ----------
// Zeitstrahl: Stellen in einer Reihe (auf schmalen Geräten untereinander), jede mit ihrer Beschriftung (Jahreszahl) oder Nummer.
// slot(k) liefert den Inhalt der Stelle k.
const tline = (n, dates, slot) => html`<div class="tline anim" style="--n:${n}">${Array.from({ length: n }, (_, k) => html`<div class="tl-slot"><span class="tl-date">${dates && dates[k] ? dates[k] : k + 1}</span>${slot(k)}</div>`)}</div>`;
const evalPerm = (s, c, labels, legend) => {
  const a = c.agg || { items: [] };
  return evalBox(s, c, labels.map((l, i) => { const x = a.items[i] || { right: 0, n: 0 }; return eRow(l[0], l[1], html`${seg(`${s.id}|${i}|r`, x.right, x.n, OKC, '✓')}${seg(`${s.id}|${i}|w`, x.n - x.right, x.n, NOCS[0], '✗')}`, `n = ${x.n}`); }), legend);
};
export const order = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`;
    if (c.prefs.eval) return html`${q}${evalPerm(s, c, s.items.map((t, i) => [html`<b>${i + 1}.</b> ${t}`, '']), lg('an der richtigen Stelle', 'an einer falschen Stelle'))}${s.explanation ? fb(true, s.explanation) : ''}${srcLine(s.source)}`;
    // c.solution (PDF „Mit Lösungen“): richtige Reihenfolge – sonst gemischt mit leeren Nummernfeldern
    const sol = !!c.solution, list = sol ? s.items.map((text, i) => ({ text, i })) : mixed(s.items.map((text, i) => ({ text, i })), `beamer${s.id}`);
    if (s.timeline) return html`${q}${tline(s.items.length, s.dates, (k) => (sol ? html`<div class="tl-card ok">${s.items[k]}</div>` : html`<div class="tl-card empty"></div>`))}${sol ? '' : html`<div class="sortpool kpool tl-pool">${list.map((it, j) => html`<span class="sortcard anim" style="--i:${j}">${it.text}</span>`)}</div>`}${sol && s.explanation ? fb(true, s.explanation) : ''}${srcLine(s.source)}`;
    return html`${q}<div class="items${list.length >= 6 ? ' two' : ''}">${list.map((it, j) => html`<div class="item anim${sol ? ' ok' : ''}" style="--i:${j + 1}"><span class="inr${sol ? '' : ' blank'}">${sol ? it.i + 1 : ''}</span><div class="tx">${it.text}</div></div>`)}</div>${sol && s.explanation ? fb(true, s.explanation) : ''}${srcLine(s.source)}`;
  },
  student(d, c) {
    const n = d.items.length, st = c.local.order || (c.local.order = d.mine ? { seq: d.mine.slice(), done: true } : { seq: [], done: false });
    if (d.timeline) { // Ereignisse antippen – sie rücken der Reihe nach auf den Zeitstrahl; eine Stelle antippen nimmt sie wieder herunter
      const byI = new Map(d.items.map((it) => [it.i, it.text])), ok = st.seq.filter((x, i) => x === i).length, rest = d.items.filter((it) => !st.seq.includes(it.i));
      const head = html`<div class="qbox anim">${md(d.question)}</div>`;
      if (st.done) return html`${head}${tline(n, d.dates, (k) => html`<div class="tl-card ${st.seq[k] === k ? 'ok' : 'no'}">${byI.get(st.seq[k])}${st.seq[k] === k ? '' : html`<small>${ic('arrow')}richtig: <b>${byI.get(k)}</b></small>`}</div>`)}${scoreBox(ok, n)}${d.explanation ? fb(ok === n, html`${ok === n ? 'Richtig! ' : 'Noch nicht ganz. '}${expl(d.explanation)}`) : ''}${srcLine(d.source)}`;
      return html`${head}<p class="taphint anim">${ic('info')}Tippe die Ereignisse der Reihe nach an – zuerst, was am frühesten war.</p>
        ${tline(n, d.dates, (k) => (st.seq[k] !== undefined ? html`<button type="button" class="tl-card set" data-action="t:slot" data-k="${k}" title="Antippen nimmt den Eintrag wieder herunter">${byI.get(st.seq[k])}</button>` : html`<div class="tl-card empty${k === st.seq.length ? ' next' : ''}"></div>`))}
        <div class="sortpool tl-pool">${rest.map((it, j) => html`<button type="button" class="sortcard tap anim" style="--i:${j}" data-action="t:tap" data-i="${it.i}">${it.text}</button>`)}</div>
        <div class="taprow">${st.seq.length ? html`<button type="button" class="btn" data-action="t:clear">${ic('refresh')}Zurücksetzen</button>` : ''}${st.seq.length === n ? html`<button type="button" class="btn primary big" data-action="t:check">${ic('check')}Prüfen</button>` : html`<small class="muted">${st.seq.length} von ${n} gesetzt</small>`}</div>${srcLine(d.source)}`;
    }
    if (st.done) {
      const byI = new Map(d.items.map((it) => [it.i, it.text])), ok = st.seq.filter((x, i) => x === i).length;
      return html`<div class="qbox anim">${md(d.question)}</div><div class="items">${st.seq.map((x, i) => html`<div class="item anim ${x === i ? 'ok' : 'no'}" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx">${byI.get(x)}</div><span class="imk">${ic(x === i ? 'check' : 'x')}</span>${x === i ? '' : html`<div class="ex">${ic('arrow')}<span>Richtig an dieser Stelle: <b>${byI.get(i)}</b></span></div>`}</div>`)}</div>
        ${scoreBox(ok, n)}${d.explanation ? fb(ok === n, html`${ok === n ? 'Richtig! ' : 'Noch nicht ganz. '}${expl(d.explanation)}`) : ''}${srcLine(d.source)}`;
    }
    return html`<div class="qbox anim">${md(d.question)}</div><p class="taphint anim">${ic('info')}Tippe die Einträge der Reihe nach an – zuerst, was am Anfang steht.</p>
      <div class="items">${d.items.map((it, j) => { const pos = st.seq.indexOf(it.i);
        return html`<button type="button" class="item tap anim${pos >= 0 ? ' on' : ''}" style="--i:${j + 1}" data-action="t:tap" data-i="${it.i}"><span class="inr${pos >= 0 ? '' : ' blank'}">${pos >= 0 ? pos + 1 : ''}</span><span class="tx">${it.text}</span></button>`; })}</div>
      <div class="taprow">${st.seq.length ? html`<button type="button" class="btn" data-action="t:clear">${ic('refresh')}Zurücksetzen</button>` : ''}${st.seq.length === n ? html`<button type="button" class="btn primary big" data-action="t:check">${ic('check')}Prüfen</button>` : html`<small class="muted">${st.seq.length} von ${n} gewählt</small>`}</div>${srcLine(d.source)}`;
  },
  studentActions: {
    tap(el, c) { const st = c.local.order, i = +el.dataset.i, at = st.seq.indexOf(i); if (st.done) return; if (at >= 0) st.seq.splice(at, 1); else st.seq.push(i); c.render(); },
    clear(el, c) { const st = c.local.order; if (st.done) return; st.seq = []; c.render(); },
    slot(el, c) { const st = c.local.order; if (st.done) return; st.seq.splice(+el.dataset.k, 1); c.render(); },
    check(el, c) {
      const st = c.local.order, d = c.p.data;
      if (st.done || st.seq.length !== d.items.length) return;
      st.done = true; c.render(); c.submit({ order: st.seq });
      if (c.log) { const byI = new Map(d.items.map((it) => [it.i, it.text])); st.seq.forEach((x, i) => c.log(`Platz ${i + 1}`, byI.get(x), x === i)); }
    },
  },
};

// ---------- Paare verbinden ----------
export const match = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`;
    if (c.prefs.eval) return html`${q}${evalPerm(s, c, s.pairs.map((x) => [x.left, `Lösung: ${x.right}`]), lg('richtig verbunden', 'falsch verbunden'))}${srcLine(s.source)}`;
    if (c.solution) return html`${q}<div class="items">${s.pairs.map((x, i) => html`<div class="item ok anim" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx mpair"><b>${x.left}</b><span class="marrow" aria-hidden="true">→</span><span>${x.right}</span></div></div>`)}</div>${srcLine(s.source)}`;
    const right = mixed(s.pairs.map((x) => x.right), `beamer${s.id}`);
    return html`${q}<div class="matchgrid anim"><div class="mcol">${s.pairs.map((x) => html`<div class="mcard l">${x.left}</div>`)}</div><div class="mcol">${right.map((t) => html`<div class="mcard">${t}</div>`)}</div></div>${srcLine(s.source)}`;
  },
  student(d, c) {
    const n = d.left.length, st = c.local.match || (c.local.match = d.mine ? { pairs: d.mine.slice(), pick: null, done: true } : { pairs: Array(n).fill(null), pick: null, done: false });
    const byI = new Map(d.right.map((r) => [r.i, r.text]));
    if (st.done) {
      const ok = st.pairs.filter((x, i) => x === i).length;
      return html`<div class="qbox anim">${md(d.question)}</div><div class="items">${d.left.map((l, i) => html`<div class="item anim ${st.pairs[i] === i ? 'ok' : 'no'}" style="--i:${i + 1}"><span class="inr">${ic(st.pairs[i] === i ? 'check' : 'x')}</span><div class="tx"><b>${l}</b> – ${byI.get(st.pairs[i])}</div>${st.pairs[i] === i ? '' : html`<div class="ex">${ic('arrow')}<span>Richtig: <b>${byI.get(i)}</b></span></div>`}</div>`)}</div>${scoreBox(ok, n)}${srcLine(d.source)}`;
    }
    const cnt = st.pairs.filter((x) => x !== null).length;
    return html`<div class="qbox anim">${md(d.question)}</div><p class="taphint anim">${ic('info')}${st.pick !== null ? html`<b>„${d.left[st.pick]}“</b> – tippe jetzt rechts an, was dazugehört.` : 'Tippe links einen Eintrag an, dann rechts den passenden.'}</p>
      <div class="matchgrid anim"><div class="mcol">${d.left.map((l, i) => html`<button type="button" class="mcard l tap${st.pick === i ? ' on' : ''}${st.pairs[i] !== null ? ' set' : ''}" data-action="t:left" data-i="${i}">${st.pairs[i] !== null ? html`<span class="mnr">${i + 1}</span>` : ''}<span>${l}</span></button>`)}</div>
        <div class="mcol">${d.right.map((r) => { const at = st.pairs.indexOf(r.i); return html`<button type="button" class="mcard tap${at >= 0 ? ' set' : ''}${st.pick !== null ? ' target' : ''}" data-action="t:right" data-i="${r.i}">${at >= 0 ? html`<span class="mnr">${at + 1}</span>` : ''}<span>${r.text}</span></button>`; })}</div></div>
      <div class="taprow">${cnt ? html`<button type="button" class="btn" data-action="t:clear">${ic('refresh')}Zurücksetzen</button>` : ''}${cnt === n ? html`<button type="button" class="btn primary big" data-action="t:check">${ic('check')}Prüfen</button>` : html`<small class="muted">${cnt} von ${n} verbunden</small>`}</div>${srcLine(d.source)}`;
  },
  studentActions: {
    // links: auswählen (ein schon verbundenes Paar wird dabei gelöst)
    left(el, c) { const st = c.local.match, i = +el.dataset.i; if (st.done) return; st.pairs[i] = null; st.pick = i; c.render(); },
    right(el, c) {
      const st = c.local.match, r = +el.dataset.i;
      if (st.done) return;
      const at = st.pairs.indexOf(r);
      if (st.pick === null) { if (at >= 0) { st.pairs[at] = null; c.render(); } return; } // ohne Auswahl: Verbindung lösen
      if (at >= 0) st.pairs[at] = null;
      st.pairs[st.pick] = r;
      const next = st.pairs.findIndex((x, i) => x === null && i > st.pick); // gleich mit dem nächsten freien Eintrag weiter
      st.pick = next >= 0 ? next : st.pairs.indexOf(null) >= 0 ? st.pairs.indexOf(null) : null;
      c.render();
    },
    clear(el, c) { const st = c.local.match; if (st.done) return; st.pairs.fill(null); st.pick = null; c.render(); },
    check(el, c) {
      const st = c.local.match, d = c.p.data;
      if (st.done || st.pairs.includes(null)) return;
      st.done = true; st.pick = null; c.render(); c.submit({ answers: st.pairs });
      if (c.log) { const byI = new Map(d.right.map((r) => [r.i, r.text])); st.pairs.forEach((x, i) => c.log(d.left[i], byI.get(x), x === i)); }
    },
  },
};

// ---------- Bild beschriften ----------
// Bild der Folie mit nummerierten Punkten. src: Adresse des Bildes (oder fertige Grafik als HTML); pin(i) liefert Klasse und Inhalt des Punkts.
const pinImage = (g, mediaUrl, pins, pin) => {
  if (!g || !g.src) return html`<div class="lblimg none">${ic('pin')}<span>Noch kein Bild gewählt</span></div>`;
  const isSvg = g.src.startsWith('lib:') || g.src.startsWith('icon:');
  return html`<div class="lblimg${isSvg ? ' svg' : ''}"><div class="lblbox">${isSvg ? gfxHtml({ src: g.src }, mediaUrl) : html`<img src="${g.src.startsWith('media:') ? (mediaUrl ? mediaUrl(g.src.slice(6)) : '') : g.src}" alt="" draggable="false">`}
    ${pins.map((p, i) => { const x = pin(i); return html`<${x.tag || 'span'} class="lpin ${x.cls || ''}" style="left:${p.x}%;top:${p.y}%" ${raw(x.attrs || '')}>${x.text ?? i + 1}</${x.tag || 'span'}>`; })}</div>${g.caption ? html`<div class="lblcap">${g.caption}</div>` : ''}</div>`;
};
export const label = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`, sol = !!c.solution;
    if (c.prefs.eval) return html`${q}<div class="lblgrid"><div>${pinImage(s.graphic, c.mediaUrl, s.labels, () => ({}))}</div><div>${evalPerm(s, c, s.labels.map((l, i) => [html`<b>${i + 1}</b> ${l.text}`, '']), lg('richtig zugeordnet', 'falsch zugeordnet'))}</div></div>${srcLine(s.source)}`;
    const words = sol ? s.labels.map((l, i) => ({ i, text: l.text })) : mixed(s.labels.map((l, i) => ({ i, text: l.text })), `beamer${s.id}`);
    return html`${q}<div class="lblgrid anim"><div>${pinImage(s.graphic, c.mediaUrl, s.labels, () => ({ cls: sol ? 'ok' : '' }))}</div>
      <div class="lblside">${sol ? html`<div class="items">${words.map((w) => html`<div class="item ok"><span class="inr">${w.i + 1}</span><div class="tx">${w.text}</div></div>`)}</div>`
        : html`<div class="lblwords">${words.map((w, j) => html`<span class="sortcard anim" style="--i:${j}">${w.text}</span>`)}</div><div class="lbllines">${s.labels.map((_, i) => html`<div class="lblline"><span class="inr">${i + 1}</span><i></i></div>`)}</div>`}</div></div>${srcLine(s.source)}`;
  },
  student(d, c) {
    const n = d.pins.length, g = c.p.graphic, st = c.local.label || (c.local.label = d.mine ? { ans: d.mine.slice(), pick: null, done: true } : { ans: Array(n).fill(null), pick: null, done: false });
    const byI = new Map(d.words.map((w) => [w.i, w.text])), q = html`<div class="qbox anim">${md(d.question)}</div>`;
    if (st.done) {
      const ok = st.ans.filter((x, i) => x === i).length;
      return html`${q}<div class="lblgrid"><div>${pinImage(g, null, d.pins, (i) => ({ cls: st.ans[i] === i ? 'ok' : 'no' }))}</div>
        <div class="items">${st.ans.map((x, i) => html`<div class="item anim ${x === i ? 'ok' : 'no'}" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx">${byI.get(x)}</div><span class="imk">${ic(x === i ? 'check' : 'x')}</span>${x === i ? '' : html`<div class="ex">${ic('arrow')}<span>Richtig: <b>${byI.get(i)}</b></span></div>`}</div>`)}</div></div>${scoreBox(ok, n)}${srcLine(d.source)}`;
    }
    const used = new Set(st.ans.filter((x) => x !== null)), cnt = used.size;
    return html`${q}<p class="taphint anim">${ic('info')}${st.pick !== null ? html`<b>„${byI.get(st.pick)}“</b> – tippe jetzt den passenden Punkt im Bild an.` : 'Tippe einen Begriff an, dann den passenden Punkt im Bild.'}</p>
      <div class="lblgrid"><div>${pinImage(g, null, d.pins, (i) => ({ tag: 'button', cls: `tap${st.ans[i] !== null ? ' set' : ''}${st.pick !== null ? ' target' : ''}`, attrs: `type="button" data-action="t:pin" data-i="${i}" aria-label="Punkt ${i + 1}"` }))}</div>
        <div class="lblside"><div class="lblwords">${d.words.map((w) => html`<button type="button" class="sortcard tap${st.pick === w.i ? ' on' : ''}${used.has(w.i) ? ' used' : ''}" data-action="t:word" data-i="${w.i}">${w.text}</button>`)}</div>
          <div class="lbllines">${st.ans.map((x, i) => html`<button type="button" class="lblline tap${x !== null ? ' set' : ''}" data-action="t:pin" data-i="${i}"><span class="inr">${i + 1}</span><span class="tx">${x !== null ? byI.get(x) : ''}</span></button>`)}</div></div></div>
      <div class="taprow">${cnt ? html`<button type="button" class="btn" data-action="t:clear">${ic('refresh')}Zurücksetzen</button>` : ''}${cnt === n ? html`<button type="button" class="btn primary big" data-action="t:check">${ic('check')}Prüfen</button>` : html`<small class="muted">${cnt} von ${n} beschriftet</small>`}</div>${srcLine(d.source)}`;
  },
  studentActions: {
    // Begriff wählen (ein schon gesetzter wird dabei wieder frei)
    word(el, c) { const st = c.local.label, w = +el.dataset.i; if (st.done) return; const at = st.ans.indexOf(w); if (at >= 0) st.ans[at] = null; st.pick = st.pick === w ? null : w; c.render(); },
    // Punkt (im Bild oder in der Liste): gewählten Begriff setzen – ohne Auswahl den Punkt wieder leeren
    pin(el, c) {
      const st = c.local.label, i = +el.dataset.i;
      if (st.done) return;
      if (st.pick === null) { if (st.ans[i] !== null) { st.ans[i] = null; c.render(); } return; }
      st.ans[i] = st.pick; st.pick = null; c.render();
    },
    clear(el, c) { const st = c.local.label; if (st.done) return; st.ans.fill(null); st.pick = null; c.render(); },
    check(el, c) {
      const st = c.local.label, d = c.p.data;
      if (st.done || st.ans.includes(null)) return;
      st.done = true; st.pick = null; c.render(); c.submit({ answers: st.ans });
      if (c.log) { const byI = new Map(d.words.map((w) => [w.i, w.text])); st.ans.forEach((x, i) => c.log(`Punkt ${i + 1}`, byI.get(x), x === i)); }
    },
  },
};

// ---------- Kurzantwort ----------
export const short = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`, hint = s.hint ? html`<div class="tip anim">${ic('bulb')}<span>${md(s.hint)}</span></div>` : '';
    if (c.prefs.eval) {
      const a = c.agg || { n: 0, ok: 0, wrong: [] };
      const rows = [eRow(s.answers[0], '✓ richtig', seg(`${s.id}|ok`, a.ok || 0, a.n, OKC, ''), `${a.ok || 0} von ${a.n || 0}`), ...(a.wrong || []).map((w, i) => eRow(w.text, '', seg(`${s.id}|w${i}`, w.n, a.n, NOCS[0], ''), `${w.n} von ${a.n}`))];
      return withChart(s.chart, c.key, html`${q}${evalBox(s, c, rows, lg('richtige Antwort', 'häufige falsche Antworten'))}${s.explanation ? fb(true, s.explanation) : ''}`, s.source);
    }
    return withChart(s.chart, c.key, html`${q}${hint}${c.solLive ? html`<div class="solbig anim" style="--i:1">${ic('check')}<div><small>Lösung</small><b>${s.answers[0]}</b>${s.answers.length > 1 ? html`<span>Auch richtig: ${s.answers.slice(1).join(' · ')}</span>` : ''}</div></div>${s.explanation ? fb(true, s.explanation) : ''}` : c.solution ? fb(true, html`Lösung: <b>${s.answers[0]}</b>${s.explanation ? html` – ${s.explanation}` : ''}`) : html`<div class="shortline anim" style="--i:1">${ic('pen')}<span>Antwort eintippen</span></div>`}`, s.source);
  },
  student(d, c) {
    const st = c.local.short ?? d.mine, done = st != null, ok = done && shortOk(d, st);
    const q = html`<div class="qbox anim">${md(d.question)}</div>${d.hint ? html`<div class="tip anim">${ic('bulb')}<span>${md(d.hint)}</span></div>` : ''}`;
    if (!done) return withChart(d.chart, c.key, html`${q}<form class="card wordform anim" data-action="t:send"><input class="field big" name="t" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Deine Antwort …" aria-label="Deine Antwort">
      <div class="formrow"><small class="muted">Du hast einen Versuch.</small><button class="btn primary">${ic('check')}Prüfen</button></div></form>`, d.source);
    return withChart(d.chart, c.key, html`${q}<div class="item anim ${ok ? 'ok' : 'no'}"><span class="inr">${ic(ok ? 'check' : 'x')}</span><div class="tx">Deine Antwort: <b>${st}</b></div></div>
      ${fb(ok, html`${ok ? 'Richtig! ' : html`Leider nicht. Richtig ist: <b>${d.answers[0]}</b>. `}${expl(d.explanation)}`)}`, d.source);
  },
  studentActions: {
    send(el, c) {
      const t = el.querySelector('input').value.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!t || (c.local.short ?? c.p.data.mine) != null) return;
      c.local.short = t; c.render(); c.submit({ text: t });
      if (c.log) c.log(c.p.data.question, t, shortOk(c.p.data, t));
    },
  },
};

function formChips(f) {
  const out = [], t = String(f || '');
  if (/allein/i.test(t)) out.push(html`<span class="chip">${ic('user')}allein</span>`);
  if (/dann/i.test(t) && out.length) out.push(html`<span class="arr">${ic('arrow')}</span>`);
  if (/zu zweit|partner/i.test(t)) out.push(html`<span class="chip">${ic('users')}zu zweit</span>`);
  if (/gruppe/i.test(t)) out.push(html`<span class="chip">${ic('users')}in der Gruppe</span>`);
  if (/heft/i.test(t)) out.push(html`<span class="chip">${ic('notebook')}ins Heft</span>`);
  if (!out.length && t) out.push(html`<span class="chip">${t}</span>`);
  return out;
}
function taskBody(s, c) {
  const n = s.tasks.length, nx = c.next;
  return html`<div class="bookhead anim"><span class="bk-ic">${ic('notebook')}</span><div><div class="bk-k">Arbeitsauftrag</div>${s.pages ? html`<div class="bk-p">${s.pages}</div>` : ''}</div></div>
    <div class="grid">${s.tasks.map((t, i) => html`<div class="card task anim" style="--i:${i + 1}"><div class="t-head">${t.label ? html`<span class="ue">${t.label}</span>` : ''}${t.page ? html`<span class="t-p">${t.page}</span>` : ''}<span class="chips">${formChips(t.form)}</span></div>${richLines(t.text, true)}</div>`)}</div>
    ${s.note ? html`<div class="hint anim" style="--i:${n + 1}">${ic('bulb')}<span>${md(s.note)}</span></div>` : ''}
    ${nx ? html`<div class="next anim" style="--i:${n + 2}">${ic('arrow')}<span>${nx.type === 'gap' ? 'Danach vergleicht ihr eure Lösungen auf der nächsten Folie' : 'Danach geht es hier weiter'}: <b>${nx.title}</b></span></div>` : ''}`;
}
export const task = {
  host: (s, c) => html`${timerBar(s, c)}${taskBody(s, c)}`,
  student(d, c) {
    const done = c.local.done ?? d.mine;
    return html`${timerHtml(d.timer)}${taskBody(d, c)}${done ? fb(true, c.board ? 'Erledigt.' : `Erledigt. ${c.p.sync ? 'Warte, bis es vorne weitergeht.' : 'Weiter geht es mit „Weiter“.'}`) : html`<button class="btn primary big" data-action="t:done">${ic('check')}Ich bin fertig</button>`}`;
  },
  studentActions: { done(el, c) { c.local.done = true; c.render(); c.submit({ done: true }); } },
};
