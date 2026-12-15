// Plenum-Server: Express + Socket.io. Lehrkraft-Bereich nur am eigenen PC mit Start-Token, Klasse über das lokale Netz.
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Server } from 'socket.io';
import compression from 'compression';
import QRCode from 'qrcode';
import { createStore } from './store.js';
import { createRooms, stateAggs } from './rooms.js';
import { createRemote } from './remote.js';
import { createImageSearch } from './imagesearch.js';
import { parseImport, parseSeriesPlan, parseYearPlan } from './aiimport.js';
import { normalizeLesson, withNewIds } from '../shared/schema.js';
import { slug, isObj } from '../shared/util.js';
import { webInfo } from '../shared/types/content.js';
import { normalizeSeries, nextLessons, seriesContext } from '../shared/series.js';
import { normalizePlan, nextInPlan } from '../shared/plan.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CSP_HOST = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws: wss:; frame-src 'self' https://www.youtube-nocookie.com; media-src 'self' https: http:; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws: wss:; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

// IPv4-Adressen im lokalen Netz, echte Adapter (WLAN/LAN) zuerst
export function lanAddresses(port) {
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || a.address.startsWith('169.254.')) continue;
      const virtual = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Docker|Loopback|Bluetooth|TAP|Tailscale|ZeroTier|VPN/i.test(name);
      const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      list.push({ name, address: a.address, url: `http://${a.address}:${port}`, rank: (virtual ? 2 : 0) + (priv ? 0 : 1) });
    }
  }
  return list.sort((a, b) => a.rank - b.rank).map(({ rank, ...x }) => x);
}

