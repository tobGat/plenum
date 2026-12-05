// Merkblatt für Schüler:innen zeichnen – für den Druck (PDF) und die Vorschau im Editor gleich.
// layoutHandout füllt einen Behälter mit Blättern (.mk-sheet, echte Maße in mm) und passt die Schrift so an,
// dass das Merkblatt auf ein Blatt geht; ist es dafür zu lang, läuft es auf weitere Blätter.
import { html, raw, md } from './dom.js';
import { iconGfx, colorOf } from './parts.js';
import { chartFromSpec } from '../charts.js';
import { libSvg } from '/shared/graphics.js';
import { wsCells } from '/shared/puzzle.js';

export const HANDOUT_SIZES = { a5: { label: 'A5', base: 10.4, min: 8.2, flow: 9.4 }, a4: { label: 'A4', base: 13, min: 10, flow: 11.5 } };
const lines = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);

// Bild neben einem Block: eigenes Bild des Blocks, sonst Bild oder Diagramm der verknüpften Folie
function figureOf(b, lesson, mediaUrl, big = false) {
  const slide = b.slide ? lesson.slides.find((s) => s.id === b.slide) : null;
  const g = b.graphic || (slide && slide.graphic) || null;
  const cap = (b.graphic && b.graphic.caption) || (b.kind === 'image' && b.text) || (!b.graphic && g && g.caption) || '';
  let inner = '', kind = '';
  if (g && g.src.startsWith('lib:')) { inner = raw(libSvg(g.src.slice(4), { bg: true })); kind = 'gfx'; }
  else if (g && g.src.startsWith('icon:')) { inner = raw(iconGfx(g.src.slice(5))); kind = 'gfx'; }
  else if (g) { const src = g.src.startsWith('media:') ? mediaUrl(g.src.slice(6)) : g.src; if (src) { inner = html`<img src="${src}" alt="${cap}">`; kind = 'photo'; } }
  else if (slide && slide.chart) { inner = html`${slide.chart.title ? html`<div class="mk-ct">${slide.chart.title}</div>` : ''}${raw(chartFromSpec(slide.chart, `mk-${b.slide}-${big ? 'b' : 's'}`))}`; kind = 'chart'; }
  if (!inner) return '';
  return html`<figure class="mk-fig ${kind}">${inner}${cap ? html`<figcaption>${cap}</figcaption>` : ''}</figure>`;
}
// Aufgaben des Arbeitsblatts. solved = Lösungsblatt (ausgefüllt)
const BOX = (on) => html`<span class="mk-box${on ? ' on' : ''}">${on ? '✕' : ''}</span>`;
function taskHtml(b, solved, mediaUrl = () => '') {
  const h = html`${b.first && !b._contd ? html`<div class="mk-sep"><span>Übungen</span></div>` : ''}<h2><span class="mk-nr">${b.nr}</span>${b.heading || 'Aufgabe'}${b._contd ? ' (Fortsetzung)' : ''}</h2>`;
  if (b.kind === 'wgap') {
    const gaps = (line) => raw(String(html`${line}`).replace(/\[\[([^\]]+)\]\]/g, (m, a) => { const w = a.split('|')[0].trim(); return solved ? `<span class="mk-gap on">${w}</span>` : `<span class="mk-gap" style="min-width:${Math.max(5, Math.min(22, w.length + 3))}ch"></span>`; }));
    return html`<section class="mk-b mk-task mk-wgap">${h}${b.tip && !b._contd ? html`<p class="mk-tip">${b.tip}</p>` : ''}${!solved && (b.bank || []).length && !b._contd ? html`<p class="mk-bank"><b>Wörter:</b> ${b.bank.map((w) => html`<span>${w}</span>`)}</p>` : ''}${lines(b.text).map((l) => html`<p class="mk-gapline">${gaps(l)}</p>`)}</section>`;
  }
  if (b.kind === 'wsort') {
    const pool = b.cats.flatMap((c) => c.items).sort((x, y) => String(x).localeCompare(String(y), 'de', { sensitivity: 'base' })), rows = Math.max(2, ...b.cats.map((c) => c.items.length));
    return html`<section class="mk-b mk-task mk-wsort">${h}${solved ? '' : html`<p class="mk-bank"><b>Ordne zu:</b> ${pool.map((w) => html`<span>${w}</span>`)}</p>`}
      <table class="mk-tab"><thead><tr>${b.cats.map((c) => html`<th>${c.name}</th>`)}</tr></thead><tbody>${Array.from({ length: rows }, (_, r) => html`<tr>${b.cats.map((c) => html`<td>${solved ? c.items[r] || '' : ''}</td>`)}</tr>`)}</tbody></table></section>`;
  }
  if (b.kind === 'wlabel') { // Bild mit nummerierten Punkten, daneben Zeilen zum Beschriften
    const src = b.image.startsWith('media:') ? mediaUrl(b.image.slice(6)) : b.image.startsWith('lib:') || b.image.startsWith('icon:') ? '' : b.image;
    const drawn = b.image.startsWith('lib:') ? raw(libSvg(b.image.slice(4), { bg: true })) : b.image.startsWith('icon:') ? raw(iconGfx(b.image.slice(5))) : '';
    return html`<section class="mk-b mk-task mk-wlabel">${h}${solved ? '' : html`<p class="mk-bank"><b>Begriffe:</b> ${b.bank.map((w) => html`<span>${w}</span>`)}</p>`}
      <div class="mk-lbl"><div class="mk-lblimg">${src ? html`<img src="${src}" alt="">` : drawn}${b.pins.map((p, i) => html`<span class="mk-pin" style="left:${p.x}%;top:${p.y}%">${i + 1}</span>`)}</div>
        <ol class="mk-lbllines">${b.pins.map((p, i) => html`<li><span class="mk-pin st">${i + 1}</span><span class="mk-lblline${solved ? ' on' : ''}">${solved ? p.text : ''}</span></li>`)}</ol></div></section>`;
  }
  if (b.kind === 'wtf') return html`<section class="mk-b mk-task mk-wtf">${h}<table class="mk-tf"><thead><tr><th></th><th>${b.labels[0]}</th><th>${b.labels[1]}</th></tr></thead><tbody>${(b.items || []).map((x) => html`<tr><td>${md(x.text)}</td><td>${BOX(solved && x.correct)}</td><td>${BOX(solved && !x.correct)}</td></tr>`)}</tbody></table></section>`;
  if (b.kind === 'wmc') return html`<section class="mk-b mk-task mk-wmc">${h}${(b.options || []).filter((o) => o.correct).length > 1 ? html`<p class="mk-tip">Mehrere Antworten sind richtig – kreuze alle an.</p>` : ''}<ul class="mk-opts">${(b.options || []).map((o) => html`<li>${BOX(solved && o.correct)}<span>${md(o.text)}</span></li>`)}</ul></section>`;
  if (b.kind === 'worder') return html`<section class="mk-b mk-task mk-worder">${h}${b._contd ? '' : html`<p class="mk-tip">Nummeriere in der richtigen Reihenfolge.</p>`}${(b.items || []).map((x) => html`<div class="mk-ordrow"><span class="mk-box num${solved ? ' on' : ''}">${solved ? x.pos : ''}</span><span>${md(x.text)}</span></div>`)}</section>`;
  if (b.kind === 'wmatch') {
    // Links die Begriffe mit einem Kästchen, rechts die Erklärungen mit Buchstaben – Begriff und Erklärung einer Zeile stehen auf gleicher Höhe
    const AZ = 'ABCDEFGHIJKL', letterOf = (i) => AZ[b.right.findIndex((r) => r.i === i)] || '';
    return html`<section class="mk-b mk-task mk-wmatch">${h}<p class="mk-tip">${solved ? 'Im Kästchen steht der Buchstabe der passenden Erklärung.' : 'Schreibe in jedes Kästchen den Buchstaben der passenden Erklärung.'}</p>
      <div class="mk-match">${b.left.map((l, i) => html`<div class="mk-mleft"><span class="mk-box let${solved ? ' on' : ''}">${solved ? letterOf(i) : ''}</span><span class="mk-mt">${md(l)}</span></div>
        <div class="mk-mr">${b.right[i] ? html`<span class="mk-let">${AZ[i]}</span><span class="mk-mt">${md(b.right[i].text)}</span>` : ''}</div>`)}</div></section>`;
  }
  if (b.kind === 'wpuzzle') {
    const pz = b.pz;
    if (pz.cw) {
      const cw = pz.cw, clues = (dir) => { const list = cw.entries.filter((e) => e.dir === dir); return list.length ? html`<div><b>${dir === 'a' ? 'Waagrecht' : 'Senkrecht'}</b>${list.map((e) => html`<p><span class="mk-mnr">${e.nr}</span>${e.clue}</p>`)}</div>` : ''; };
      return html`<section class="mk-b mk-task mk-wpuzzle">${h}<table class="mk-pz cw" style="--n:${cw.w}"><tbody>${cw.rows.map((row, y) => html`<tr>${row.map((ch, x) => (ch ? html`<td>${cw.nums[`${x},${y}`] ? html`<i>${cw.nums[`${x},${y}`]}</i>` : ''}${solved ? ch : ''}</td>` : html`<td class="blk"></td>`))}</tr>`)}</tbody></table>
        <div class="mk-clues">${clues('a')}${clues('d')}</div></section>`;
    }
    const ws = pz.ws, hit = new Set();
    if (solved) ws.placed.forEach((p) => wsCells(p).forEach(([x, y]) => hit.add(`${x},${y}`)));
    return html`<section class="mk-b mk-task mk-wpuzzle">${h}<table class="mk-pz ws" style="--n:${ws.size}"><tbody>${ws.rows.map((row, y) => html`<tr>${row.map((ch, x) => html`<td class="${hit.has(`${x},${y}`) ? 'hit' : ''}">${ch}</td>`)}</tr>`)}</tbody></table>
      ${b.hide ? html`<div class="mk-clues one"><div><b>Finde die Wörter zu diesen Hinweisen</b>${ws.placed.map((p) => html`<p>${pz.words[p.i].clue}${solved ? html` – <b>${p.word}</b>` : html` (${p.word.length})`}</p>`)}</div></div>` : html`<p class="mk-bank"><b>Wörter:</b> ${ws.placed.map((p) => html`<span>${p.word}</span>`)}</p>`}</section>`;
  }
  if (b.kind === 'wshort') return html`<section class="mk-b mk-task mk-wshort">${h}${b.tip ? html`<p class="mk-tip">${b.tip}</p>` : ''}<div class="mk-line${solved ? ' on' : ''}">${solved ? b.answer : ''}</div></section>`;
  return html`<section class="mk-b mk-task mk-wopen">${h}<div class="mk-lines"></div></section>`;
}
function blockHtml(b, lesson, mediaUrl, solved) {
  if (b.kind && b.kind[0] === 'w') return taskHtml(b, solved, mediaUrl);
  const h = b.heading ? html`<h2>${b.heading}</h2>` : '';
  if (b.kind === 'image') { const f = figureOf(b, lesson, mediaUrl, true); return f ? html`<section class="mk-b mk-image">${h}${f}</section>` : ''; }
  const fig = figureOf(b, lesson, mediaUrl);
  let body;
  if (b.kind === 'memo') body = html`<div class="mk-mbox"><b class="mk-ml">${b.heading || 'Merke'}</b>${lines(b.text).map((l) => html`<p>${md(l)}</p>`)}</div>`;
  else if (b.kind === 'list') body = html`${h}<ul>${(b.items || []).map((x) => html`<li>${md(x)}</li>`)}</ul>`;
  else if (b.kind === 'terms') body = html`${h}<dl>${(b.items || []).map((x) => html`<div><dt>${x.term}</dt>${x.text ? html`<dd>${md(x.text)}</dd>` : ''}</div>`)}</dl>`;
  else body = html`${h}${lines(b.text).map((l) => html`<p>${md(l)}</p>`)}`;
  return html`<section class="mk-b mk-${b.kind}${fig ? ' has-fig' : ''}"><div class="mk-c">${body}</div>${fig}</section>`;
}
// Ein Blatt. page/pages: Seitenzahl bei mehreren Blättern; foot: Zeile unten (z. B. Themenserie)
function sheetHtml(lesson, h, blocks, { mediaUrl, size, bw, page, pages, foot, solved }) {
  const sec = lesson.sections && lesson.sections[0], col = colorOf(sec && sec.color);
  const kick = [h.worksheet ? (solved ? 'Arbeitsblatt · Lösungen' : 'Arbeitsblatt') : h.mixed ? (solved ? 'Merkblatt mit Übungen · Lösungen' : 'Merkblatt mit Übungen') : 'Merkblatt', lesson.subject, lesson.grade].filter(Boolean).join(' · ');
  return html`<div class="mk-sheet mk-${size}${bw ? ' bw' : ''}" style="${bw ? '--mc:#111827;--mcs:#f3f4f6;--c:#4b5563;--c-s:#f3f4f6;--c-d:#111827;--c-l:#d1d5db' : `--mc:${col.d};--mcs:${col.s};--c:${col.c};--c-s:${col.s};--c-d:${col.d};--c-l:${col.l}`}"><div class="merk">
    <div class="mk-head"><div class="mk-kick">${kick}${pages > 1 ? ` · Blatt ${page} von ${pages}` : ''}</div><h1>${h.title || lesson.title}</h1>${page === 1 && h.intro ? html`<p class="mk-intro">${md(h.intro)}</p>` : ''}${h.worksheet && !solved && page === 1 ? html`<div class="mk-name"><span>Name:</span><i></i><span>Datum:</span><i class="short"></i></div>` : ''}</div>
    <div class="mk-body">${blocks.map((b) => blockHtml(b, lesson, mediaUrl, solved))}</div>
    <div class="mk-foot"><span>${foot || ''}</span><span>${lesson.title !== (h.title || lesson.title) ? lesson.title : ''}</span></div></div></div>`;
}

