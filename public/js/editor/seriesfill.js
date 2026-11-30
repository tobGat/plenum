// Aus der Übersicht: zu einem Platzhalter einer Themenserie eine Lektion erstellen – selbst oder mit KI.
// (Die Matrix hat dafür ihre eigene Fassung mit „Rückgängig“; hier wird die Serie direkt gespeichert.)
import { html, toast } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';

export async function chooseFill({ api, seriesId, cardId, onDone }) {
  let S;
  try { S = await api(`/series/${seriesId}`); } catch (e) { return toast(e.message, 'err'); }
  const c = S.cards.find((x) => x.id === cardId);
  if (!c) return toast('Die Karte gibt es nicht mehr.', 'err');
  // Lektion in die Karte setzen: Position, Pfeile, Notiz und Inhalte bleiben
  const put = async (L) => {
    c.lesson = L.id; c.title = L.title; delete c.color; delete c.icon;
    await api(`/series/${S.id}`, { method: 'PUT', body: S });
    onDone(L.id);
  };
  const box = overlay(html`<div class="ov-ic">${ic('plus')}</div><h2>Thema erstellen</h2><p class="ov-sub">Wie soll die Präsentation zu „${c.title}“ entstehen? Sie nimmt den Platz dieses Platzhalters in der Themenserie „${S.title}“ ein.</p>
    <div class="menu nextmenu"><button class="btn primary" data-x="manual">${ic('edit')}<span>Selbst erstellen<small>Legt eine leere Präsentation mit diesem Titel an und öffnet sie im Editor</small></span></button>
      <button class="btn" data-x="ai">${ic('sparkles')}<span>Mit KI erstellen<small>Plenum schreibt den Auftrag für einen KI-Chat – abgestimmt auf die anderen Themen der Serie</small></span></button></div>
    <div class="ov-actions"><button class="btn" data-x="cancel">Abbrechen</button></div>`);
  box.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-x]'); if (!x) return;
    closeOv();
    try {
      if (x.dataset.x === 'manual') {
        const L = await api('/lessons', { method: 'POST', body: { lesson: { title: c.title, subject: S.subject, grade: S.grade, description: c.scope || c.note || '', sections: [{ name: 'Einstieg' }], slides: [{ type: 'title', title: c.title }] } } });
        await put(L);
      } else if (x.dataset.x === 'ai') {
        let ctx = null;
        try { ctx = await api(`/series/${S.id}/context?card=${c.id}`); } catch { /* dann ohne Serien-Kontext */ }
        const { showAiCreate } = await import('./ai.js');
        showAiCreate({ api, series: ctx, preset: { topic: c.note ? `${c.title} – ${c.note}` : c.title, subject: S.subject, grade: S.grade }, onImported: async (L) => { try { await put(L); } catch (err) { toast(err.message, 'err'); } } });
      }
    } catch (err) { toast(err.message, 'err'); }
  });
}