export async function startServer(opts) {
  const { port: firstPort = 3080, host = '0.0.0.0', tries = 10, token, lessonsDir, dataDir, samplesDir = path.join(ROOT, 'samples'), appVersion = '', isStore = false, log = console, fetchImpl } = opts;
  const images = createImageSearch({ version: appVersion, ...(fetchImpl ? { fetchImpl } : {}) });
  const store = createStore({ lessonsDir, dataDir, samplesDir, appVersion });
  store.ensureSamples();
  const app = express();
  app.set('env', 'production'); // Fehlerseiten ohne Stacktrace und Dateipfade – sie gehen auch an Geräte der Klasse
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 1e5 });
  // Fernbedienung: gilt für eine Präsentation. Endet sie (oder beginnt eine andere Lektion), ist das Smartphone getrennt.
  const remote = createRemote();
  let remoteLesson = '', remoteTimer = null;
  const closeRemote = () => { const was = remote.paired; remote.close(); remoteLesson = ''; io.to('r').emit('remote:closed'); io.socketsLeave('r'); if (was) io.to('h').emit('remote', { paired: false }); };
  const onHost = (ev) => {
    if (ev === 'room' && (!rooms.room || (remoteLesson && rooms.room.lesson.id !== remoteLesson))) { closeRemote(); return; }
    if (['saved', 'away', 'locked', 'players', 'board'].includes(ev)) return;
    remotePing();
  };
  function remotePing() {
    if (!remote.paired || remoteTimer) return;
    remoteTimer = setTimeout(() => { remoteTimer = null; io.to('r').emit('remote:changed'); }, 200); // gebündelt: viele Antworten, ein Hinweis
  }
  // Befehle der Fernbedienung, die das Präsentationsfenster ausführt (Video, Diagramm, Fenster) – feste Liste, nur einfache Werte
  const HOST_CMDS = ['videoPlay', 'videoPause', 'videoSeek', 'videoMute', 'videoStop', 'webShow', 'webHide', 'chart', 'pct', 'cmp', 'cut', 'reveal', 'gapNext', 'gapAll', 'scaleStep', 'join', 'full', 'wheel'];
  const cmdArg = (v) => (v === undefined || v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 40));
  const rooms = createRooms({ io, store, extraWords: () => store.settings.extraWords || [], maxChanges: () => store.settings.maxChanges ?? 2, onHost });
  let port = firstPort;

  // ---------- Schutz des Lehrkraft-Bereichs ----------
  const isLoop = (a) => /^(127\.|::1$|::ffff:127\.)/.test(String(a || ''));
  const hostOk = (h) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;
  const cookieOf = (headers) => (String(headers.cookie || '').match(/(?:^|;\s*)plenum_host=([^;]+)/) || [])[1];
  const originOk = (headers) => !headers.origin || hostOk(String(headers.origin).replace(/^https?:\/\//, ''));
  const authed = (headers, addr) => !!token && isLoop(addr) && hostOk(headers.host) && originOk(headers) && cookieOf(headers) === token;

  app.disable('x-powered-by');
  app.use(compression());
  app.use((req, res, next) => { res.set({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); next(); });
  const page = (f, headers = {}) => (req, res) => res.sendFile(path.join(ROOT, 'public', f), { headers: { 'Cache-Control': 'no-store', ...headers } });
  // Nur die Seiten der Lehrkraft dürfen Videos einbetten (Video-Folie): YouTube über youtube-nocookie und direkte Videodateien.
  // Die Seite der Klasse behält die strenge Richtlinie – Schülergeräte laden nie etwas aus dem Internet.
  const hostPage = (f) => page(f, { 'Content-Security-Policy': CSP_HOST });
  app.get('/host', (req, res, next) => (isLoop(req.socket.remoteAddress) && hostOk(req.headers.host) ? next() : res.redirect('/')), hostPage('host.html'));
  app.get('/preview', (req, res, next) => (authed(req.headers, req.socket.remoteAddress) ? next() : res.status(403).end()), hostPage('preview.html'));
  app.get('/print', (req, res, next) => (authed(req.headers, req.socket.remoteAddress) ? next() : res.status(403).end()), page('print.html'));
  app.get('/', page('index.html'));
  app.get('/remote', page('remote.html')); // Fernbedienung der Lehrkraft: die Seite ist offen, steuern darf nur ein gekoppeltes Gerät
  // Rahmen-Seite für eine Website-Folie mit „direkt in der Folie anzeigen“: Nur sie darf eine fremde Seite einbetten – und nur die
  // Adresse, die die Lehrkraft in der gerade präsentierten Lektion eingetragen hat. Die Seiten von Plenum selbst bleiben streng.
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  app.get('/web/:slideId', (req, res) => {
    const s = rooms.room ? rooms.room.lesson.slides.find((x) => x.id === req.params.slideId) : null;
    // Die Lehrkraft am eigenen Computer darf jede Adresse ansehen (Vorschau im Editor: klappt das Einbetten?); für alle anderen zählt nur die Folie
    const w = s && s.type === 'web' && s.embed ? webInfo(s.url) : authed(req.headers, req.socket.remoteAddress) ? webInfo(String(req.query.u || '').slice(0, 500)) : null;
    const head = '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Website</title><style>html,body{margin:0;height:100%;font:16px system-ui,sans-serif;color:#334155;background:#fff}iframe{display:block;width:100%;height:100%;border:0}p{margin:0;padding:24px;text-align:center}</style>';
    res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-src ${w ? 'https: http:' : "'none'"}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'` });
    if (!w) return res.status(404).type('html').send(`${head}<p>Die Website wird nur während der Präsentation angezeigt.</p>`);
    res.type('html').send(`${head}<iframe src="${esc(w.url)}" title="${esc((s && s.title) || 'Website')}" referrerpolicy="no-referrer" allow="fullscreen" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals"></iframe>`);
  });
  // Eingebettete Bilder einer Lektion: für die Lehrkraft immer, für die Klasse nur, solange diese Lektion präsentiert wird
  app.get('/media/:lessonId/:mediaId', (req, res) => {
    const { lessonId, mediaId } = req.params;
    const live = rooms.room && rooms.room.lesson.id === lessonId;
    if (!live && !authed(req.headers, req.socket.remoteAddress)) return res.status(404).end();
    const L = live ? rooms.room.lesson : store.get(lessonId);
    const m = L && L.media && Object.prototype.hasOwnProperty.call(L.media, mediaId) ? L.media[mediaId] : null;
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
    res.end(Buffer.from(m.data, 'base64'));
  });
  app.use('/shared', express.static(path.join(ROOT, 'shared'), { maxAge: 0 }));
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0, index: false }));

  // ---------- REST für Bibliothek & Editor ----------
  const api = express.Router();
  api.use((req, res, next) => (authed(req.headers, req.socket.remoteAddress) ? next() : res.status(403).json({ error: 'Nur in der Plenum-App verfügbar.' })));
  api.use(express.json({ limit: '80mb' })); // Lektionen mit eingebetteten Bildern
  const presentingId = () => rooms.room && rooms.room.lesson.id;
  const fail = (res, code, error) => res.status(code).json({ error });
  const download = (res, name, data) => { res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`); res.type('application/octet-stream').send(JSON.stringify(data, null, 2)); };

  api.get('/info', (req, res) => res.json({ version: appVersion, port, urls: lanAddresses(port), lessonsDir: store.lessonsDir, store: isStore, settings: store.settings, presenting: presentingId() || null }));
  api.get('/lessons', (req, res) => res.json(store.list()));
  api.get('/lessons/:id', (req, res) => { const L = store.get(req.params.id); return L ? res.json(L) : fail(res, 404, 'Lektion nicht gefunden'); });
  api.post('/lessons', (req, res) => {
    try {
      let L;
      if (isObj(req.body?.lesson)) { const r = normalizeLesson(req.body.lesson, { appVersion }); if (!r.lesson) return fail(res, 400, r.errors.join(' ')); L = r.lesson; }
      res.json(store.create(L));
    } catch (e) { fail(res, 400, e.message); }
  });
  api.put('/lessons/:id', (req, res) => {
    if (!isObj(req.body) || req.body.id !== req.params.id) return fail(res, 400, 'Ungültige Lektion');
    try { res.json({ lesson: store.save(req.body), presenting: presentingId() === req.params.id }); } catch (e) { fail(res, 400, e.message); }
  });
  // Wie geht es nach dieser Lektion weiter? Je Themenserie, in der sie liegt, die nächsten Themen entlang der Pfeile
  api.get('/lessons/:id/next', (req, res) => {
    const out = [];
    for (const m of store.listSeries()) {
      if (!m.cards.some((c) => c.lesson === req.params.id)) continue;
      const S = store.getSeries(m.id);
      const next = S ? nextLessons(S, req.params.id, (id) => store.has(id)).map((n) => ({ ...n, title: store.list().find((l) => l.id === n.lesson)?.title || n.title })) : [];
      if (next.length) { out.push({ seriesId: S.id, seriesTitle: S.title, next }); continue; }
      // letztes Thema der Serie: Im Jahresplan geht es mit der nächsten Themenserie weiter
      if (!S) continue;
      for (const P of store.listPlans()) {
        const n = nextInPlan(P, S.id, (id) => store.getSeries(id), (id) => store.has(id));
        if (n) out.push({ seriesId: n.series.id, seriesTitle: n.series.title, planTitle: P.title, after: S.title, next: n.next.map((x) => ({ ...x, title: store.list().find((l) => l.id === x.lesson)?.title || x.title })) });
      }
    }
    res.json(out);
  });
  api.get('/lessons/:id/cardimage', (req, res) => {
    const L = store.get(req.params.id), m = L && L.card && L.card.image;
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
    return res.end(Buffer.from(m.data, 'base64'));
  });
  api.put('/lessons/:id/card', (req, res) => {
    try { return store.has(req.params.id) ? res.json({ card: store.setCard(req.params.id, req.body) }) : fail(res, 404, 'Lektion nicht gefunden'); } catch (e) { return fail(res, 400, e.message); }
  });
  api.post('/lessons/:id/duplicate', (req, res) => { const L = store.duplicate(req.params.id); return L ? res.json(L) : fail(res, 404, 'Lektion nicht gefunden'); });
  api.delete('/lessons/:id', (req, res) => {
    if (presentingId() === req.params.id) return fail(res, 409, 'Diese Lektion wird gerade präsentiert.');
    return store.remove(req.params.id) ? res.json({ ok: true }) : fail(res, 404, 'Lektion nicht gefunden');
  });
  api.get('/lessons/:id/export', (req, res) => { const L = store.get(req.params.id); return L ? download(res, `${slug(L.title)}.plenum`, L) : fail(res, 404, 'Lektion nicht gefunden'); });
  // Auswertungen für den PDF-Export: gespeicherter Stand oder (_live) die laufende Präsentation dieser Lektion
  api.get('/lessons/:id/results/:stateId', (req, res) => {
    const { id, stateId } = req.params, L = store.get(id);
    if (!L || !/^[\w-]{1,40}$/.test(stateId)) return fail(res, 404, 'Lektion oder Stand nicht gefunden');
    if (stateId === '_live') {
      if (presentingId() !== id) return fail(res, 404, 'Diese Lektion wird gerade nicht präsentiert.');
      const st = rooms.hostState();
      return res.json({ aggs: st.aggs, online: st.online, changed: st.changed || [], name: st.slot ? st.slot.name : 'Aktuelle Präsentation', savedAt: new Date().toISOString(), live: true });
    }
    const d = store.loadState(id, stateId);
    return d ? res.json(stateAggs(L, d, { extraWords: store.settings.extraWords || [] })) : fail(res, 404, 'Stand nicht gefunden');
  });
  api.get('/backup', (req, res) => download(res, `plenum-sicherung-${new Date().toISOString().slice(0, 10)}.json`, { format: 'plenum-sicherung', version: 1, createdAt: new Date().toISOString(), lessons: store.list().map((m) => store.get(m.id)).filter(Boolean), series: store.listSeries().map((m) => store.getSeries(m.id)).filter(Boolean), plans: store.listPlans() }));

  // ---------- Jahrespläne: Themenserien in einer Reihe ----------
  api.get('/plans', (req, res) => res.json(store.listPlans()));
  api.get('/plans/:id', (req, res) => { const P = store.getPlan(req.params.id); return P ? res.json(P) : fail(res, 404, 'Jahresplan nicht gefunden'); });
  // Jahresplan aus der Antwort eines KI-Chats: erst prüfen (Vorschau), dann anlegen – die Themenserien entstehen dabei mit
  const yearOf = (req) => parseYearPlan(String(req.body?.text || '').slice(0, 2e6), { subject: String(req.body?.subject || ''), grade: String(req.body?.grade || '') });
  api.post('/plans/plan', (req, res) => { const r = yearOf(req); res.json({ plan: r.plan, hint: r.hint, errors: r.errors, notes: r.notes, series: r.series.map((x) => ({ title: x.series.title, span: x.span, curriculum: x.curriculum, topics: x.series.cards.map((c) => c.title) })) }); });
  api.post('/plans/fromplan', (req, res) => {
    const r = yearOf(req);
    if (!r.plan) return fail(res, 400, r.errors[0] || 'Die Antwort konnte nicht gelesen werden.');
    try {
      const items = r.series.map((x) => ({ series: store.createSeries(x.series).id, span: x.span }));
      res.json(store.createPlan({ ...r.plan, items }));
    } catch (e) { fail(res, 400, e.message); }
  });
  api.post('/plans', (req, res) => { try { res.json(store.createPlan(isObj(req.body?.plan) ? req.body.plan : null)); } catch (e) { fail(res, 400, e.message); } });
  api.put('/plans/:id', (req, res) => {
    if (!isObj(req.body) || req.body.id !== req.params.id || !store.getPlan(req.params.id)) return fail(res, 400, 'Ungültiger Jahresplan');
    try { res.json(store.savePlan(req.body)); } catch (e) { fail(res, 400, e.message); }
  });
  api.delete('/plans/:id', (req, res) => (store.removePlan(req.params.id) ? res.json({ ok: true }) : fail(res, 404, 'Jahresplan nicht gefunden')));

  // ---------- Themenserien ----------
  api.get('/series', (req, res) => res.json(store.listSeries()));
  // Die Serie ohne Bilddaten (der Editor braucht sie nicht); das Bild kommt über /series/<id>/image
  const lean = (S) => (S && S.look && S.look.image ? { ...S, look: { ...S.look, image: undefined } } : S);
  api.get('/series/:id', (req, res) => { const S = store.getSeries(req.params.id); return S ? res.json(lean(S)) : fail(res, 404, 'Themenserie nicht gefunden'); });
  // Platz einer Karte (?card=) oder Lektion (?lesson=) in der Serie – für den KI-Auftrag, damit sich die Themen nicht überschneiden
  api.get('/series/:id/context', (req, res) => {
    const S = store.getSeries(req.params.id);
    if (!S) return fail(res, 404, 'Themenserie nicht gefunden');
    const metas = Object.fromEntries(store.list().map((l) => [l.id, l]));
    const ctx = seriesContext(S, { cardId: String(req.query.card || ''), lessonId: String(req.query.lesson || '') }, (id) => metas[id] || null);
    return ctx ? res.json(ctx) : fail(res, 404, 'Karte nicht gefunden');
  });
  // In welchen Themenserien liegt diese Lektion?
  api.get('/lessons/:id/series', (req, res) => res.json(store.listSeries().filter((m) => m.cards.some((c) => c.lesson === req.params.id)).map((m) => ({ id: m.id, title: m.title }))));
  api.get('/series/:id/image', (req, res) => {
    const S = store.getSeries(req.params.id), m = S && S.look && S.look.image;
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
    return res.end(Buffer.from(m.data, 'base64'));
  });
  api.put('/series/:id/look', (req, res) => {
    try { return store.hasSeries(req.params.id) ? res.json({ look: store.setSeriesLook(req.params.id, isObj(req.body) ? req.body : {}) }) : fail(res, 404, 'Themenserie nicht gefunden'); } catch (e) { return fail(res, 400, e.message); }
  });
  api.post('/series/plan', (req, res) => res.json(parseSeriesPlan(String(req.body?.text || '').slice(0, 2e6), { subject: String(req.body?.subject || ''), grade: String(req.body?.grade || ''),
    // eingebundene Lektionen: nur solche, die es wirklich gibt
    lessons: (Array.isArray(req.body?.lessons) ? req.body.lessons : []).slice(0, 40).filter((l) => isObj(l) && typeof l.id === 'string' && store.has(l.id)).map((l) => ({ key: String(l.key || ''), id: l.id, title: String(l.title || '') })) })));
  api.post('/series', (req, res) => { try { res.json(store.createSeries(isObj(req.body?.series) ? req.body.series : null)); } catch (e) { fail(res, 400, e.message); } });
  api.put('/series/:id', (req, res) => {
    if (!isObj(req.body) || req.body.id !== req.params.id) return fail(res, 400, 'Ungültige Themenserie');
    try { res.json(lean(store.saveSeries(req.body, { keepLook: true }))); } catch (e) { fail(res, 400, e.message); }
  });
  api.post('/series/:id/duplicate', (req, res) => { const S = store.duplicateSeries(req.params.id); return S ? res.json(S) : fail(res, 404, 'Themenserie nicht gefunden'); });
  // Übersicht: Lektion an eine Serie anhängen bzw. aus ihr lösen
  api.post('/series/:id/append', (req, res) => { try { const S = store.appendToSeries(req.params.id, String(req.body?.lesson || '')); return S ? res.json({ ok: true, cards: S.cards.length }) : fail(res, 404, 'Themenserie nicht gefunden'); } catch (e) { return fail(res, 400, e.message); } });
  api.post('/series/:id/detach', (req, res) => { try { const S = store.detachFromSeries(req.params.id, String(req.body?.lesson || ''), req.body?.keep === true); return S ? res.json({ ok: true, cards: S.cards.length }) : fail(res, 404, 'Themenserie nicht gefunden'); } catch (e) { return fail(res, 400, e.message); } });
  api.delete('/series/:id', (req, res) => (store.removeSeries(req.params.id) ? res.json({ ok: true }) : fail(res, 404, 'Themenserie nicht gefunden')));
  // Weitergeben: die Serie samt allen enthaltenen Lektionen in einer Datei
  api.get('/series/:id/export', (req, res) => {
    const S = store.getSeries(req.params.id);
    if (!S) return fail(res, 404, 'Themenserie nicht gefunden');
    return download(res, `${slug(S.title)}.plenumserie`, { ...S, lessons: S.cards.map((c) => c.lesson && store.get(c.lesson)).filter(Boolean) });
  });
  api.post('/import/parse', (req, res) => {
    const base = req.body?.baseLessonId ? store.get(String(req.body.baseLessonId)) : null; // Überarbeiten: Bilder der Lektion behalten
    res.json(parseImport(String(req.body?.text || '').slice(0, 80e6), { appVersion, media: base && base.media ? base.media : null }));
  });
  api.post('/import/commit', (req, res) => {
    const list = Array.isArray(req.body?.lessons) ? req.body.lessons : [req.body?.lesson];
    const mode = req.body?.mode, withSeries = Array.isArray(req.body?.series), idMap = {};
    try {
      // erst alles prüfen, dann speichern – ein Fehler mittendrin ließe sonst einen halben Import zurück
      const ready = (withSeries ? list.filter(Boolean) : list).map((raw) => {
        const r = normalizeLesson(raw, { appVersion });
        if (!r.lesson) throw new Error(r.errors.join(' '));
        if (mode === 'replace' && presentingId() === r.lesson.id) throw new Error('Diese Lektion wird gerade präsentiert.');
        return r.lesson;
      });
      const readySeries = withSeries ? req.body.series.map((raw) => { const S = normalizeSeries(raw); if (!S) throw new Error('Ungültige Themenserie'); return S; }) : [];
      const saved = ready.map((lesson) => {
        let L = lesson;
        const oldId = L.id;
        if (mode === 'copy' || (mode !== 'replace' && store.has(L.id))) L = withNewIds(L);
        else if (mode === 'replace' && !L.card) { const old = store.get(L.id); if (old && old.card) L.card = old.card; } // z. B. nach „Mit KI überarbeiten“: Farbe und Grafik der Karte behalten
        if (!(oldId in idMap)) idMap[oldId] = L.id;
        return store.save(L);
      });
      if (withSeries) { // Themenserien: Karten auf die (eventuell als Kopie) angelegten Lektionen zeigen lassen
        const sMap = {};
        const series = readySeries.map((S) => {
          S.cards.forEach((c) => { if (c.lesson && idMap[c.lesson]) c.lesson = idMap[c.lesson]; });
          const made = store.createSeries(S);
          sMap[S.id] = made.id;
          return made;
        });
        // Jahrespläne einer Sicherung: auf die (eventuell als Kopie) angelegten Serien zeigen lassen
        const plans = (Array.isArray(req.body.plans) ? req.body.plans : []).map(normalizePlan).filter(Boolean).map((P) => store.createPlan({ ...P, items: P.items.map((x) => ({ ...x, series: sMap[x.series] || x.series })) }));
        return res.json({ lessons: saved.length, series, plans: plans.length });
      }
      res.json(saved.length === 1 ? saved[0] : saved);
    } catch (e) { fail(res, 400, e.message); }
  });
  api.get('/states/:lessonId', (req, res) => res.json(/^[\w-]{1,80}$/.test(req.params.lessonId) ? store.statesOf(req.params.lessonId) : []));
  // Stand löschen (':stateId' = '_all' löscht alle Stände der Lektion)
  api.delete('/states/:lessonId/:stateId', (req, res) => {
    const { lessonId, stateId } = req.params;
    if (!/^[\w-]{1,80}$/.test(lessonId) || !/^[\w-]{1,40}$/.test(stateId)) return fail(res, 400, 'Ungültige Angabe');
    if (presentingId() === lessonId) return fail(res, 409, 'Diese Lektion wird gerade präsentiert. Stände lassen sich dort über „Speichern“ löschen.');
    const ids = stateId === '_all' ? store.statesOf(lessonId).map((x) => x.id) : [stateId];
    ids.forEach((id) => store.deleteState(lessonId, id));
    res.json(store.statesOf(lessonId));
  });
  api.get('/qr', async (req, res) => {
    const u = String(req.query.u || '');
    if (!/^https?:\/\/[\w.:-]{3,60}(\/?|\/remote#k=[\w-]{10,60})$/.test(u)) return fail(res, 400, 'Ungültige Adresse');
    res.type('image/svg+xml').send(await QRCode.toString(u, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1220', light: '#ffffff' } }));
  });
  // QR-Code zur Adresse einer Website-Folie (für den Beamer); erzeugt wird er hier am Computer
  api.get('/qr/web', async (req, res) => {
    const w = webInfo(String(req.query.u || '').slice(0, 500));
    if (!w) return fail(res, 400, 'Ungültige Adresse');
    res.type('image/svg+xml').set('Cache-Control', 'private, max-age=3600').send(await QRCode.toString(w.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1220', light: '#ffffff' } }));
  });
  api.post('/lessonsDir', (req, res) => {
    const dir = String(req.body?.dir || '');
    if (!path.isAbsolute(dir)) return fail(res, 400, 'Ungültiger Ordner');
    try { store.setLessonsDir(dir); res.json({ lessonsDir: store.lessonsDir }); } catch (e) { fail(res, 400, e.message); }
  });
  // Klassenlisten für den Tafelmodus: nur für die Lehrkraft am eigenen PC; nicht Teil von Sicherung, Export oder Fehlerbericht
  api.get('/classes', (req, res) => res.json(store.listClasses()));
  api.put('/classes', (req, res) => { try { res.json(store.saveClass(req.body)); } catch (e) { fail(res, 400, e.message); } });
  api.delete('/classes/:id', (req, res) => (store.removeClass(req.params.id) ? res.json({ ok: true }) : fail(res, 404, 'Klassenliste nicht gefunden')));
  // Bildsuche in freien Bildbibliotheken: nur hier geht eine Anfrage ins Internet (Suchbegriff, danach das gewählte Bild)
  const imagesOn = (res) => (store.settings.imageSearch === false ? (fail(res, 403, 'Die Bildsuche im Internet ist in den Einstellungen abgeschaltet.'), false) : true);
  api.get('/images/search', async (req, res) => {
    if (!imagesOn(res)) return;
    try { res.json(await images.search(String(req.query.src || ''), String(req.query.q || ''), req.query.page)); } catch (e) { fail(res, e.status || 502, e.message); }
  });
  api.get('/images/file', async (req, res) => {
    if (!imagesOn(res)) return;
    try { const f = await images.file(String(req.query.u || '')); res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=3600' }); res.end(f.data); } catch (e) { fail(res, e.status || 502, e.message); }
  });
  api.get('/settings', (req, res) => res.json(store.settings));
  // Ende des lokalen Fehlerprotokolls (für „Fehlerbericht kopieren“ in der Hilfe)
  api.get('/log', (req, res) => {
    let text = '';
    try { const f = path.join(dataDir, 'logs', 'plenum.log'); const st = fs.statSync(f); const fd = fs.openSync(f, 'r'); const n = Math.min(st.size, 24000); const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd); text = b.toString('utf8'); } catch { /* noch kein Protokoll */ }
    res.json({ text, version: appVersion, os: `${os.type()} ${os.release()}`, store: isStore });
  });
  api.put('/settings', (req, res) => {
    const b = req.body || {}, patch = {};
    if (typeof b.adapter === 'string') patch.adapter = b.adapter.slice(0, 60);
    if (Array.isArray(b.extraWords)) patch.extraWords = b.extraWords.map((w) => String(w).trim().slice(0, 30)).filter(Boolean).slice(0, 200);
    if ([-1, 0, 1, 2, 3, 5].includes(b.maxChanges)) patch.maxChanges = b.maxChanges; // Änderungen der Antwort je Aufgabe (−1 = unbegrenzt)
    if (typeof b.seenWelcome === 'boolean') patch.seenWelcome = b.seenWelcome;
    if (typeof b.imageSearch === 'boolean') patch.imageSearch = b.imageSearch;
    res.json(store.setSettings(patch));
  });
  app.use('/api/host', api);

  // ---------- Live-Verbindung ----------
  io.on('connection', (socket) => {
    const hs = socket.handshake;
    const isHost = authed(hs.headers, hs.address);
    const on = (ev, fn) => socket.on(ev, (...args) => {
      const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
      try { const r = fn(...args); if (cb) cb(r === undefined ? { ok: true } : r); } catch (e) { log.error?.(`Fehler bei ${ev}:`, e); if (cb) cb({ ok: false, error: 'Interner Fehler' }); }
    });
    if (isHost) {
      socket.join('h');
      on('host:state', () => rooms.hostState());
      on('host:present', (d) => rooms.present(d?.lessonId, d?.stateId, d?.board));
      // Tafelmodus (ohne Geräte): Eingaben direkt am Smartboard
      on('host:boardAnswer', (d) => rooms.boardAnswer(d?.slideId, d?.data));
      on('host:boardCounts', (d) => rooms.boardCounts(d?.slideId, d?.counts));
      on('host:boardAdd', (d) => rooms.boardAdd(d?.slideId, d?.data));
      on('host:boardTeam', (i) => rooms.boardTeam(i));
      on('host:stop', () => rooms.stop());
      on('host:slide', (sid) => rooms.setSlide(sid));
      on('host:sync', (v) => rooms.setSync(v));
      on('host:reset', (sid) => rooms.reset(sid));
      on('host:quickStop', () => rooms.quickStop());
      on('host:quiz', (d) => rooms.quiz(d?.slideId, d?.action));
      on('host:moderate', (d) => rooms.moderate(d?.slideId, d?.action, d?.key));
      on('host:timer', (d) => rooms.timer(d?.slideId, d?.action));
      on('host:nick', (d) => rooms.setNick(d?.cid, d?.name ?? null, true));
      on('host:clearRanking', () => rooms.clearRanking());
      on('host:states', () => rooms.listStates());
      on('host:report', () => rooms.report());
      on('host:saveAs', (name) => rooms.saveAs(name));
      on('host:loadState', (id) => rooms.loadState(id));
      on('host:deleteState', (id) => rooms.deleteState(id));
      on('host:clearRoom', () => rooms.clearRoom());
      on('host:applyLesson', (id) => { const L = store.get(id); return L ? rooms.applyLesson(L) : { ok: false }; });
    }
    // ---------- Fernbedienung (Smartphone der Lehrkraft) ----------
    socket.data.remote = typeof hs.auth?.remote === 'string' ? hs.auth.remote : '';
    const isRemote = () => !!rooms.room && remote.check(socket.data.remote);
    if (isRemote()) socket.join('r');
    if (isHost) {
      // Kopplung öffnen: Schlüssel für den QR-Code und Code zum Eintippen – nur während einer Präsentation
      on('host:remoteOpen', () => (rooms.room ? { ok: true, ...remote.open() } : { ok: false }));
      on('host:remoteClose', () => { closeRemote(); });
      on('host:remoteInfo', () => ({ ok: true, paired: remote.paired }));
      on('host:view', (v) => { if (rooms.setHostView(v)) remotePing(); });
    }
    on('remote:pair', (v) => {
      if (!rooms.room) return { ok: false, error: 'none' };
      const r = remote.pair(v, socket.handshake.address);
      if (!r.ok) return r;
      io.to('r').emit('remote:closed'); io.socketsLeave('r'); // ein früher gekoppeltes Gerät verliert den Zugang
      socket.data.remote = r.secret; socket.join('r');
      remoteLesson = rooms.room.lesson.id;
      io.to('h').emit('remote', { paired: true });
      return r;
    });
    // Befehle der Fernbedienung: feste Liste, nur mit gültigem Geheimnis und laufender Präsentation
    const rOn = (ev, fn) => on(ev, (...a) => (isRemote() ? fn(...a) : { ok: false, error: 'closed' }));
    rOn('remote:state', () => rooms.remoteState());
    rOn('remote:slide', (v) => rooms.remoteSlide(v));
    rOn('remote:sync', (v) => rooms.setSync(v === true));
    rOn('remote:quiz', (d) => (['start', 'stop', 'reveal'].includes(d?.action) ? rooms.quiz(d?.slideId, d.action) : { ok: false }));
    rOn('remote:moderate', (d) => (['show', 'hide', 'showAll', 'hideAll'].includes(d?.action) ? rooms.moderate(d?.slideId, d.action, d?.key) : { ok: false }));
    rOn('remote:eval', (v) => { io.to('h').emit('remoteEval', { slideId: rooms.room.slideId, view: v === 'solution' ? 'solution' : 'stats' }); }); // „Auswertung zeigen“ schaltet das Präsentationsfenster um
    // Erweiterte Steuerung: immer nur für die Folie, die gerade vorne zu sehen ist
    const here = (sid) => typeof sid === 'string' && (sid === rooms.room.slideId || (!!rooms.room.quick && sid === rooms.room.quick.slide.id));
    // Zwischenfrage: Antwortmöglichkeiten einblenden (feste Arten), Ergebnis am Beamer zeigen oder verbergen, beenden
    rOn('remote:quick', (d) => { const a = d?.action, r = a === 'start' ? rooms.quickStart(d.kind) : a === 'show' ? rooms.quickShow(true) : a === 'hide' ? rooms.quickShow(false) : a === 'stop' ? rooms.quickStop() : { ok: false }; remotePing(); return r; });
    rOn('remote:host', (d) => {
      if (!d || !HOST_CMDS.includes(d.cmd) || !cmdArg(d.arg) || !(here(d.slideId) || ['join', 'full'].includes(d.cmd))) return { ok: false };
      io.to('h').emit('remoteCmd', { slideId: rooms.room.slideId, cmd: d.cmd, arg: d.arg ?? null });
    });
    rOn('remote:timer', (d) => (here(d?.slideId) && ['start', 'add', 'stop'].includes(d.action) ? rooms.timer(d.slideId, d.action) : { ok: false }));
    rOn('remote:reset', (sid) => { if (sid !== rooms.room.slideId) return { ok: false }; rooms.reset(sid); io.to('h').emit('remoteCmd', { slideId: sid, cmd: 'resetLocal', arg: null }); remotePing(); });
    rOn('remote:save', (name) => { const n = typeof name === 'string' && name.trim() ? name : rooms.room.slot ? rooms.room.slot.name : ''; const r = n ? rooms.saveAs(n) : { ok: false, error: 'Bitte einen Namen eingeben.' }; remotePing(); return r; });
    // Tafelmodus: Handzeichen zählen, Begriffe eintippen, nächstes Team
    rOn('remote:boardCounts', (d) => (here(d?.slideId) ? rooms.boardCounts(d.slideId, d.counts) : { ok: false }));
    rOn('remote:boardAdd', (d) => (here(d?.slideId) ? rooms.boardAdd(d.slideId, d.data) : { ok: false }));
    rOn('remote:boardTeam', (i) => { const r = rooms.boardTeam(i); remotePing(); return r; });
    on('join', (d) => rooms.join(socket, d));
    on('goto', (sid) => rooms.goto(socket, sid));
    on('submit', (d) => rooms.submit(socket, d?.slideId, d?.data));
    on('nick', (name) => rooms.setNick(socket.data.cid, name, false));
    on('lang', (code) => rooms.setLang(socket, code));
    on('away', (v) => rooms.setAway(socket, v));
    socket.on('disconnect', () => rooms.left());
  });

  // Port suchen (belegt oder von Windows reserviert → nächster), innerhalb des Firewall-Bereichs
  await new Promise((resolve, reject) => {
    const attempt = (p, left) => {
      port = p;
      const onErr = (e) => { server.off('listening', onOk); if ((e.code === 'EADDRINUSE' || e.code === 'EACCES') && left > 1) attempt(p + 1, left - 1); else reject(e); };
      const onOk = () => { server.off('error', onErr); resolve(); };
      server.once('error', onErr);
      server.once('listening', onOk);
      server.listen(p, host);
    };
    attempt(firstPort, tries);
  });

  return { server, io, store, rooms, remote, get port() { return port; }, flush: () => rooms.flush(), close: () => { rooms.flush(); io.close(); server.close(); } };
}

// Direktstart zum Entwickeln/Testen: node server/index.js
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const base = path.join(os.tmpdir(), 'plenum-dev');
  const token = process.env.PLENUM_TOKEN || 'dev';
  startServer({ token, lessonsDir: path.join(base, 'lektionen'), dataDir: path.join(base, 'daten'), appVersion: 'dev' })
    .then((s) => console.log(`Plenum-Server auf Port ${s.port} (Token „${token}“)`));
}
