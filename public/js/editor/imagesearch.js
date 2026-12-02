// Bildsuche in freien Bildbibliotheken (Wikimedia Commons, Openverse) als eigenes Fenster über dem Bild-Dialog.
// Gesucht wird über den Dienst am eigenen Computer (/api/host/images); die Seite selbst lädt nichts von außen.
// onPick bekommt { file (Bilddatei), credit (Bildunterschrift mit Urheber und Lizenz), page (Seite des Bildes) }.
import { html, toast } from '../core/dom.js';
import { ic } from '../core/icons.js';

const SEEN = 'plenum.imagesearch.ok', SRC = 'plenum.imagesearch.src';
const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* egal */ } };
const fileUrl = (u) => `/api/host/images/file?u=${encodeURIComponent(u)}`;

export function openImageSearch({ api, onPick }) {
  const layer = document.createElement('div');
  layer.className = 'imgs-layer';
  const st = { src: get(SRC) === 'openverse' ? 'openverse' : 'commons', q: '', page: 0, items: [], more: false, busy: false, error: '', ok: get(SEEN) === '1', loading: '' };
  const close = () => { document.removeEventListener('keydown', onKey, true); layer.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  const results = () => (st.error ? html`<div class="warn">${ic('alert')}<span>${st.error}</span></div>`
    : st.items.length ? html`<div class="imgs-grid">${st.items.map((x) => html`<button type="button" class="imgs-item${st.loading === x.id ? ' busy' : ''}" data-id="${x.id}" title="${x.title}"><img src="${fileUrl(x.thumb)}" alt="${x.title}" loading="lazy"><span class="imgs-cap"><b>${x.author || 'Urheber unbekannt'}</b><small>${x.license || 'Lizenz siehe Quelle'}</small></span></button>`)}</div>
        ${st.more ? html`<button type="button" class="btn imgs-more" data-more="1" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Lädt …' : 'Mehr laden'}</button>` : ''}`
      : st.busy ? html`<p class="muted imgs-empty"><span class="dotspin"></span> Suche läuft …</p>`
        : st.page ? html`<p class="muted imgs-empty">Keine Bilder gefunden. Versuch es mit einem anderen oder einem englischen Begriff.</p>`
          : html`<p class="muted imgs-empty">Gib einen Suchbegriff ein, zum Beispiel „Wasserkreislauf“ oder „Cembalo“.</p>`);
  function render(keepFocus) {
    layer.innerHTML = String(html`<div class="imgs-box" role="dialog" aria-label="Bild im Internet suchen"><div class="imgs-head"><h2>${ic('search')}Bild im Internet suchen</h2><button type="button" class="btn icon" data-close="1" aria-label="Schließen">${ic('x')}</button></div>
      ${st.ok ? html`<form class="imgs-form"><input class="field" name="q" value="${st.q}" maxlength="100" placeholder="Suchbegriff" aria-label="Suchbegriff" autocomplete="off"><button class="btn primary">${ic('search')}Suchen</button></form>
        <div class="segctl imgs-src"><button type="button" class="${st.src === 'commons' ? 'on' : ''}" data-src="commons">Wikimedia Commons</button><button type="button" class="${st.src === 'openverse' ? 'on' : ''}" data-src="openverse">Openverse</button></div>
        <div class="imgs-res">${results()}</div>
        <p class="muted small imgs-note">${ic('info')}<span>Freie Lizenzen verlangen meist, Urheber und Lizenz zu nennen. Plenum trägt beides als Bildunterschrift ein – bitte prüfe sie, bevor du das Bild zeigst oder weitergibst.</span></p>`
      : html`<div class="imgs-ask"><p><b>Diese Suche nutzt das Internet.</b> Dein Suchbegriff geht an <b>Wikimedia Commons</b> (Wikimedia-Stiftung) bzw. <b>Openverse</b> (WordPress-Stiftung); das gewählte Bild wird von dort geladen. Sonst wird nichts übertragen – keine Lektion, keine Namen.</p>
          <p>Das Bild wird verkleinert in die Lektion eingebettet. Die Geräte der Klasse bekommen es von diesem Computer, nicht aus dem Internet.</p><p class="muted small">Abschalten kannst du die Bildsuche in den Einstellungen.</p>
          <div class="ov-actions"><button type="button" class="btn" data-close="1">Abbrechen</button><button type="button" class="btn primary" data-ok="1">${ic('check')}Einverstanden</button></div></div>`}</div>`);
    if (keepFocus !== false) { const f = layer.querySelector('input[name="q"]'); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } }
  }
  async function search(more) {
    if (st.busy || st.q.trim().length < 2) return;
    st.busy = true; st.error = '';
    if (!more) { st.items = []; st.page = 0; st.more = false; }
    render(!more);
    try {
      const r = await api(`/images/search?src=${st.src}&q=${encodeURIComponent(st.q.trim())}&page=${st.page + 1}`);
      const have = new Set(st.items.map((x) => x.id));
      st.items.push(...r.items.filter((x) => !have.has(x.id))); st.more = r.more && r.items.length > 0; st.page++;
    } catch (e) { st.error = e.message || 'Die Suche ist nicht möglich.'; }
    st.busy = false; render(false);
  }
  async function pick(id) {
    const x = st.items.find((i) => i.id === id);
    if (!x || st.loading) return;
    st.loading = id; render(false);
    try {
      const r = await fetch(fileUrl(x.full));
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Das Bild konnte nicht geladen werden.');
      const blob = await r.blob();
      const file = new File([blob], `${x.title || 'Bild'}`.slice(0, 100), { type: blob.type });
      close();
      onPick({ file, credit: x.credit, page: x.page });
    } catch (e) { st.loading = ''; render(false); toast(e.message, 'err'); }
  }
  // Klick neben das Fenster schließt es – aber nur, wenn die Maus dort auch gedrückt wurde. Wer im Suchfeld Text markiert und
  // die Maus außerhalb loslässt, soll das Fenster nicht verlieren.
  let downOutside = false;
  layer.addEventListener('pointerdown', (e) => { downOutside = e.target === layer; });
  layer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return close();
    if (e.target === layer) { if (downOutside) close(); return; }
    if (e.target.closest('[data-ok]')) { st.ok = true; set(SEEN, '1'); render(); if (st.q.trim().length >= 2) search(false); return; }
    const s = e.target.closest('[data-src]'); if (s) { st.src = s.dataset.src; set(SRC, st.src); const f = layer.querySelector('input[name="q"]'); if (f) st.q = f.value; if (st.q.trim().length >= 2) search(false); else render(); return; }
    if (e.target.closest('[data-more]')) return search(true);
    const it = e.target.closest('.imgs-item'); if (it) pick(it.dataset.id);
  });
  layer.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); st.q = layer.querySelector('input[name="q"]').value; search(false); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(layer);
  render();
  return { close };
}
