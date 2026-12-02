// Darstellung: Multiple Choice, Richtig/Falsch, Zuordnen, Reihenfolge, Paare verbinden, Kurzantwort (mit Auswertung) und Arbeitsauftrag
import { html, md, richLines, fmt, pct } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { withChart, fb, ring, seg, eRow, OKC, NOCS, srcLine } from '../core/parts.js';
import { shuffled } from '/shared/types/common.js';
import { mixed, shortOk } from '/shared/types/exercises.js';

const L6 = 'ABCDEF';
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
    const q = html`<div class="qbox anim">${md(s.question)}</div>`;
    if (c.prefs.eval) {
      const a = c.agg || { counts: {}, n: 0 }, K = (i) => `${s.id}|${i}`;
      const rows = s.options.map((o, i) => { const v = a.counts[i] || 0; return eRow(html`<b>${L6[i]}</b> ${o.text}`, o.correct ? '✓ richtig' : '', seg(K(i), v, a.n, o.correct ? OKC : NOCS[0], ''), `${v} von ${a.n}`); });
      return withChart(s.chart, c.key, html`${q}${evalBox(s, c, rows, lg('richtige Antwort', 'falsche Antworten'))}${s.explanation ? fb(true, s.explanation) : ''}`, s.source);
    }
    // c.solution (PDF „Mit Lösungen“): richtige Antwort markiert, Erklärung darunter
    const sol = !!c.solution;
    return withChart(s.chart, c.key, html`${q}<div class="opts">${s.options.map((o, i) => html`<div class="opt static anim${sol && o.correct ? ' ok' : ''}" style="--i:${i + 1}"><span class="bd">${L6[i]}</span><span class="ot">${o.text}</span>${sol && o.correct ? ic('check', 'mk') : ''}</div>`)}</div>${sol && s.explanation ? fb(true, s.explanation) : ''}`, s.source);
  },
  student(d, c) {
    const st = c.local.mc ?? d.mine, done = st != null;
    return withChart(d.chart, c.key, html`<div class="qbox anim">${md(d.question)}</div><div class="opts">${d.options.map((o, i) => {
      const cl = done ? (i === d.correct ? 'ok' : i === st ? 'no' : '') : '';
      return html`<button class="opt anim ${cl}" style="--i:${i + 1}" ${done ? 'disabled' : ''} data-action="t:pick" data-i="${i}"><span class="bd">${L6[i]}</span><span class="ot">${o}</span>${cl === 'ok' ? ic('check', 'mk') : cl === 'no' ? ic('x', 'mk') : ''}</button>`;
    })}</div>${done ? fb(st === d.correct, `${st === d.correct ? 'Richtig! ' : 'Leider nicht. '}${d.explanation || ''}`) : ''}`, d.source);
  },
  studentActions: { pick(el, c) { if ((c.local.mc ?? c.p.data.mine) != null) return; c.local.mc = +el.dataset.i; c.render(); c.submit({ choice: +el.dataset.i }); } },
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
    const sol = !!c.solution, ch = (it, v) => html`<span class="choice${sol && it.correct === v ? ' good' : ''}">${L[v ? 0 : 1]}</span>`;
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
    if (c.solution) return html`${q}<div class="sortsol">${s.categories.map((cat, ci) => html`<div class="card sortgrp anim" style="--i:${ci + 1}"><span class="chip big">${cat.name}</span><div class="sortpool">${cat.items.map((text) => html`<span class="sortcard">${text}</span>`)}</div></div>`)}</div>${srcLine(s.source)}`;
    // Begriffe gemischt zeigen – in der Reihenfolge der Kategorien wäre die Lösung schon abzulesen
    return html`${q}<div class="sortcats anim">${s.categories.map((cat) => html`<span class="chip big">${cat.name}</span>`)}</div><div class="sortpool">${shuffled(flat, `beamer${s.id}`).map((it, i) => html`<span class="sortcard anim" style="--i:${i}">${it.text}</span>`)}</div>${srcLine(s.source)}`;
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
    return html`${q}<div class="items${list.length >= 6 ? ' two' : ''}">${list.map((it, j) => html`<div class="item anim${sol ? ' ok' : ''}" style="--i:${j + 1}"><span class="inr${sol ? '' : ' blank'}">${sol ? it.i + 1 : ''}</span><div class="tx">${it.text}</div></div>`)}</div>${sol && s.explanation ? fb(true, s.explanation) : ''}${srcLine(s.source)}`;
  },
  student(d, c) {
    const n = d.items.length, st = c.local.order || (c.local.order = d.mine ? { seq: d.mine.slice(), done: true } : { seq: [], done: false });
    if (st.done) {
      const byI = new Map(d.items.map((it) => [it.i, it.text])), ok = st.seq.filter((x, i) => x === i).length;
      return html`<div class="qbox anim">${md(d.question)}</div><div class="items">${st.seq.map((x, i) => html`<div class="item anim ${x === i ? 'ok' : 'no'}" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx">${byI.get(x)}</div><span class="imk">${ic(x === i ? 'check' : 'x')}</span>${x === i ? '' : html`<div class="ex">${ic('arrow')}<span>Richtig an dieser Stelle: <b>${byI.get(i)}</b></span></div>`}</div>`)}</div>
        ${scoreBox(ok, n)}${d.explanation ? fb(ok === n, `${ok === n ? 'Richtig! ' : 'Noch nicht ganz. '}${d.explanation}`) : ''}${srcLine(d.source)}`;
    }
    return html`<div class="qbox anim">${md(d.question)}</div><p class="taphint anim">${ic('info')}Tippe die Einträge der Reihe nach an – zuerst, was am Anfang steht.</p>
      <div class="items">${d.items.map((it, j) => { const pos = st.seq.indexOf(it.i);
        return html`<button type="button" class="item tap anim${pos >= 0 ? ' on' : ''}" style="--i:${j + 1}" data-action="t:tap" data-i="${it.i}"><span class="inr${pos >= 0 ? '' : ' blank'}">${pos >= 0 ? pos + 1 : ''}</span><span class="tx">${it.text}</span></button>`; })}</div>
      <div class="taprow">${st.seq.length ? html`<button type="button" class="btn" data-action="t:clear">${ic('refresh')}Zurücksetzen</button>` : ''}${st.seq.length === n ? html`<button type="button" class="btn primary big" data-action="t:check">${ic('check')}Prüfen</button>` : html`<small class="muted">${st.seq.length} von ${n} gewählt</small>`}</div>${srcLine(d.source)}`;
  },
  studentActions: {
    tap(el, c) { const st = c.local.order, i = +el.dataset.i, at = st.seq.indexOf(i); if (st.done) return; if (at >= 0) st.seq.splice(at, 1); else st.seq.push(i); c.render(); },
    clear(el, c) { const st = c.local.order; if (st.done) return; st.seq = []; c.render(); },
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
    if (c.solution) return html`${q}<div class="items">${s.pairs.map((x, i) => html`<div class="item ok anim" style="--i:${i + 1}"><span class="inr">${i + 1}</span><div class="tx"><b>${x.left}</b> – ${x.right}</div></div>`)}</div>${srcLine(s.source)}`;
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

// ---------- Kurzantwort ----------
export const short = {
  host(s, c) {
    const q = html`<div class="qbox anim">${md(s.question)}</div>`, hint = s.hint ? html`<div class="tip anim">${ic('bulb')}<span>${md(s.hint)}</span></div>` : '';
    if (c.prefs.eval) {
      const a = c.agg || { n: 0, ok: 0, wrong: [] };
      const rows = [eRow(s.answers[0], '✓ richtig', seg(`${s.id}|ok`, a.ok || 0, a.n, OKC, ''), `${a.ok || 0} von ${a.n || 0}`), ...(a.wrong || []).map((w, i) => eRow(w.text, '', seg(`${s.id}|w${i}`, w.n, a.n, NOCS[0], ''), `${w.n} von ${a.n}`))];
      return withChart(s.chart, c.key, html`${q}${evalBox(s, c, rows, lg('richtige Antwort', 'häufige falsche Antworten'))}${s.explanation ? fb(true, s.explanation) : ''}`, s.source);
    }
    return withChart(s.chart, c.key, html`${q}${hint}${c.solution ? fb(true, html`Lösung: <b>${s.answers[0]}</b>${s.explanation ? html` – ${s.explanation}` : ''}`) : html`<div class="shortline anim" style="--i:1">${ic('pen')}<span>Antwort eintippen</span></div>`}`, s.source);
  },
  student(d, c) {
    const st = c.local.short ?? d.mine, done = st != null, ok = done && shortOk(d, st);
    const q = html`<div class="qbox anim">${md(d.question)}</div>${d.hint ? html`<div class="tip anim">${ic('bulb')}<span>${md(d.hint)}</span></div>` : ''}`;
    if (!done) return withChart(d.chart, c.key, html`${q}<form class="card wordform anim" data-action="t:send"><input class="field big" name="t" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Deine Antwort …" aria-label="Deine Antwort">
      <div class="formrow"><small class="muted">Du hast einen Versuch.</small><button class="btn primary">${ic('check')}Prüfen</button></div></form>`, d.source);
    return withChart(d.chart, c.key, html`${q}<div class="item anim ${ok ? 'ok' : 'no'}"><span class="inr">${ic(ok ? 'check' : 'x')}</span><div class="tx">Deine Antwort: <b>${st}</b></div></div>
      ${fb(ok, html`${ok ? 'Richtig! ' : html`Leider nicht. Richtig ist: <b>${d.answers[0]}</b>. `}${d.explanation || ''}`)}`, d.source);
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
  host: taskBody,
  student(d, c) {
    const done = c.local.done ?? d.mine;
    return html`${taskBody(d, c)}${done ? fb(true, c.board ? 'Erledigt.' : `Erledigt. ${c.p.sync ? 'Warte, bis es vorne weitergeht.' : 'Weiter geht es mit „Weiter“.'}`) : html`<button class="btn primary big" data-action="t:done">${ic('check')}Ich bin fertig</button>`}`;
  },
  studentActions: { done(el, c) { c.local.done = true; c.render(); c.submit({ done: true }); } },
};
