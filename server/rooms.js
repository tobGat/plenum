// Präsentationszustand: eine laufende Präsentation pro App (die Lehrkraft am eigenen PC).
// Schülergeräte bekommen nur die aktuelle Folie (toStudent), Antworten laufen über die Typ-Registry.
import { TYPES, CHECK_TYPES } from '../shared/types/index.js';
import { isAsk } from '../shared/types/live.js';
import { shortOk, puzzleActive, mcMulti, mcOk } from '../shared/types/exercises.js';
import { puzzleWord } from '../shared/puzzle.js';
import { outline, fingerprint, sectionOf } from '../shared/schema.js';
import { QUIZ_READY_MS } from '../shared/types/quiz.js';
import { newId, hash, isObj, slug } from '../shared/util.js';
import { isFlagged } from '../shared/filter.js';
import { gapAlts, labSettings, labList, videoInfo, webInfo } from '../shared/types/content.js';
import { stateIsBoard } from './store.js';
import { trFor, lessonLangs, UI_STRINGS, SIMPLE } from '../shared/i18n.js';

// Folientypen mit richtig/falsch: Für sie wählen die Kinder einen Spitznamen, und die Lehrkraft kann eine Auswertung je Spitzname speichern.
// Umfrage, Skala, Wortwolke und offene Antworten bleiben ohne Zuordnung.
export const NAMED_TYPES = [...CHECK_TYPES, 'leaderboard'];

export const PROTO = 1; // Protokollversion: passt sie nicht, laden Schülerseiten neu
const MAX_CLIENTS = 150;
// Kennungen dienen als Schlüssel einfacher Objekte: Namen wie „constructor“ oder „__proto__“ sind deshalb ausgeschlossen
const okCid = (v) => typeof v === 'string' && /^[\w-]{6,40}$/.test(v) && !(v in Object.prototype);
const VIRTUAL_CID = /^(tafel|team|hand|wort)-/; // Teilnehmer des Tafelmodus – kein Gerät darf sich so nennen

// Gespeicherte Antworten prüfen (Stand-Dateien könnten beschädigt oder veraltet sein)
function shapeOk(s, v) {
  const n = s.type === 'truefalse' ? s.items.length : s.type === 'sort' ? s.categories.reduce((k, c) => k + c.items.length, 0) : s.type === 'scale' ? s.statements.length : 0;
  switch (s.type) {
    case 'mc': { const ok = (i) => Number.isInteger(i) && i >= 0 && i < s.options.length; return mcMulti(s) ? Array.isArray(v) && v.length > 0 && v.every(ok) : ok(v); }
    case 'truefalse': case 'sort': case 'scale': return Array.isArray(v) && v.length === n;
    case 'poll': return isObj(v) && Array.isArray(v.c) && v.c.every((i) => Number.isInteger(i) && i >= 0 && i < s.options.length);
    case 'wordcloud': return Array.isArray(v) && v.every((w) => typeof w === 'string');
    case 'open': return Array.isArray(v) && v.every((a) => isObj(a) && typeof a.text === 'string' && typeof a.id === 'string');
    case 'quiz': return isObj(v) && Number.isInteger(v.c) && v.c >= 0 && v.c < s.options.length;
    case 'label': { const k = s.labels.length; return Array.isArray(v) && v.length === k && v.every((x) => Number.isInteger(x) && x >= 0 && x < k); }
    case 'ask': return isAsk(v);
    case 'rank': { const k = s.options.length; return Array.isArray(v) && v.length === k && v.every((x) => Number.isInteger(x) && x >= 0 && x < k) && new Set(v).size === k; }
    case 'order': case 'match': { const k = (s.items || s.pairs).length; return Array.isArray(v) && v.length === k && v.every((x) => Number.isInteger(x) && x >= 0 && x < k); }
    case 'short': return typeof v === 'string' && v.length > 0;
    case 'puzzle': return Array.isArray(v) && v.length === s.words.length && v.every((x) => x === null || typeof x === 'string');
    case 'task': return v === true;
    case 'gap': return Array.isArray(v) && v.length === gapAlts(s.text).length && v.every((x) => x === null || typeof x === 'string');
    case 'lab': { const l = labList(v); return l.length > 0 && l.length <= 4 && l.some(Boolean) && l.every((x) => x === null || (isObj(x) && typeof x.id === 'string' && typeof x.head === 'string' && !!labSettings(s, x.L))); }
    default: return false;
  }
}

// Nur gültige Antworten einer Folie übernehmen
function cleanSubs(s, per) {
  const clean = {};
  if (isObj(per)) for (const [cid, v] of Object.entries(per)) if (okCid(cid) && shapeOk(s, v)) clean[cid] = v;
  return clean;
}

// Auswertungen eines gespeicherten Stands ohne laufende Präsentation (für den PDF-Export „Mit Ergebnissen“).
// Folien, die seit dem Stand inhaltlich geändert wurden, bleiben ohne Ergebnis; Quizfragen gelten als aufgelöst.
// Die Rangliste fehlt, weil Spitznamen in keinem Stand gespeichert werden.
export function stateAggs(lesson, d, { extraWords = [] } = {}) {
  const subs = isObj(d && d.subs) ? d.subs : {}, fps = isObj(d && d.fingerprints) ? d.fingerprints : {}, metas = isObj(d && d.meta) ? d.meta : {};
  const aggs = {}, changed = [], cids = new Set(), now = Date.now();
  for (const s of lesson.slides) {
    const def = TYPES[s.type];
    if (!def.aggregate || s.type === 'leaderboard' || !isObj(subs[s.id])) continue;
    if (fps[s.id] && fps[s.id] !== fingerprint(s)) { changed.push(s.id); continue; }
    const clean = cleanSubs(s, subs[s.id]);
    if (!Object.keys(clean).length) continue;
    Object.keys(clean).forEach((c) => cids.add(c));
    const meta = { ...(isObj(metas[s.id]) ? metas[s.id] : {}), ...(s.type === 'quiz' ? { phase: 'revealed' } : {}) };
    aggs[s.id] = def.aggregate(s, clean, { meta, now, extraWords });
  }
  return { aggs, online: cids.size, changed, name: String((d && d.name) || 'Stand').slice(0, 60), savedAt: String((d && d.savedAt) || '') };
}