// host: leerer Behälter. Liefert { pages, font (pt), fitted (auf ein Blatt verkleinert?) }.
export async function layoutHandout(host, lesson, { handout = lesson.handout, size = 'a5', bw = false, mediaUrl = () => '', foot = '', solved = false } = {}) {
  const S = HANDOUT_SIZES[size] || HANDOUT_SIZES.a5, h = handout || { title: lesson.title, intro: '', blocks: [] }, o = { mediaUrl, size, bw, foot, solved };
  const draw = (groups, font) => { host.innerHTML = String(html`${groups.map((g, i) => sheetHtml(lesson, h, g, { ...o, page: i + 1, pages: groups.length }))}`); host.querySelectorAll('.mk-sheet').forEach((el) => el.style.setProperty('--mf', `${font}pt`)); };
  // Läuft der Inhalt eines Blatts über? (gemessen am Textbereich – der Fuß bleibt immer frei)
  const over = () => [...host.querySelectorAll('.mk-body')].findIndex((m) => m.scrollHeight > m.clientHeight + 1);
  const imgs = () => Promise.all([...host.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((res) => { im.onload = im.onerror = res; }))));
  let groups = [[...(h.blocks || [])]], font = S.base; // Kopie: das Merkblatt der Lektion bleibt beim Verteilen unberührt
  draw(groups, font); await imgs();
  // Die Schriften (auch fett und die Überschriften-Schrift) werden erst geladen, wenn Text damit gezeichnet ist. Vor dem Messen
  // darauf warten – sonst wird mit der Ersatzschrift gemessen und das Blatt läuft im fertigen PDF unten über.
  if (document.fonts && document.fonts.ready) { await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))); try { await Promise.all([document.fonts.load('400 12px Inter'), document.fonts.load('600 12px Inter'), document.fonts.load('700 12px Inter'), document.fonts.load('700 12px Lexend'), document.fonts.load('600 12px Lexend')]); await document.fonts.ready; } catch { /* Ersatzschrift */ } draw(groups, font); await imgs(); }
  // 1. Schrift verkleinern, bis alles auf ein Blatt passt
  while (over() >= 0 && font > S.min) { font = Math.max(S.min, Math.round((font - 0.3) * 10) / 10); draw(groups, font); await imgs(); }
  const fitted = font < S.base;
  // 2. Passt es auch dann nicht: in gut lesbarer Größe auf weitere Blätter verteilen. Ganze Blöcke wandern aufs nächste Blatt;
  //    ist ein einzelner Block länger als ein Blatt, wird er geteilt (Stichpunkte, Begriffe bzw. Absätze laufen als „Fortsetzung“ weiter).
  if (over() >= 0) {
    font = S.flow; draw(groups, font); await imgs();
    const byItems = (b) => ['list', 'terms', 'wtf', 'worder'].includes(b.kind);
    const parts = (b) => (byItems(b) ? b.items || [] : ['text', 'memo', 'wgap'].includes(b.kind) ? lines(b.text) : []);
    const withParts = (b, list) => (byItems(b) ? { ...b, items: list } : { ...b, text: list.join('\n') });
    // Vom letzten Block des überlaufenden Blatts wandert jeweils der letzte Teil (Stichpunkt, Begriff, Absatz) aufs nächste Blatt –
    // so wird jedes Blatt gefüllt. Ist ein Block nicht (weiter) teilbar, wandert er ganz.
    const head = (k) => (groups[k + 1] ? groups[k + 1][0] : null);
    const push = (k, b) => { if (groups[k + 1]) groups[k + 1].unshift(b); else groups.push([b]); };
    // Obergrenze der Schritte: Jeder Block kann über jedes Blatt wandern – bei vielen Aufgaben sind das viele Schritte
    const maxSteps = Math.max(600, (h.blocks || []).reduce((n, b) => n + 1 + parts(b).length, 0) ** 2);
    for (let guard = 0, k = over(); k >= 0 && guard < maxSteps; guard++, k = over()) {
      const g = groups[k], b = g[g.length - 1], list = parts(b), src = b._src || b._cont || b, next = head(k);
      if (list.length > 1) { // letzten Teil abgeben
        g[g.length - 1] = { ...withParts(b, list.slice(0, -1)), _src: src };
        if (next && next._cont === src) groups[k + 1][0] = withParts(next, [list[list.length - 1], ...parts(next)]);
        else push(k, b.kind[0] === 'w' ? { ...withParts({ ...src, _contd: true }, [list[list.length - 1]]), _cont: src } : { ...withParts({ kind: b.kind, heading: src.heading ? `${src.heading} (Fortsetzung)` : b.kind === 'memo' ? '' : 'Fortsetzung' }, [list[list.length - 1]]), _cont: src });
      } else if (g.length > 1 || (next && next._cont === src)) { // ganzer Block (bzw. sein letzter Rest) wandert
        g.pop();
        if (next && next._cont === src && list.length) groups[k + 1][0] = { ...withParts({ ...src, slide: b.slide, graphic: b.graphic }, [...list, ...parts(next)]), _src: src }; // Rest und Fortsetzung wieder vereinen
        else push(k, b);
        if (!g.length) groups.splice(k, 1);
      } else break; // ein einzelner, nicht teilbarer Block ist länger als ein Blatt
      draw(groups, font); await imgs();
    }
  }
  return { pages: groups.length, font, fitted, over: over() >= 0 };
}
