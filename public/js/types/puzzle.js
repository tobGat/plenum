// Darstellung des Rätsels: Kreuzworträtsel (Hinweis antippen, Wort eintippen) und Wortsuche (ersten und letzten Buchstaben antippen)
import { html, md } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { fb, seg, eRow, OKC, srcLine } from '../core/parts.js';
import { puzzleOf, puzzleWord, wsCells } from '/shared/puzzle.js';

const DIR = { a: 'waagrecht', d: 'senkrecht' };
export const puzzleTask = (s) => s.question || (s.variant === 'wordsearch' ? 'Finde die Wörter im Buchstabenfeld.' : 'Löse das Kreuzworträtsel.');
const cwCells = (e) => Array.from({ length: e.word.length }, (_, k) => [e.x + (e.dir === 'a' ? k : 0), e.y + (e.dir === 'd' ? k : 0)]);

// Kreuzworträtsel-Gitter. got(i): Wort i ist gelöst · sel: gewählter Eintrag · tap: Felder sind antippbar
function cwGrid(cw, { got = () => false, sel = null, tap = false } = {}) {
  const open = new Set(), on = new Set();
  cw.entries.forEach((e) => { if (got(e.i)) cwCells(e).forEach(([x, y]) => open.add(`${x},${y}`)); });
  if (sel) cwCells(sel).forEach(([x, y]) => on.add(`${x},${y}`));
  return html`<div class="pz cw" style="--n:${cw.w};--m:${cw.h}">${cw.rows.map((row, y) => row.map((ch, x) => {
    const k = `${x},${y}`;
    if (!ch) return html`<span class="pzc blk"></span>`;
    const inner = html`${cw.nums[k] ? html`<i>${cw.nums[k]}</i>` : ''}${open.has(k) ? ch : ''}`, cls = `pzc${open.has(k) ? ' open' : ''}${on.has(k) ? ' on' : ''}`;
    return tap ? html`<button type="button" class="${cls}" data-action="t:cell" data-x="${x}" data-y="${y}" aria-label="Feld">${inner}</button>` : html`<span class="${cls}">${inner}</span>`;
  }))}</div>`;
}
// Hinweise, nach Richtung getrennt
function cwClues(cw, { got = () => false, sel = null, tap = false } = {}) {
  const row = (e) => { const done = got(e.i), inner = html`<b>${e.nr}</b><span>${e.clue}${done ? html` <em>${e.word}</em>` : html` <small>(${e.word.length})</small>`}</span>${done ? ic('check', 'mk') : ''}`;
    return tap && !done ? html`<button type="button" class="pzclue${sel === e ? ' on' : ''}" data-action="t:clue" data-e="${cw.entries.indexOf(e)}">${inner}</button>` : html`<div class="pzclue${done ? ' done' : ''}">${inner}</div>`; };
  return html`<div class="pzclues">${['a', 'd'].map((dir) => { const list = cw.entries.filter((e) => e.dir === dir); return list.length ? html`<div><h4>${dir === 'a' ? 'Waagrecht' : 'Senkrecht'}</h4>${list.map(row)}</div>` : ''; })}</div>`;
}
// Buchstabenfeld der Wortsuche. got(i): Wort i gefunden · from: erster angetippter Buchstabe
function wsGrid(ws, { got = () => false, from = null, tap = false } = {}) {
  const hit = new Set();
  ws.placed.forEach((p) => { if (got(p.i)) wsCells(p).forEach(([x, y]) => hit.add(`${x},${y}`)); });
  return html`<div class="pz ws" style="--n:${ws.size};--m:${ws.size}">${ws.rows.map((row, y) => row.map((ch, x) => {
    const cls = `pzc${hit.has(`${x},${y}`) ? ' hit' : ''}${from && from[0] === x && from[1] === y ? ' on' : ''}`;
    return tap ? html`<button type="button" class="${cls}" data-action="t:letter" data-x="${x}" data-y="${y}">${ch}</button>` : html`<span class="${cls}">${ch}</span>`;
  }))}</div>`;
}
function wsWords(pz, hide, got = () => false) {
  return html`<div class="pzwords"><h4>${hide ? 'Finde die Wörter zu diesen Hinweisen' : 'Diese Wörter sind versteckt'}</h4>${pz.ws.placed.map((p) => { const done = got(p.i), w = pz.words[p.i];
    return html`<div class="pzword${done ? ' done' : ''}">${done ? ic('check', 'mk') : html`<i></i>`}<span>${hide ? html`${w.clue}${done ? html` <em>${p.word}</em>` : html` <small>(${p.word.length})</small>`}` : p.word}</span></div>`; })}</div>`;
}

