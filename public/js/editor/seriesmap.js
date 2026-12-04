// Kleine Vorschau einer Themenserie für das Deckblatt des Stapels (wenn es kein eigenes Bild und keine Grafik gibt):
// die Abfolge als farbige Felder, zeilenweise umbrochen; zwei Themen zur Wahl stehen übereinander an einer Stelle.
import { html } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { colorOf } from '../core/parts.js';
import { rowsOf } from '/shared/series.js';

export function miniMap(meta, lessons) {
  const rows = rowsOf(meta.cards || []);
  if (!rows.length) return html`<div class="smini empty">${ic('puzzle')}<span>Noch keine Karten</span></div>`;
  const PER = rows.length <= 8 ? 4 : rows.length <= 18 ? 6 : 8, W = 34, H = 22, GX = 12, GY = 12;
  const lines = Math.ceil(rows.length / PER), w = Math.min(PER, rows.length) * (W + GX) - GX + 8, h = lines * (H + GY) - GY + 8;
  const col = (c) => { const L = c.lesson ? lessons[c.lesson] : null; return colorOf(c.lesson ? (L && L.card && L.card.color) || (L ? 'indigo' : 'slate') : c.color || 'slate'); };
  const tile = (c, x, y, hh) => { const k = col(c); return html`<rect x="${x}" y="${y}" width="${W}" height="${hh}" rx="4" fill="${k.s}" stroke="${k.c}" stroke-width="1.5"/><rect x="${x}" y="${y}" width="${W}" height="4" rx="2" fill="${k.c}"/>`; };
  return html`<div class="smini"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    ${rows.map((r, i) => { const x = 4 + (i % PER) * (W + GX), y = 4 + Math.floor(i / PER) * (H + GY);
      return html`${i % PER ? html`<line x1="${x - GX + 2}" y1="${y + H / 2}" x2="${x - 2}" y2="${y + H / 2}" class="sm-l"/>` : ''}${r.length > 1 ? html`${tile(r[0], x, y, H / 2 - 1)}${tile(r[1], x, y + H / 2 + 1, H / 2 - 1)}` : tile(r[0], x, y, H)}`; })}</svg></div>`;
}
