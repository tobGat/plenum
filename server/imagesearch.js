// Bildsuche in freien Bildbibliotheken (Wikimedia Commons, Openverse) – nur für die Lehrkraft am eigenen Computer.
// Der Dienst fragt die Bibliotheken ab und reicht Vorschau und Bild durch; die Seiten selbst laden weiterhin nichts von außen.
// Nach außen geht nur der Suchbegriff (und danach der Abruf der gewählten Bilder) – mit neutralem Absender, ohne Angaben zur Person.
// Durchgereicht werden ausschließlich Adressen, die eine Suche gerade geliefert hat.

const TIMEOUT = 12000, MAX_BYTES = 14 * 1024 * 1024, KEEP = 600, PAGE = 24;
const OK_MIME = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const plain = (v, max = 120) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const https = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
const CC = { by: 'CC BY', 'by-sa': 'CC BY-SA', 'by-nc': 'CC BY-NC', 'by-nd': 'CC BY-ND', 'by-nc-sa': 'CC BY-NC-SA', 'by-nc-nd': 'CC BY-NC-ND', cc0: 'CC0', pdm: 'gemeinfrei' };
// Bildunterschrift: „Bild: Urheber, Lizenz, Quelle“
export const creditOf = (x) => [x.author ? `Bild: ${x.author}` : '', x.license, x.source].filter(Boolean).join(', ').slice(0, 140);

// Antwort von Wikimedia Commons → einheitliche Treffer
export function fromCommons(json) {
  const pages = Object.values((json && json.query && json.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const items = [];
  for (const p of pages) {
    const ii = p.imageinfo && p.imageinfo[0];
    if (!ii || !ii.thumburl) continue;
    const svg = ii.mime === 'image/svg+xml';
    if (!svg && !OK_MIME.includes(ii.mime)) continue;
    const meta = ii.extmetadata || {}, val = (k) => (meta[k] ? meta[k].value : '');
    // große Bilder und Vektorgrafiken als gerenderte Fassung mit 1280 px, kleine im Original
    const big = https(String(ii.thumburl).replace(/\/\d+px-/, '/1280px-'));
    const item = { id: `c${p.pageid}`, title: plain(String(p.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]{2,5}$/i, ''), 90), thumb: https(ii.thumburl), full: svg || ii.width > 1280 ? big : https(ii.url), w: ii.width || 0, h: ii.height || 0,
      author: plain(val('Artist'), 60), license: plain(val('LicenseShortName'), 30).replace(/^Public domain$/i, 'gemeinfrei'), licenseUrl: https(val('LicenseUrl')), source: 'Wikimedia Commons', page: https(ii.descriptionurl) };
    if (item.thumb && item.full) items.push({ ...item, credit: creditOf(item) });
  }
  return { items, more: !!(json && json.continue) };
}
// Antwort von Openverse → einheitliche Treffer
export function fromOpenverse(json) {
  const items = [];
  for (const r of (json && json.results) || []) {
    const thumb = https(r.thumbnail), full = https(r.url);
    if (!thumb || !full || r.mature) continue;
    const lic = CC[String(r.license || '').toLowerCase()] || plain(r.license, 20).toUpperCase(), ver = lic.startsWith('CC BY') && r.license_version ? ` ${plain(r.license_version, 6)}` : '';
    const item = { id: `o${plain(r.id, 60)}`, title: plain(r.title, 90), thumb, full, w: r.width || 0, h: r.height || 0, author: plain(r.creator, 60), license: `${lic}${ver}`, licenseUrl: https(r.license_url),
      source: plain(r.source || r.provider, 30) ? `${plain(r.source || r.provider, 30)} (über Openverse)` : 'Openverse', page: https(r.foreign_landing_url) };
    items.push({ ...item, credit: creditOf(item) });
  }
  return { items, more: (json && json.page) < (json && json.page_count) };
}

export function createImageSearch({ version = '', fetchImpl = (...a) => fetch(...a) } = {}) {
  const headers = { 'User-Agent': `Plenum/${version || '1'} (Unterrichtssoftware)`, Accept: 'application/json' };
  const allowed = new Set(); // Adressen aus den letzten Suchen – nur sie werden durchgereicht
  const allow = (u) => { if (!u) return; allowed.delete(u); allowed.add(u); if (allowed.size > KEEP) allowed.delete(allowed.values().next().value); };
  async function getJson(url) {
    let r;
    try { r = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' }); } catch { throw Object.assign(new Error('Keine Verbindung zur Bildbibliothek. Ist dieser Computer mit dem Internet verbunden?'), { status: 502 }); }
    if (r.status === 429) throw Object.assign(new Error('Die Bildbibliothek nimmt gerade keine weiteren Anfragen an. Bitte in einer Minute noch einmal versuchen.'), { status: 429 });
    if (!r.ok) throw Object.assign(new Error(`Die Bildbibliothek antwortet nicht (Fehler ${r.status}).`), { status: 502 });
    try { return await r.json(); } catch { throw Object.assign(new Error('Die Bildbibliothek hat unerwartet geantwortet.'), { status: 502 }); }
  }
  return {
    // src: commons | openverse · page ab 1
    async search(src, q, page = 1) {
      const term = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100), n = Math.max(1, Math.min(20, parseInt(page, 10) || 1));
      if (term.length < 2) return { items: [], more: false };
      let out;
      // Openverse erlaubt ohne Anmeldung höchstens 20 Treffer je Seite
      if (src === 'openverse') out = fromOpenverse(await getJson(`https://api.openverse.org/v1/images/?${new URLSearchParams({ q: term, page_size: '20', page: String(n), mature: 'false' })}`));
      else {
        out = fromCommons(await getJson(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: `${term} filetype:bitmap|drawing`, gsrnamespace: '6', gsrlimit: String(PAGE), gsroffset: String((n - 1) * PAGE),
          prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '330', iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl', iiextmetadatalanguage: 'de' })}`));
      }
      out.items.forEach((x) => { allow(x.thumb); allow(x.full); });
      return out;
    },
    // Vorschau oder Bild durchreichen: { mime, data (Buffer) }
    async file(u) {
      if (!allowed.has(u)) throw Object.assign(new Error('Dieses Bild stammt nicht aus der letzten Suche.'), { status: 403 });
      let r;
      try { r = await fetchImpl(u, { headers: { 'User-Agent': headers['User-Agent'], Accept: '*/*' }, signal: AbortSignal.timeout(TIMEOUT * 2), redirect: 'follow' }); } catch { throw Object.assign(new Error('Das Bild konnte nicht geladen werden.'), { status: 502 }); }
      if (!r.ok) throw Object.assign(new Error(`Das Bild konnte nicht geladen werden (Fehler ${r.status}).`), { status: 502 });
      const mime = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!OK_MIME.includes(mime)) throw Object.assign(new Error('Das ist kein Bild in einem unterstützten Format.'), { status: 415 });
      if (+r.headers.get('content-length') > MAX_BYTES) throw Object.assign(new Error('Das Bild ist zu groß.'), { status: 413 });
      const data = Buffer.from(await r.arrayBuffer());
      if (data.length > MAX_BYTES) throw Object.assign(new Error('Das Bild ist zu groß.'), { status: 413 });
      return { mime, data };
    },
  };
}