export const puzzle = {
  host(s, c) {
    const pz = puzzleOf(s), q = html`<div class="qbox anim">${md(puzzleTask(s))}</div>`;
    const list = pz.cw ? pz.cw.entries : pz.ws.placed;
    if (!list.length) return html`${q}<div class="hint anim">${ic('info')}<span>Das Rätsel hat noch keine passenden Wörter.</span></div>`;
    if (c.prefs.eval) {
      const a = c.agg || { items: [], students: 0 }, n = a.students || 0;
      const rows = list.slice().sort((x, y) => x.i - y.i).map((e) => { const x = a.items[e.i] || { right: 0 }; return eRow(e.word, pz.words[e.i].clue, seg(`${s.id}|${e.i}`, x.right, n, OKC, ''), `${x.right} von ${n}`); });
      return html`${q}<div class="chartbox evalbox anim"><div class="ev-h">${ic('bars')}<h4>Auswertung: Diese Wörter wurden gefunden</h4></div>
        <div class="esum">${n ? `${n} ${n === 1 ? 'Person hat' : 'Personen haben'} mindestens ein Wort gefunden · ${a.done || 0} ${a.done === 1 ? 'ist' : 'sind'} fertig` : 'Noch keine Wörter gefunden. Die Balken füllen sich live, sobald die Klasse arbeitet.'}</div>
        <div class="erows${rows.length >= 7 ? ' cols' : ''}">${rows}</div></div>${srcLine(s.source)}`;
    }
    const got = () => !!c.solution; // PDF „Mit Lösungen“: alles aufgedeckt
    return html`${q}<div class="pzwrap host anim">${pz.cw ? html`${cwGrid(pz.cw, { got })}${cwClues(pz.cw, { got })}` : html`${wsGrid(pz.ws, { got })}${wsWords(pz, s.hide, got)}`}</div>${srcLine(s.source)}`;
  },
  student(d, c) {
    const pz = d.pz, n = pz.words.length;
    const st = c.local.pz || (c.local.pz = { got: d.mine ? d.mine.slice() : Array(n).fill(null), sel: null, from: null, bad: false });
    const got = (i) => st.got[i] === pz.words[i].word, list = pz.cw ? pz.cw.entries : pz.ws.placed, done = list.filter((e) => got(e.i)).length, all = list.length > 0 && done === list.length;
    const q = html`<div class="qbox anim">${md(puzzleTask(d))}</div>`;
    const foot = all ? fb(true, 'Geschafft – du hast alle Wörter gefunden!') : html`<div class="taprow"><small class="muted">${done} von ${list.length} Wörtern gefunden</small></div>`;
    if (pz.ws) {
      return html`${q}<p class="taphint anim">${ic(st.bad ? 'x' : 'info')}${st.bad ? html`<span class="no">Dort steht kein gesuchtes Wort – versuch es noch einmal.</span>` : st.from ? 'Tippe jetzt den letzten Buchstaben des Wortes an.' : 'Tippe den ersten und dann den letzten Buchstaben eines Wortes an.'}</p>
        <div class="pzwrap anim">${wsGrid(pz.ws, { got, from: st.from, tap: !all })}${wsWords(pz, d.hide, got)}</div>${foot}${srcLine(d.source)}`;
    }
    const sel = st.sel != null && pz.cw.entries[st.sel] && !got(pz.cw.entries[st.sel].i) ? pz.cw.entries[st.sel] : null;
    // schon bekannte Buchstaben (aus gekreuzten Wörtern) als Muster zeigen: _ A _ _ E
    const pattern = (e) => { const open = new Map(); pz.cw.entries.forEach((o) => { if (got(o.i)) cwCells(o).forEach(([x, y], k) => open.set(`${x},${y}`, o.word[k])); }); return cwCells(e).map(([x, y]) => open.get(`${x},${y}`) || '_').join(' '); };
    return html`${q}<div class="pzwrap anim">${cwGrid(pz.cw, { got, sel, tap: !all })}<div class="pzside">
      ${sel ? html`<form class="card pzform" data-action="t:word"><label for="pzIn"><b>${sel.nr} ${DIR[sel.dir]}:</b> ${sel.clue}</label><div class="pzpat">${pattern(sel)}</div>
        <div class="pzrow"><input class="field big" id="pzIn" name="t" maxlength="${sel.word.length + 4}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${sel.word.length} Buchstaben" aria-label="Lösungswort"><button class="btn primary">${ic('check')}OK</button></div>
        ${st.bad ? html`<small class="no">Das passt nicht – versuch es noch einmal.</small>` : ''}</form>` : all ? '' : html`<p class="taphint">${ic('info')}Tippe einen Hinweis oder ein Feld an und schreibe das Wort.</p>`}
      ${cwClues(pz.cw, { got, sel, tap: !all })}</div></div>${foot}${srcLine(d.source)}`;
  },
  studentActions: {
    clue(el, c) { const st = c.local.pz; st.sel = +el.dataset.e; st.bad = false; c.render(); const f = document.getElementById('pzIn'); if (f) f.focus(); },
    // Feld antippen: den Eintrag wählen, der dort liegt (zuerst waagrecht; nochmal antippen wechselt die Richtung)
    cell(el, c) {
      const st = c.local.pz, pz = c.p.data.pz, x = +el.dataset.x, y = +el.dataset.y;
      const here = pz.cw.entries.map((e, k) => [e, k]).filter(([e]) => st.got[e.i] !== e.word && cwCells(e).some(([cx, cy]) => cx === x && cy === y));
      if (!here.length) return;
      const next = here.find(([, k]) => k !== st.sel) || here[0];
      st.sel = next[1]; st.bad = false; c.render();
      const f = document.getElementById('pzIn'); if (f) f.focus();
    },
    word(el, c) {
      const st = c.local.pz, pz = c.p.data.pz, e = pz.cw.entries[st.sel], t = puzzleWord(el.querySelector('input').value);
      if (!e || !t) return;
      if (c.log) c.log(`${e.nr} ${DIR[e.dir]}: ${e.clue}`, t, t === e.word);
      if (t !== e.word) { st.bad = true; c.render(); const f = document.getElementById('pzIn'); if (f) { f.value = ''; f.focus(); } return; }
      st.got[e.i] = e.word; st.bad = false;
      const rest = pz.cw.entries.map((x, k) => [x, k]).filter(([x]) => st.got[x.i] !== x.word);
      st.sel = rest.length ? (rest.find(([, k]) => k > st.sel) || rest[0])[1] : null;
      c.render(); c.submit({ answers: st.got });
      const f = document.getElementById('pzIn'); if (f) f.focus();
    },
    letter(el, c) {
      const st = c.local.pz, pz = c.p.data.pz, x = +el.dataset.x, y = +el.dataset.y;
      if (!st.from) { st.from = [x, y]; st.bad = false; c.render(); return; }
      const [fx, fy] = st.from;
      st.from = null;
      if (fx === x && fy === y) { c.render(); return; } // denselben Buchstaben nochmal: Auswahl aufheben
      const p = pz.ws.placed.find((w) => { const cells = wsCells(w), a = cells[0], b = cells[cells.length - 1]; return st.got[w.i] !== w.word && ((a[0] === fx && a[1] === fy && b[0] === x && b[1] === y) || (b[0] === fx && b[1] === fy && a[0] === x && a[1] === y)); });
      if (!p) { st.bad = true; c.render(); return; }
      st.got[p.i] = p.word; st.bad = false;
      if (c.log) c.log('Wortsuche', p.word, true);
      c.render(); c.submit({ answers: st.got });
    },
  },
};