export function createRooms({ io, store, extraWords = () => [], maxChanges = () => 2, onHost = null }) {
  let room = null;
  const sockS = () => io.sockets.adapter.rooms.get('s') || new Set();
  const online = () => (room && room.board ? 0 : sockS().size);
  // Zwischenfrage: eine flüchtige Umfrage, die die Lehrkraft von der Fernbedienung aus stellt. Sie steht nie in der Lektion
  // und nie in einem gespeicherten Stand; ihre Stimmen liegen bis zum Beenden unter der Kennung „_q…“ in room.subs.
  const QUICK = {
    yesno: { options: ['Ja', 'Nein'] },
    yesmaybe: { options: ['Ja', 'Teilweise', 'Nein'] },
    scale5: { options: ['1', '2', '3', '4', '5'], hint: '1 = gar nicht · 5 = sehr', scale: true },
  };
  const isQuickId = (id) => typeof id === 'string' && id.startsWith('_q');
  const slideOf = (id) => room && (room.quick && room.quick.slide.id === id ? room.quick.slide : room.lesson.slides.find((s) => s.id === id));
  const groupOf = (cid, sid) => (((room.order[cid] ?? 0) + parseInt(hash(sid), 36)) % 2 ? 'b' : 'a');
  const toHost = (ev, d) => { io.to('h').emit(ev, d); if (onHost) onHost(ev, d); }; // onHost: die Fernbedienung erfährt, dass sich etwas geändert hat

  // ---------- Tafelmodus (ohne Geräte) ----------
  // room.board = { teams: [Name …], turn, seq }. Eingaben kommen von der Lehrkraft-Seite und werden als anonyme, virtuelle
  // Teilnehmer gezählt: „tafel-0“ (gemeinsam gelöste Aufgaben), „team-1…4“ (Quiz), „hand-…“ (Handzeichen), „wort-…“ (Begriffe, Antworten).
  // Namen von Kindern kommen hier nie an – nur Teamnamen.
  const teamCid = (i) => `team-${i + 1}`;
  const BOARD_CID = 'tafel-0';
  const cleanTeam = (v) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  function seedTeams() { if (room && room.board) room.board.teams.forEach((t, i) => { room.nicks[teamCid(i)] = t; }); }
  const boardState = () => (room && room.board ? { teams: room.board.teams, turn: room.board.turn } : null);
  const pushBoard = () => toHost('board', boardState());

  // ---------- Spitznamen & Rangliste ----------
  // Spitznamen wählen die Kinder selbst (beim Beitritt, wenn die Lektion ein Quiz enthält). Ohne Namen steht „Gast“ in der Rangliste.
  const nickOf = (cid) => room.nicks[cid] || '';
  const hasQuiz = () => room.lesson.slides.some((s) => NAMED_TYPES.includes(s.type));
  function ranking() {
    const tot = {};
    if (room.board) room.board.teams.forEach((t, i) => { tot[teamCid(i)] = 0; }); // Tafelmodus: alle Teams, auch ohne Punkte
    for (const s of room.lesson.slides) if (s.type === 'quiz') for (const [cid, sub] of Object.entries(room.subs[s.id] || {})) tot[cid] = (tot[cid] || 0) + (sub.p || 0);
    const list = Object.entries(tot).map(([cid, total]) => ({ cid, total, nick: nickOf(cid) || 'Gast' })).sort((a, b) => b.total - a.total || a.nick.localeCompare(b.nick, 'de'));
    let rank = 0, prev = null;
    list.forEach((x, i) => { if (x.total !== prev) { rank = i + 1; prev = x.total; } x.rank = rank; });
    return list;
  }

  // ---------- Auswertungen & Schülersicht ----------
  function aggOf(s) {
    const def = TYPES[s.type];
    if (!def.aggregate) return null;
    return def.aggregate(s, room.subs[s.id] || {}, { meta: room.meta[s.id] || {}, now: Date.now(), extraWords: extraWords(), ranking: s.type === 'leaderboard' ? ranking().map(({ cid, ...x }) => x) : undefined });
  }
  // Grafik für Geräte: eigene Bilder als Adresse (werden einzeln geladen und zwischengespeichert)
  const graphicFor = (s) => (s.graphic ? { ...s.graphic, src: s.graphic.src.startsWith('media:') ? `/media/${room.lesson.id}/${s.graphic.src.slice(6)}` : s.graphic.src } : null);
  // Übersetzungen einer Sprache – nur eigene Schlüssel der Lektion (ein Gerät könnte „constructor“ o. Ä. als Sprache schicken)
  const dictOf = (code) => { const all = room && room.lesson.i18n; const e = typeof code === 'string' && code && isObj(all) && Object.hasOwn(all, code) ? all[code] : null; return isObj(e) && isObj(e.map) ? e : null; };
  function payloadFor(cid) {
    const sid = room.sync ? room.slideId : room.pos[cid] || room.slideId;
    // Läuft eine Zwischenfrage, bekommen sie alle Geräte – Position, Abschnitt und Zähler bleiben die der eigentlichen Folie
    const at = slideOf(sid) || room.lesson.slides[0], q = room.quick;
    const s = q ? q.slide : at;
    const def = TYPES[s.type], sec = sectionOf(room.lesson, at);
    const ctx = { cid, group: groupOf(cid, s.id), mine: room.subs[s.id]?.[cid], meta: room.meta[s.id], now: Date.now() };
    const lock = lockOf(s, cid);
    if (def.shared) ctx.agg = aggOf(s); // Fragen der Klasse: die Geräte sehen die freigegebenen Fragen der anderen
    // Folien ohne Aufgabe bleiben am Beamer, außer die Lektion zeigt sie ausdrücklich auch auf den Geräten
    // Ausnahme: Geräte mit gewählter Sprache (Übersetzung oder Einfache Sprache) bekommen auch diese Folien – gerade Infotexte brauchen die Hilfe
    const lang = room.lang && room.lang[cid], dict = dictOf(lang);
    const hidden = !q && room.sync && !!def.passive && !room.lesson.studentSlides && !dict;
    if (s.type === 'leaderboard') {
      const r = ranking(), me = r.find((x) => x.cid === cid);
      ctx.me = { rank: me ? me.rank : null, total: me ? me.total : 0, nick: nickOf(cid), players: r.length };
    }
    const payload = { id: s.id, type: s.type, ...(q ? { quick: true } : {}), index: room.lesson.slides.indexOf(at), total: room.lesson.slides.length, hostIndex: room.lesson.slides.findIndex((x) => x.id === room.slideId),
      sync: room.sync, section: { name: sec.name, color: sec.color, icon: sec.icon }, theme: room.lesson.theme || 'standard', hidden, graphic: hidden ? null : graphicFor(s), ...(lock ? { lock } : {}), data: !hidden && def.toStudent ? def.toStudent(s, ctx) : { title: s.title } };
    // Übersetzungshilfe: hat das Gerät eine Sprache gewählt, kommen die Übersetzungen der Texte dieser Folie mit –
    // nur zu Texten, die das Gerät ohnehin bekommt
    if (dict && !hidden) { const map = trFor(dict.map, [payload.data, UI_STRINGS]); if (Object.keys(map).length) payload.tr = { lang, map, ...(lang === SIMPLE ? { replace: true } : {}) }; }
    return payload;
  }
  const studentSockets = () => [...sockS()].map((id) => io.sockets.sockets.get(id)).filter((so) => so && so.data.cid);
  // je Gerät abgesichert: Ein Fehler bei einem Gerät darf die Folie für die anderen nicht aufhalten
  const pushStudent = (so) => { try { so.emit('slide', payloadFor(so.data.cid)); } catch (e) { console.error('Folie für ein Gerät', e); } };
  const pushAll = () => studentSockets().forEach(pushStudent);
  const pushOnSlide = (sid) => studentSockets().forEach((so) => { if ((room.sync ? room.slideId : room.pos[so.data.cid] || room.slideId) === sid) pushStudent(so); });
  function pushAgg(s) {
    toHost('agg', { slideId: s.id, data: aggOf(s) });
    if (s.type === 'quiz') room.lesson.slides.filter((x) => x.type === 'leaderboard').forEach((x) => { toHost('agg', { slideId: x.id, data: aggOf(x) }); pushOnSlide(x.id); });
  }
  // Sperre gegen ständiges Umstimmen: je Folie und Gerät zählt der Server die Änderungen (room.chg). Ist die Grenze
  // erreicht, bleibt die letzte Antwort gezählt und lässt sich bei dieser Aufgabe nicht mehr ändern. −1 = unbegrenzt.
  const limit = () => { const n = maxChanges(); return Number.isInteger(n) && n >= 0 ? n : -1; };
  const canChange = (s) => !!TYPES[s.type].changes && !(s.type === 'open' && s.maxAnswers > 1);
  function lockOf(s, cid) {
    const max = limit();
    if (max < 0 || !canChange(s) || room.subs[s.id]?.[cid] == null) return null;
    const left = Math.max(0, max - (room.chg[s.id]?.[cid] || 0));
    return { left, max, locked: left === 0 };
  }
  // Für die Lehrkraft nur die Anzahl der Geräte, die ihre Änderungen aufgebraucht haben – ohne Zuordnung
  const lockedOn = (sid) => { const max = limit(); return max > 0 ? Object.entries(room.chg[sid] || {}).filter(([cid, n]) => n >= max && room.subs[sid]?.[cid] != null).length : 0; };
  const pushLocked = () => toHost('locked', { slideId: room.slideId, n: lockedOn(room.slideId) });
  // Anwesenheit: nur die Anzahl der Geräte, die Plenum gerade nicht im Vordergrund haben – ohne Zuordnung
  const away = () => studentSockets().filter((so) => so.data.away).length;
  const pushAway = () => toHost('away', away());
  const players = () => Object.keys(room.nicks).filter((c) => room.cids.has(c)).map((cid) => ({ cid, nick: room.nicks[cid] }));

  const quickState = () => (room && room.quick ? { id: room.quick.slide.id, kind: room.quick.kind, scale: !!QUICK[room.quick.kind].scale, show: room.quick.show, slide: room.quick.slide, agg: aggOf(room.quick.slide) } : null);
  // Beenden: Stimmen verwerfen; die Geräte bekommen wieder ihre Folie (push = false, wenn der Aufrufer ohnehin alle neu versorgt)
  function endQuick(push = true) {
    if (!room || !room.quick) return false;
    const id = room.quick.slide.id;
    delete room.subs[id]; delete room.meta[id]; delete room.chg[id];
    room.quick = null;
    toHost('quick', null);
    if (push) pushAll();
    return true;
  }
  function hostState() {
    if (!room) return { presenting: false };
    const aggs = {};
    for (const s of room.lesson.slides) { const a = aggOf(s); if (a) aggs[s.id] = a; }
    return { presenting: true, lesson: room.lesson, slideId: room.slideId, sync: room.sync, aggs, online: online(), away: away(), locked: lockedOn(room.slideId), slot: room.slot, changed: room.changed, freeNicks: room.freeNicks, players: players(), board: boardState(), quick: quickState() };
  }

  // ---------- Stände (automatisch und benannt) ----------
  function snapshot(name) {
    const meta = {};
    for (const [k, m] of Object.entries(room.meta)) {
      if (isQuickId(k)) continue;
      meta[k] = { ...m };
      if (m.phase === 'ready' || m.phase === 'running') { meta[k].phase = 'closed'; meta[k].endsAt = Math.min(m.endsAt, Date.now()); }
    }
    const fps = { ...room.orphanFps };
    for (const s of room.lesson.slides) if (room.subs[s.id]) fps[s.id] = fingerprint(s);
    return { version: 1, lessonId: room.lesson.id, name, board: !!room.board, savedAt: new Date().toISOString(), slideId: room.slideId, sync: room.sync, subs: { ...room.orphans, ...realSubs() }, meta, order: room.order, fingerprints: fps };
  }
  const realSubs = () => Object.fromEntries(Object.entries(room.subs).filter(([k]) => !isQuickId(k))); // ohne Zwischenfrage
  const isEmpty = () => !Object.keys(realSubs()).length && room.slideId === room.lesson.slides[0].id;
  function saveNow() {
    if (!room) return;
    clearTimeout(room.saveTimer); room.saveTimer = null;
    if (!room.slot && isEmpty()) return;
    const id = room.slot ? room.slot.id : '_auto';
    try { store.saveState(room.lesson.id, id, snapshot(room.slot ? room.slot.name : 'Letzte Sitzung (automatisch)')); } catch (e) { console.error('Speichern fehlgeschlagen:', e.message); return; }
    if (id === '_auto') room.autoSaved = true;
    toHost('saved', { at: Date.now(), slot: room.slot });
  }
  function dirty() { const R = room; clearTimeout(R.saveTimer); R.saveTimer = setTimeout(() => { if (room === R) saveNow(); }, 1500); }
  const flush = () => { if (room && room.saveTimer) saveNow(); };

  // Stände gehören zu ihrem Modus: Im Tafelmodus zählen virtuelle Teilnehmer (Teams, Handzeichen), mit Geräten die Geräte – gemischt ergäbe das falsche Ergebnisse
  function readState(stateId) { const d = store.loadState(room.lesson.id, stateId); return d && stateIsBoard(d) === !!room.board ? d : null; }
  function loadState(stateId, d = readState(stateId)) {
    if (!d) return false;
    const subs = isObj(d.subs) ? d.subs : {}, fps = isObj(d.fingerprints) ? d.fingerprints : {};
    Object.assign(room, { subs: {}, meta: {}, chg: {}, orphans: {}, orphanFps: {}, changed: [] });
    for (const [sid, per] of Object.entries(subs)) {
      if (!isObj(per)) continue;
      const s = slideOf(sid);
      if (!s) { room.orphans[sid] = per; if (fps[sid]) room.orphanFps[sid] = fps[sid]; continue; } // Folie gelöscht: im Stand behalten
      room.subs[sid] = cleanSubs(s, per);
      if (fps[sid] && fps[sid] !== fingerprint(s)) room.changed.push(sid);
    }
    if (isObj(d.meta)) for (const [sid, m] of Object.entries(d.meta)) if (slideOf(sid) && isObj(m)) { const mm = { ...m }; for (const k of ['hidden', 'approved']) if (k in mm && !Array.isArray(mm[k])) delete mm[k]; room.meta[sid] = mm; }
    room.order = {};
    if (isObj(d.order)) for (const [cid, n] of Object.entries(d.order)) if (okCid(cid) && Number.isInteger(n) && n >= 0) room.order[cid] = n;
    room.nextIdx = Object.values(room.order).reduce((m, n) => Math.max(m, n + 1), 0);
    room.slideId = slideOf(d.slideId) ? d.slideId : room.lesson.slides[0].id;
    room.sync = d.sync !== false;
    room.slot = stateId === '_auto' ? null : { id: stateId, name: String(d.name || stateId).slice(0, 40) };
    return true;
  }
  function stopTimers() { if (room) Object.values(room.timers).forEach((t) => { clearTimeout(t.a); clearTimeout(t.b); }); }
  function attachConnected() {
    for (const so of studentSockets()) {
      room.cids.add(so.data.cid);
      if (!(so.data.cid in room.order)) room.order[so.data.cid] = room.nextIdx++;
    }
  }

  const api = {
    get room() { return room; },
    online, hostState, flush, PROTO,

    present(lessonId, stateId, board) {
      const lesson = store.get(lessonId);
      if (!lesson || !lesson.slides.length) return { error: 'Lektion nicht gefunden oder leer' };
      if (room) { flush(); stopTimers(); }
      room = { lesson, slideId: lesson.slides[0].id, sync: true, subs: {}, meta: {}, chg: {}, cids: new Set(), order: {}, nextIdx: 0, nicks: {}, pos: {},
        slot: null, changed: [], orphans: {}, orphanFps: {}, timers: {}, saveTimer: null, autoSaved: false,
        board: board ? { teams: [...new Set((Array.isArray(board.teams) ? board.teams : []).map(cleanTeam).filter(Boolean))].slice(0, 4), turn: 0, seq: 0 } : null };
      if (stateId && /^[\w-]{1,40}$/.test(String(stateId))) loadState(String(stateId));
      if (room.board) { seedTeams(); for (const so of studentSockets()) { so.leave('s'); so.join('w'); } } // im Tafelmodus sind keine Geräte dabei
      else attachConnected();
      io.to('w').emit('start');
      io.to('s').emit('lesson', { outline: outline(lesson), title: lesson.title, theme: lesson.theme || 'standard', langs: lessonLangs(lesson) });
      pushAll();
      toHost('room');
      return hostState();
    },
    stop() {
      if (!room) return;
      flush(); stopTimers();
      room = null;
      toHost('room');
      io.to('s').emit('stopped');
      for (const so of studentSockets()) { so.leave('s'); so.join('w'); }
    },
    setSlide(sid) {
      if (!room || isQuickId(sid) || !slideOf(sid)) return;
      const hadQuick = endQuick(false); // Weiterblättern beendet eine Zwischenfrage
      room.slideId = sid; dirty();
      toHost('slideChanged', { slideId: sid });
      pushLocked();
      if (room.sync) pushAll(); else { studentSockets().forEach((so) => so.emit('hostSlide', room.lesson.slides.findIndex((x) => x.id === sid))); if (hadQuick) pushAll(); }
    },
    // ---------- Zwischenfrage ----------
    quickStart(kind) {
      if (!room || !Object.hasOwn(QUICK, kind)) return { ok: false };
      endQuick(false);
      const q = QUICK[kind];
      room.qseq = (room.qseq || 0) + 1;
      room.quick = { kind, show: false, slide: { id: `_q${room.qseq}`, type: 'poll', title: 'Zwischenfrage', options: q.options.slice(), ...(q.hint ? { hint: q.hint } : {}) } };
      toHost('quick', quickState());
      pushAll();
      return { ok: true };
    },
    quickShow(on) { if (!room || !room.quick) return { ok: false }; room.quick.show = !!on; toHost('quick', quickState()); return { ok: true }; },
    quickStop() { return { ok: endQuick() }; },
    setSync(on) { if (!room) return; room.sync = !!on; dirty(); toHost('syncChanged', { sync: room.sync }); pushAll(); },
    reset(sid) {
      const s = slideOf(sid);
      if (!s) return;
      if (room.timers[sid]) { clearTimeout(room.timers[sid].a); clearTimeout(room.timers[sid].b); }
      delete room.subs[sid]; delete room.meta[sid]; delete room.chg[sid];
      room.changed = room.changed.filter((x) => x !== sid);
      dirty(); pushAgg(s); pushOnSlide(sid); pushLocked();
    },
    quiz(sid, action) {
      const s = slideOf(sid);
      if (!s || s.type !== 'quiz') return;
      const R = room, t = room.timers[sid] || (room.timers[sid] = {}), now = Date.now();
      const change = () => { if (room !== R) return; dirty(); pushAgg(s); pushOnSlide(sid); };
      clearTimeout(t.a); clearTimeout(t.b);
      const m = room.meta[sid];
      if (action === 'start') {
        delete room.subs[sid];
        const startedAt = now + QUIZ_READY_MS, endsAt = startedAt + s.time * 1000;
        room.meta[sid] = { phase: 'ready', startedAt, endsAt };
        t.a = setTimeout(() => { if (room === R && R.meta[sid]) { R.meta[sid].phase = 'running'; change(); } }, QUIZ_READY_MS);
        t.b = setTimeout(() => { if (room === R && R.meta[sid]) { R.meta[sid].phase = 'closed'; change(); } }, QUIZ_READY_MS + s.time * 1000);
      } else if (action === 'stop' && m && (m.phase === 'ready' || m.phase === 'running')) { m.phase = 'closed'; m.endsAt = Math.min(m.endsAt, now); }
      else if (action === 'reveal' && m && m.phase !== 'idle') { m.phase = 'revealed'; if (m.endsAt > now) m.endsAt = now; }
      else if (action === 'reset') { delete room.subs[sid]; delete room.meta[sid]; }
      change();
    },
    // ---------- Fernbedienung ----------
    // Verkleinerter Stand für das Smartphone der Lehrkraft: Folientitel, Notizen und Zahlen der aktuellen Folie; für die Freigabe
    // die Antworten von Wortwolke und offenen Fragen. Keine Spitznamen, keine Kennungen von Geräten, keine Inhalte anderer Folien.
    remoteState() {
      if (!room) return { presenting: false };
      const s = slideOf(room.slideId) || room.lesson.slides[0], def = TYPES[s.type], a = aggOf(s);
      const cur = { id: s.id, type: s.type, label: def.label, title: s.title, notes: s.notes || '', self: !!(def.selfCheck && def.live), done: a && def.accept && s.type !== 'quiz' ? (a.done ?? a.n ?? a.students ?? 0) : null };
      if (s.type === 'quiz') cur.quiz = { phase: (a && a.phase) || 'idle', n: (a && a.n) || 0 };
      if (s.type === 'wordcloud' && a) cur.mod = (a.words || []).map((w) => ({ key: w.key, text: w.text, n: w.n, visible: !!w.visible, flagged: !!w.flagged }));
      if (s.type === 'lab' && a) cur.mod = (a.items || []).map((x) => ({ key: x.id, text: `Diagramm ${x.no}${x.head ? `: ${x.head}` : ''}`, n: 1, visible: !!x.visible, flagged: !!x.flagged }));
      if ((s.type === 'open' || s.type === 'ask') && a) cur.mod = (a.items || []).map((x) => ({ key: x.id, text: x.text, n: 1, visible: !!x.visible, flagged: !!x.flagged }));
      // Was sich auf dieser Folie steuern lässt – nur Inhalte der Lektion und Zahlen, nie Namen oder Kennungen
      if (s.type === 'video') { const k = videoInfo(s.url, s.start, s.end).kind; if (k === 'youtube' || k === 'file') cur.video = k; }
      if (s.type === 'web' && s.embed && webInfo(s.url)) cur.web = true;
      if (s.type === 'task' || s.type === 'web') { const t = (room.meta[s.id] || {}).timer; cur.timer = { min: Math.max(1, Math.min(90, s.minutes || 5)), left: t ? Math.max(0, t.endsAt - Date.now()) : null }; }
      if (s.type === 'gap' && !room.board) cur.gaps = gapAlts(s.text).length;
      if (s.type === 'poll') {
        cur.poll = { multi: !!s.multi, split: !!s.splitA, cmp: !!s.compareValues, n: (a && a.n) || 0 };
        if (room.board) { const arr = (c) => s.options.map((_, i) => (c || {})[i] || 0); cur.count = { options: s.options, groups: s.splitA ? [['a', s.splitLabelA || 'Frage A', arr(a && a.A && a.A.counts)], ['b', s.splitLabelB || 'Frage B', arr(a && a.B && a.B.counts)]] : [['a', '', arr(a && a.counts)]] }; }
      }
      if (s.type === 'scale' && room.board) cur.scale = { statements: s.statements, steps: s.steps, min: s.minLabel || '', max: s.maxLabel || '', counts: s.statements.map((_, i) => Array.from({ length: s.steps }, (_, k) => ((((a && a.items) || [])[i] || {}).counts || {})[k + 1] || 0)) };
      if (room.board && ['wordcloud', 'open', 'ask'].includes(s.type)) cur.add = { max: s.type === 'wordcloud' ? 25 : s.maxLength || 200, what: s.type === 'wordcloud' ? 'Begriff' : s.type === 'ask' ? 'Frage' : 'Antwort' };
      cur.reset = !!def.accept;
      cur.view = room.hostView && room.hostView.slideId === s.id ? room.hostView : {};
      const hv = room.hostView || {};
      // Zwischenfrage: nur Zahlen je Antwort
      let quick = null;
      if (room.quick) {
        const q = room.quick, qa = aggOf(q.slide) || { counts: {}, n: 0 }, counts = q.slide.options.map((_, i) => qa.counts[i] || 0), n = qa.n || 0;
        quick = { id: q.slide.id, kind: q.kind, options: q.slide.options, counts, n, show: q.show, mean: QUICK[q.kind].scale && n ? Math.round((counts.reduce((t, c, i) => t + c * (i + 1), 0) / n) * 10) / 10 : null };
      }
      return { presenting: true, title: room.lesson.title, board: !!room.board, teams: room.board ? room.board.teams : [], turn: room.board ? room.board.turn : 0, sync: room.sync, online: online(), slot: room.slot ? room.slot.name : '', full: !!hv.full, join: !!hv.join, wheel: !!hv.wheel, quick,
        index: room.lesson.slides.indexOf(s), slides: room.lesson.slides.map((x) => ({ id: x.id, title: x.title })), cur };
    },
    // Das Präsentationsfenster meldet, was es gerade zeigt (Video läuft, Diagrammart, Vollbild …) – flüchtig, nur für die Knöpfe der Fernbedienung
    setHostView(v) {
      if (!room || !isObj(v) || !slideOf(v.slideId)) return false;
      const out = { slideId: v.slideId };
      for (const k of ['play', 'paused', 'muted', 'show', 'pct', 'cmp', 'cut', 'reveal', 'gapAll', 'join', 'full', 'wheel', 'bresult', 'sol', 'eval']) if (typeof v[k] === 'boolean') out[k] = v[k];
      for (const k of ['gaps', 'bidx']) if (Number.isInteger(v[k]) && v[k] >= 0 && v[k] < 1000) out[k] = v[k];
      if (['bar', 'hbar', 'pie'].includes(v.chart)) out.chart = v.chart;
      const same = JSON.stringify(out) === JSON.stringify(room.hostView || null);
      room.hostView = out;
      return !same;
    },
    remoteSlide(v) {
      if (!room) return;
      const L = room.lesson.slides, i = L.findIndex((x) => x.id === room.slideId), t = v === 'next' ? L[i + 1] : v === 'prev' ? L[i - 1] : L.find((x) => x.id === v);
      if (t) api.setSlide(t.id);
    },
    // Timer von Arbeitsauftrag und Website: starten (Dauer der Folie), eine Minute verlängern, beenden – läuft am Beamer und auf den Geräten
    timer(sid, action) {
      const s = slideOf(sid);
      if (!room || !s || !['task', 'web'].includes(s.type)) return;
      const m = room.meta[sid] || (room.meta[sid] = {}), now = Date.now(), min = Math.max(1, Math.min(90, s.minutes || 5));
      if (action === 'start') m.timer = { endsAt: now + min * 60000, total: min * 60000 };
      else if (action === 'add' && m.timer) { m.timer.endsAt = Math.max(m.timer.endsAt, now) + 60000; m.timer.total = Math.min(120 * 60000, m.timer.total + 60000); }
      else if (action === 'stop') delete m.timer;
      else return;
      dirty(); pushAgg(s); pushOnSlide(sid);
    },
    moderate(sid, action, key) {
      const s = slideOf(sid);
      if (!s || !['wordcloud', 'open', 'ask', 'lab'].includes(s.type)) return;
      const m = room.meta[sid] || (room.meta[sid] = {});
      m.hidden = m.hidden || []; m.approved = m.approved || [];
      const rm = (arr, k) => { const i = arr.indexOf(k); if (i >= 0) arr.splice(i, 1); };
      const k = String(key || '').slice(0, 60);
      if (action === 'hide') { rm(m.approved, k); if (!m.hidden.includes(k)) m.hidden.push(k); }
      else if (action === 'show') { rm(m.hidden, k); if (!m.approved.includes(k)) m.approved.push(k); }
      else if (action === 'showAll') m.showAll = true;
      else if (action === 'hideAll') { m.showAll = false; m.approved = []; }
      dirty(); pushAgg(s);
      if (TYPES[s.type].shared) pushOnSlide(sid); // freigegebene Fragen erscheinen auf den Geräten
    },
    setNick(cid, name, byHost) {
      if (!room || !okCid(cid)) return { ok: false };
      if (!byHost && (room.board || !room.cids.has(cid))) return { ok: false }; // nur Geräte, die dabei sind – im Tafelmodus gibt es keine
      if (name == null) { if (!byHost) return { ok: false }; delete room.nicks[cid]; } // die Lehrkraft entfernt den Namen → das Kind wählt einen neuen
      else {
        name = String(name).replace(/\s+/g, ' ').trim().slice(0, 16);
        if (name.length < 2) return { ok: false, error: 'Mindestens 2 Zeichen.' };
        if (isFlagged(name, extraWords())) return { ok: false, error: 'Dieser Name ist nicht erlaubt.' };
        if (Object.entries(room.nicks).some(([c, n]) => c !== cid && n.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'Diesen Namen gibt es schon.' };
        room.nicks[cid] = name;
      }
      room.lesson.slides.filter((x) => x.type === 'leaderboard').forEach((x) => { toHost('agg', { slideId: x.id, data: aggOf(x) }); pushOnSlide(x.id); });
      toHost('players', players());
      studentSockets().filter((so) => so.data.cid === cid).forEach((so) => so.emit('nick', room.nicks[cid] || ''));
      return { ok: true, nick: room.nicks[cid] || '' };
    },
    clearRanking() { if (!room) return; room.lesson.slides.filter((s) => s.type === 'quiz').forEach((s) => { delete room.subs[s.id]; delete room.meta[s.id]; }); /* die selbst gewählten Spitznamen bleiben – nur die Punkte werden gelöscht */ seedTeams(); if (room.board) { room.board.turn = 0; pushBoard(); } else attachConnected(); dirty(); room.lesson.slides.forEach((s) => { if (s.type === 'quiz' || s.type === 'leaderboard') { pushAgg(s); pushOnSlide(s.id); } }); toHost('players', players()); },

    // Stände
    listStates() { return room ? store.statesOf(room.lesson.id).filter((x) => !!x.board === !!room.board) : []; },
    saveAs(name) {
      if (!room) return { ok: false };
      name = String(name || '').trim().slice(0, 40);
      if (!/[a-z0-9äöüß]/i.test(name)) return { ok: false, error: 'Bitte einen Namen mit Buchstaben oder Ziffern eingeben.' };
      if (!room.slot && room.autoSaved) { store.deleteState(room.lesson.id, '_auto'); room.autoSaved = false; }
      // Stände von Geräten und Tafelmodus teilen sich einen Ordner, die Liste zeigt aber nur den eigenen Modus:
      // ein gleichnamiger Stand des anderen Modus darf nicht unbemerkt überschrieben werden
      let id = slug(name, 40);
      const other = store.loadState(room.lesson.id, id);
      if (other && stateIsBoard(other) !== !!room.board) id = `${slug(name, 32)}-${room.board ? 'tafel' : 'geraete'}`;
      room.slot = { id, name };
      saveNow();
      return { ok: true, slot: room.slot };
    },
    loadState(stateId) {
      if (!room || !/^[\w-]{1,40}$/.test(String(stateId))) return { ok: false };
      saveNow();
      const d = readState(stateId);
      if (!d) return { ok: false, error: 'Stand nicht gefunden' }; // erst prüfen, dann laufende Quiz-Uhren anhalten
      endQuick(false);
      stopTimers(); room.timers = {};
      loadState(stateId, d);
      attachConnected();
      pushAll();
      toHost('room');
      return { ok: true, ...hostState() };
    },
    deleteState(stateId) {
      if (!room || stateId === '_auto' || !/^[\w-]{1,40}$/.test(String(stateId))) return { ok: false };
      store.deleteState(room.lesson.id, stateId);
      if (room.slot && room.slot.id === stateId) room.slot = null;
      return { ok: true, slot: room.slot };
    },
    clearRoom() {
      if (!room) return { ok: false };
      endQuick(false);
      // Ohne benannten Stand würde die neue Sitzung die automatische Sicherung gleich wieder überschreiben: den bisherigen Stand eigens ablegen
      if (room.slot) saveNow();
      else {
        clearTimeout(room.saveTimer); room.saveTimer = null;
        if (!isEmpty()) { try { store.saveState(room.lesson.id, '_vorher', snapshot('Vor dem Neubeginn')); store.deleteState(room.lesson.id, '_auto'); } catch (e) { console.error('Speichern fehlgeschlagen:', e.message); } }
      }
      stopTimers();
      Object.assign(room, { slideId: room.lesson.slides[0].id, sync: true, subs: {}, meta: {}, chg: {}, orphans: {}, orphanFps: {}, changed: [], slot: null, autoSaved: false, pos: {}, timers: {} });
      pushAll();
      toHost('room');
      return { ok: true, ...hostState() };
    },
    // Lektion während der Präsentation geändert („Änderungen übernehmen“): Antworten geänderter Folien verwerfen
    applyLesson(lesson) {
      if (!room || lesson.id !== room.lesson.id || !Array.isArray(lesson.slides) || !lesson.slides.length) return { ok: false };
      endQuick(false);
      const oldFp = Object.fromEntries(room.lesson.slides.map((s) => [s.id, fingerprint(s)]));
      room.lesson = lesson;
      // auch Folien ohne Antworten: Eine aufgelöste Quizfrage darf nach einer Änderung nicht sofort die neue Lösung zeigen
      for (const sid of new Set([...Object.keys(room.subs), ...Object.keys(room.meta), ...Object.keys(room.chg)])) {
        const s = slideOf(sid);
        if (s && oldFp[sid] === fingerprint(s)) continue;
        if (room.timers[sid]) { clearTimeout(room.timers[sid].a); clearTimeout(room.timers[sid].b); delete room.timers[sid]; }
        delete room.subs[sid]; delete room.meta[sid]; delete room.chg[sid];
      }
      room.changed = room.changed.filter((sid) => slideOf(sid) && room.subs[sid]);
      if (!slideOf(room.slideId)) room.slideId = lesson.slides[0].id;
      dirty();
      io.to('s').emit('lesson', { outline: outline(lesson), title: lesson.title, theme: lesson.theme || 'standard', langs: lessonLangs(lesson) });
      pushAll();
      toHost('room');
      return { ok: true, ...hostState() };
    },

    // ---------- Klasse ----------
    join(socket, d) {
      if (!d || !okCid(d.cid) || VIRTUAL_CID.test(d.cid)) return { ok: false };
      if (d.proto !== PROTO) return { ok: false, reload: true };
      if (socket.data.cid && socket.data.cid !== d.cid) return { ok: false }; // eine Verbindung = ein Gerät (sonst ließen sich Plätze und Namen in Serie belegen)
      socket.data.cid = d.cid;
      if (!room) { socket.join('w'); return { ok: false, wait: true }; }
      if (room.board) { socket.join('w'); return { ok: false, board: true }; } // läuft an der Tafel, ohne Geräte
      // voll ist die Klasse, wenn so viele Geräte gerade verbunden sind – frühere Kennungen (neu geladen, Privatmodus) zählen nicht
      if (!room.cids.has(d.cid) && (new Set(studentSockets().map((so) => so.data.cid)).size >= MAX_CLIENTS || room.cids.size >= MAX_CLIENTS * 20)) return { ok: false, full: true };
      room.cids.add(d.cid);
      // gemerkte Sprache der Übersetzungshilfe (das Gerät schickt sie beim Beitreten mit)
      room.lang = room.lang || {};
      if (typeof d.lang === 'string' && d.lang && dictOf(d.lang)) room.lang[d.cid] = d.lang; else if (d.lang !== undefined) delete room.lang[d.cid];
      if (!(d.cid in room.order)) room.order[d.cid] = room.nextIdx++;
      socket.leave('w'); socket.join('s');
      toHost('online', online());
      pushAway();
      toHost('players', players());
      return { ok: true, title: room.lesson.title, theme: room.lesson.theme || 'standard', outline: outline(room.lesson), nick: nickOf(d.cid), needNick: hasQuiz() && !nickOf(d.cid), langs: lessonLangs(room.lesson), lang: room.lang[d.cid] || '', slide: payloadFor(d.cid) };
    },
    // Sprache der Übersetzungshilfe für dieses Gerät ('' = nur Deutsch); gilt, solange die Präsentation läuft
    setLang(socket, code) {
      const cid = socket.data.cid;
      if (!room || !cid || !room.cids.has(cid)) return { ok: false };
      const ok = !!dictOf(code);
      room.lang = room.lang || {};
      if (ok) room.lang[cid] = code; else delete room.lang[cid];
      pushStudent(socket);
      return { ok: true, lang: ok ? code : '' };
    },
    goto(socket, sid) { if (room && !room.quick && !room.sync && slideOf(sid) && socket.data.cid && room.cids.has(socket.data.cid)) { room.pos[socket.data.cid] = sid; pushStudent(socket); } },
    submit(socket, sid, data) {
      const cid = socket.data.cid, s = slideOf(sid);
      if (!room || room.board || !cid || !s || !room.cids.has(cid)) return { ok: false };
      // „Alle folgen“: keine Antworten auf Folien, die die Lehrkraft noch nicht gezeigt hat
      if (room.sync && room.lesson.slides.indexOf(s) > room.lesson.slides.findIndex((x) => x.id === room.slideId)) return { ok: false };
      const def = TYPES[s.type];
      if (!def.accept) return { ok: false };
      if (Object.keys(room.subs).length > 400 && !room.subs[sid]) return { ok: false };
      const prev = room.subs[sid]?.[cid];
      const v = def.accept(s, data, { cid, prev, group: groupOf(cid, sid), meta: room.meta[sid] || {}, now: Date.now(), newId: () => newId('a') });
      if (v == null) return { ok: false };
      // Änderung einer schon abgegebenen Antwort: zählen; ist die Grenze erreicht, ablehnen und dem Gerät die gezählte Antwort zeigen
      const max = limit(), isChange = max >= 0 && prev != null && canChange(s) && def.changes(prev, v, s);
      if (isChange) {
        const n = room.chg[sid]?.[cid] || 0;
        if (n >= max) { pushStudent(socket); return { ok: false, locked: true }; }
        (room.chg[sid] || (room.chg[sid] = {}))[cid] = n + 1;
      }
      (room.subs[sid] || (room.subs[sid] = {}))[cid] = v;
      dirty(); pushAgg(s);
      if (def.shared) pushOnSlide(sid);
      if (isChange && sid === room.slideId) pushLocked();
      if (s.type === 'quiz') return { ok: true };
      return { ok: true, lock: lockOf(s, cid), mine: s.type === 'open' ? v.map((a) => a.text) : s.type === 'poll' ? v.c : s.type === 'ask' ? true : v };
    },
    // Auswertung je Spitzname (Modus mit Geräten): nur Aufgaben mit richtig/falsch und Quizfragen, aus den Antworten der
    // laufenden Präsentation. Spitznamen stehen nur im Arbeitsspeicher – deshalb gibt es diese Übersicht nur, solange die Präsentation läuft.
    report() {
      if (!room || room.board) return { ok: false };
      const rows = [], guests = {}, name = (cid) => room.nicks[cid] || (guests[cid] || (guests[cid] = `Gast ${Object.keys(guests).length + 1}`));
      room.lesson.slides.forEach((s, idx) => {
        const subs = room.subs[s.id];
        if (!subs || !CHECK_TYPES.includes(s.type)) return;
        const base = { no: idx + 1, slide: s.title, kind: TYPES[s.type].label };
        for (const [cid, v] of Object.entries(subs)) {
          const child = name(cid), add = (task, answer, right) => rows.push({ ...base, child, task, answer, right: !!right });
          if (s.type === 'mc') add(s.question, (Array.isArray(v) ? v : [v]).map((i) => s.options[i].text).join(' · '), mcOk(s, v));
          else if (s.type === 'quiz') add(s.question, s.options[v.c].text, s.options[v.c].correct);
          else if (s.type === 'truefalse') { const lab = s.labels || ['Richtig', 'Falsch']; v.forEach((a, i) => { if (a !== null) add(s.items[i].text, lab[a ? 0 : 1], a === s.items[i].correct); }); }
          else if (s.type === 'sort') { let k = 0; s.categories.forEach((cat, ci) => cat.items.forEach((text) => { const a = v[k++]; if (a !== null && a !== undefined && s.categories[a]) add(text, s.categories[a].name, a === ci); })); }
          else if (s.type === 'order') v.forEach((x, i) => add(`Platz ${i + 1}`, s.items[x], x === i));
          else if (s.type === 'match') v.forEach((x, i) => add(s.pairs[i].left, s.pairs[x].right, x === i));
          else if (s.type === 'label') v.forEach((x, i) => add(`Punkt ${i + 1}`, s.labels[x].text, x === i));
          else if (s.type === 'short') add(s.question, v, shortOk(s, v));
          else if (s.type === 'puzzle') { const act = puzzleActive(s), ok = act.filter((i) => v[i] === puzzleWord(s.words[i].word)).length; add(s.variant === 'wordsearch' ? 'Wortsuche' : 'Kreuzworträtsel', `${ok} von ${act.length} Wörtern gefunden`, ok === act.length); }
          else if (s.type === 'gap') { const alts = gapAlts(s.text), ok = alts.filter((al, i) => typeof v[i] === 'string' && al.includes(v[i])).length; add('Lückentext', `${ok} von ${alts.length} Lücken richtig gefüllt`, ok === alts.length); }
        }
      });
      const students = [...new Set([...Object.values(room.nicks).filter((n, i, arr) => arr.indexOf(n) === i), ...Object.values(guests)])];
      return { ok: true, mode: 'devices', title: room.lesson.title, className: room.slot ? room.slot.name : '', date: new Date().toLocaleDateString('de-AT'), students, rows };
    },
    // ---------- Tafelmodus ----------
    // Aufgabe an der Tafel gelöst (Multiple Choice, Richtig/Falsch, Zuordnen, Arbeitsauftrag) oder Quizantwort des Teams, das dran ist
    boardAnswer(sid, data) {
      const s = slideOf(sid);
      if (!room || !room.board || !s) return { ok: false };
      const def = TYPES[s.type];
      if (!def.accept || ['poll', 'scale', 'wordcloud', 'open', 'ask'].includes(s.type)) return { ok: false };
      const isQuiz = s.type === 'quiz', teams = room.board.teams.length, turn = room.board.turn;
      const cid = isQuiz && teams ? teamCid(turn) : BOARD_CID;
      if (isQuiz && !teams) room.nicks[BOARD_CID] = 'Klasse';
      const prev = room.subs[sid]?.[cid];
      const v = def.accept(s, data, { cid, prev, group: 'a', meta: room.meta[sid] || {}, now: Date.now(), newId: () => newId('a') });
      if (v == null) return { ok: false };
      (room.subs[sid] || (room.subs[sid] = {}))[cid] = v;
      dirty();
      if (isQuiz) { // eine Antwort je Frage: Zeit anhalten, das nächste Team ist dran
        if (teams) room.board.turn = (turn + 1) % teams;
        api.quiz(sid, 'stop');
        pushBoard();
        return { ok: true, team: teams ? turn : -1, right: !!s.options[v.c].correct, points: v.p };
      }
      pushAgg(s);
      return { ok: true, mine: v };
    },
    // Handzeichen: gezählte Stimmen ersetzen die bisherigen (Umfrage: je Antwort, bei zwei Fragevarianten { a: […], b: […] }; Skala: je Aussage und Stufe)
    boardCounts(sid, counts) {
      const s = slideOf(sid);
      if (!room || !room.board || !s || !['poll', 'scale'].includes(s.type)) return { ok: false };
      const num = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, 99) : 0), subs = {};
      if (s.type === 'poll') {
        const groups = s.splitA ? [['a', isObj(counts) ? counts.a : null], ['b', isObj(counts) ? counts.b : null]] : [['a', counts]];
        for (const [g, list] of groups) (Array.isArray(list) ? list : []).slice(0, s.options.length).forEach((n, i) => { for (let k = 0; k < num(n); k++) subs[`hand-${g}-${i}-${k}`] = s.splitA ? { c: [i], g } : { c: [i] }; });
      } else {
        const rows = s.statements.map((_, i) => { const row = Array.isArray(counts) && Array.isArray(counts[i]) ? counts[i] : [], out = []; for (let st = 0; st < s.steps; st++) for (let k = 0; k < num(row[st]); k++) out.push(st + 1); return out; });
        const people = Math.max(0, ...rows.map((r) => r.length));
        for (let k = 0; k < people; k++) subs[`hand-s-${k}`] = rows.map((r) => (k < r.length ? r[k] : null));
      }
      if (Object.keys(subs).length) room.subs[sid] = subs; else delete room.subs[sid];
      dirty(); pushAgg(s);
      return { ok: true };
    },
    // Wortwolke und offene Antworten: jede Eingabe an der Tafel zählt als eigene Stimme
    boardAdd(sid, data) {
      const s = slideOf(sid);
      if (!room || !room.board || !s || !['wordcloud', 'open', 'ask'].includes(s.type)) return { ok: false };
      if (Object.keys(room.subs[sid] || {}).length >= 200) return { ok: false, error: 'Mehr Einträge sind nicht möglich.' };
      const cid = `wort-${++room.board.seq}-${newId('')}`.slice(0, 40);
      const v = TYPES[s.type].accept(s, data, { cid, prev: undefined, group: 'a', meta: room.meta[sid] || {}, now: Date.now(), newId: () => newId('a') });
      if (v == null) return { ok: false };
      (room.subs[sid] || (room.subs[sid] = {}))[cid] = v;
      // An der Tafel entsteht der Eintrag vor den Augen der Klasse – er braucht keine Freigabe mehr. Nur Filterwörter bleiben zurückgehalten.
      if (s.approval) {
        const m = room.meta[sid] || (room.meta[sid] = {});
        m.approved = m.approved || []; m.hidden = m.hidden || [];
        for (const x of (Array.isArray(v) ? v : v.q || [])) { const text = typeof x === 'string' ? x : x.text, key = typeof x === 'string' ? x.toLowerCase() : x.id; if (!isFlagged(text, extraWords()) && !m.approved.includes(key)) m.approved.push(key); }
      }
      dirty(); pushAgg(s);
      return { ok: true };
    },
    boardTeam(i) { if (!room || !room.board || !Number.isInteger(i) || i < 0 || i >= room.board.teams.length) return { ok: false }; room.board.turn = i; pushBoard(); return { ok: true }; },
    setAway(socket, on) {
      const v = on === true;
      if (!socket.data.cid || !!socket.data.away === v) return;
      socket.data.away = v;
      if (room) pushAway();
    },
    left() { if (room) { toHost('online', online()); pushAway(); } },
  };
  return api;
}
