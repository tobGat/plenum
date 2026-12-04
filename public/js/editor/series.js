// Planung als PDF: die Themen einer Themenserie als Tabelle (A4 quer) – mit Inhalten, Umfang und Platz für Datum und Notizen.
// year = true: der ganze Jahresplan (alle Themenserien nacheinander).
import { html, toast } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv, ovOpen } from '../core/overlay.js';

export async function exportSeriesPlan({ id, title, year = false }) {
  if (!window.plenumApp || !window.plenumApp.exportPdf) { toast('Der Export ist nur in der Plenum-App verfügbar.', 'err'); return; }
  toast('PDF wird erstellt …');
  let r;
  try { r = await window.plenumApp.exportPdf(year ? { yearplan: id, name: `${title} – Jahresplanung` } : { series: id, plan: true, name: `${title} – Planung` }); } catch (e) { r = { ok: false, error: e.message }; }
  if (!r || r.canceled) return;
  if (!r.ok) { toast(r.error || 'Der Export hat nicht geklappt.', 'err'); return; }
  if (ovOpen()) { toast(`Gespeichert: ${r.path}`); return; }
  overlay(html`<div class="ov-ic">${ic('check')}</div><h2>Gespeichert</h2><p class="ov-sub">${r.path}</p><div class="ov-actions"><button class="btn" data-x="close">Schließen</button><button class="btn primary" data-x="open">${ic('file')}Öffnen</button></div>`)
    .addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'open') window.plenumApp.openPdf(); closeOv(); });
}
