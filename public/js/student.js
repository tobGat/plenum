// Schülerseite: verbindet sich ohne Code mit der laufenden Präsentation, zeigt nur die aktuelle Folie
import { io } from '/socket.io/socket.io.esm.min.js';
import { html, raw, delegate, toast } from './core/dom.js';
import { ic, logo } from './core/icons.js';
import { fit, autoFit } from './core/fit.js';
import { overlay, closeOv, initOverlay, prompt } from './core/overlay.js';
import { shead, colorOf, animWidths, resetSegs, applyTheme, themeCols, withGraphic, lookUp, stampTimer, tickTimers } from './core/parts.js';
import { CH, chartReset } from './charts.js';
import { RENDER } from './types/index.js';
import { applyTr } from './core/trview.js';

const PROTO = 1;
// Lektionen mit Aufgaben (richtig/falsch) oder Quiz: Das Kind wählt einen Spitznamen
const NAMED = ['mc', 'truefalse', 'sort', 'order', 'match', 'short', 'puzzle', 'gap', 'label', 'quiz', 'leaderboard'];
function cid() {
  let c;
  try { c = localStorage.getItem('plenum_cid'); if (!c) { const a = new Uint8Array(12); crypto.getRandomValues(a); c = 'c' + Array.from(a, (b) => (b % 36).toString(36)).join(''); localStorage.setItem('plenum_cid', c); } }
  catch { c = window._cid || (window._cid = 'c' + Math.random().toString(36).slice(2, 14) + Date.now().toString(36)); }
  return c;
}

const root = document.getElementById('root');
root.innerHTML = String(html`<div id="app" class="student"><header id="hd"><div class="brand">${raw(logo())}<span class="chap" id="hchap">Plenum</span></div><div class="secpill" id="hsec"></div><div class="hspace"></div><div id="hroom"></div><div id="hnum"></div></header>
  <div id="prog"><div id="pbar"></div></div><main id="content" tabindex="-1"></main>
  <nav id="nav" hidden><button class="nb" id="prev" data-action="prev">${ic('arrowl')}<span>Zurück</span></button><span class="navinfo" id="navinfo"></span><button class="nb" id="next" data-action="next"><span>Weiter</span>${ic('arrow')}</button></nav></div>`);
const $ = (id) => document.getElementById(id), content = $('content');
initOverlay();
autoFit(content);

const socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000, timeout: 8000 });
let P = null, outline = [], langs = [], lang = '', nick = '', joined = false, lastId = null, hostIndex = 0, waitTimer = null;
const local = {};
const loader = raw('<div class="loader"><i></i><i></i><i></i><i></i></div>');

let waitShown = false; // ein Warte- oder Verbindungshinweis steht gerade da
function waiting(title, text) { waitShown = true; nickOpen = false; overlay(html`${loader}<h2>${title}</h2><p class="ov-sub">${text}</p>`, { closable: false }); }

// Beitreten (auch erneut, z. B. nach einer Pause): Die Antwort des Servers bringt die aktuelle Folie und schließt Hinweise.
// Bleibt sie aus, hängt die Verbindung (Gerät war im Ruhezustand, WLAN gewechselt) → neu aufbauen statt warten.
let joinSeq = 0;
function join() {
  clearTimeout(waitTimer);
  if (!socket.connected) { socket.connect(); return; } // „connect“ ruft join erneut auf
  const seq = ++joinSeq, sentAt = Date.now();
  socket.timeout(6000).emit('join', { cid: cid(), proto: PROTO, lang: lang || savedLang() }, (err, r) => {
    if (seq !== joinSeq) return; // von einem neueren Versuch überholt
    if (err) { reconnect(); return; }
    r = r || {};
    if (r.reload) { location.reload(); return; }
    if (!r.ok) {
      joined = false;
      if (r.full || r.board) { // ab und zu nachsehen, ob sich das geändert hat
        if (r.full) waiting('Die Klasse ist voll', 'Es sind bereits sehr viele Geräte verbunden.');
        else waiting('Heute ohne Geräte', 'Diese Stunde läuft an der Tafel. Schau nach vorne – du brauchst dein Gerät gerade nicht.');
        waitTimer = setTimeout(join, 15000);
        return;
      }
      waiting('Gleich geht es los', 'Die Präsentation ist noch nicht gestartet. Diese Seite verbindet sich automatisch, sobald es losgeht.');
      waitTimer = setTimeout(join, 4000);
      return;
    }
    // Erneutes Beitreten ohne Änderung (z. B. beim Zurückkehren zur Seite): nichts neu zeichnen, damit Getipptes und offene Dialoge bleiben
    const same = joined && !waitShown && P && JSON.stringify(P) === JSON.stringify(r.slide);
    joined = true; outline = r.outline || []; nick = r.nick || ''; langs = r.langs || []; lang = r.lang || '';
    $('hchap').textContent = r.title || 'Plenum';
    if (waitShown) { waitShown = false; closeOv(); }
    // Wurde seit dem Absenden dieser Anfrage geantwortet (oder ist eine Antwort noch unterwegs), kennt r.slide sie noch nicht:
    // die eigene Eingabe behalten statt sie als „zurückgesetzt“ zu verwerfen
    if (!same) show(r.slide, pendingSubs > 0 || lastSubAt >= sentAt);
    awaySent = false; checkAway();
    if (r.needNick && !nickOpen) reuseNick(); // beim erneuten Beitreten (z. B. Rückkehr zur Seite) bleibt der offene Dialog samt Eingabe stehen
  });
}

// Spitzname fürs Quiz: Das Kind wählt ihn selbst (2–16 Zeichen, mit Wortfilter, jeder Name nur einmal).
// Ohne Namen geht es nicht weiter; die Lehrkraft kann ihn im Moderationsfenster ändern oder entfernen.
let nickOpen = false;
// Der gewählte Spitzname bleibt im Browser dieses Geräts gemerkt: Startet die Lehrkraft die Präsentation neu oder geht es mit dem
// nächsten Thema weiter, meldet das Gerät ihn von selbst wieder an. Nur wenn das nicht klappt (z. B. Name vergeben), wird gefragt.
const NICK_KEY = 'plenum_nick';
const savedNick = () => { try { return localStorage.getItem(NICK_KEY) || ''; } catch { return ''; } };
const saveNick = (n) => { try { if (n) localStorage.setItem(NICK_KEY, n); else localStorage.removeItem(NICK_KEY); } catch { /* kein Speicher */ } };
function reuseNick() {
  const old = savedNick();
  if (!old) return askNick();
  nickOpen = true; // währenddessen nicht doppelt fragen
  socket.timeout(5000).emit('nick', old, (err, r) => {
    nickOpen = false;
    if (!err && r && r.ok) { nick = r.nick; renderRoom(); return; }
    askNick(err ? '' : 'Dein bisheriger Spitzname geht hier nicht – bitte wähle einen neuen.', err ? old : '');
  });
}
function askNick(error = '', value = '') {
  nickOpen = true;
  const box = overlay(html`<div class="ov-ic">${ic('user')}</div><h2>Wähle einen Spitznamen</h2><p class="ov-sub">Er steht in der Rangliste, und deine Lehrerin oder dein Lehrer sieht damit, wie du die Aufgaben gelöst hast. Bitte nicht deinen vollen Namen verwenden.</p>
    <form class="saveform nickform"><input class="field" id="nickIn" value="${value}" maxlength="16" minlength="2" required autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="z. B. Blitz, Luna, Mathe-Fuchs" aria-label="Spitzname"><button class="btn primary">${ic('check')}Los geht’s</button></form>
    <p class="nickerr" role="alert">${error}</p>`, { closable: false });
  const inp = box.querySelector('#nickIn');
  inp.focus();
  box.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = inp.value.replace(/\s+/g, ' ').trim();
    if (n.length < 2) { box.querySelector('.nickerr').textContent = 'Mindestens 2 Zeichen.'; return; }
    socket.timeout(5000).emit('nick', n, (err, r) => {
      if (!err && r && r.ok) { nick = r.nick; saveNick(nick); nickOpen = false; closeOv(); renderRoom(); return; }
      box.querySelector('.nickerr').textContent = err ? 'Keine Verbindung – bitte nochmal versuchen.' : (r && r.error) || 'Dieser Name geht leider nicht.';
      inp.focus(); inp.select();
    });
  });
}

// Anwesenheit: meldet anonym, ob diese Seite gerade im Vordergrund ist – die Lehrkraft sieht nur die Anzahl.
// Kurzes Wegschalten (unter 2 s) zählt nicht. Die Testansicht am Computer der Lehrkraft meldet nichts.
const PRESENCE = !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) || /[?&]presence=1/.test(location.search);
let awaySent = false, awayTimer = null;
const isAway = () => document.hidden || !document.hasFocus();
function sendAway(v) { if (!PRESENCE || !joined || v === awaySent) return; awaySent = v; socket.emit('away', v); }
function checkAway() {
  clearTimeout(awayTimer);
  if (!isAway()) sendAway(false);
  else awayTimer = setTimeout(() => { if (isAway()) sendAway(true); }, 2000);
}
document.addEventListener('visibilitychange', checkAway);
['blur', 'focus', 'pageshow'].forEach((ev) => window.addEventListener(ev, checkAway));

let pendingSubs = 0, lastSubAt = 0; // Antworten, die noch auf die Bestätigung des Dienstes warten / Zeitpunkt der letzten Antwort
function show(p, keepLocal = false) {
  if (!p) return;
  stampTimer(p.data);
  const prevSame = P && P.id === p.id;
  const mineBefore = prevSame ? JSON.stringify((P.data && P.data.mine) ?? null) : '', lockNow = !!(p.lock && p.lock.locked);
  if (keepLocal && prevSame && p.data && p.data.mine == null && P.data && P.data.mine != null) p.data.mine = P.data.mine;
  P = p; hostIndex = p.hostIndex;
  const L = local[p.id] || (local[p.id] = {});
  // Lehrkraft hat zurückgesetzt oder das Quiz neu gestartet → eigene Eingaben verwerfen
  // … oder die Antwort ist fixiert (zu oft geändert) → die gezählte Antwort vom Server zeigen
  // … oder die Eingabe stammt aus einer früheren Runde (der Dienst kennt keine Antwort mehr)
  if (!keepLocal && ((p.data.mine == null && L._sub) || (prevSame && ((p.lock && p.lock.locked) || (p.type === 'quiz' && (p.data.phase === 'ready' || p.data.phase === 'idle')))))) for (const k in L) delete L[k];
  // Dieselbe Folie kommt noch einmal, ohne dass sich an der eigenen Abgabe etwas geändert hat („Alle folgen“ umgeschaltet,
  // Änderungen übernommen, Sprache gewechselt): Getipptes bleibt stehen
  if (prevSame && !lockNow && JSON.stringify(p.data.mine ?? null) === mineBefore) keepTyped = Date.now() + 1000;
  render(p.id !== lastId);
}

function render(fresh) {
  const p = P, R = RENDER[p.type], col = applyTheme($('app'), p.theme, colorOf(p.section.color));
  $('hsec').innerHTML = String(html`${ic(p.section.icon)}<span>${p.section.name}</span>`);
  $('hnum').innerHTML = `<b>${p.index + 1}</b> / ${p.total}`;
  $('pbar').style.width = `${((p.index + 1) / p.total) * 100}%`;
  renderRoom();
  const nav = $('nav'); nav.hidden = p.sync || !!p.quick; // während einer Zwischenfrage wird nicht geblättert
  if (!p.sync && !p.quick) { $('prev').disabled = p.index === 0; $('next').disabled = p.index >= outline.length - 1; $('navinfo').textContent = outline[p.index] ? outline[p.index].title : ''; }
  if (fresh) { chartReset(p.id); resetSegs(`${p.id}|`); }
  CH.ctx = p.id; CH.seq = 0;
  const sec = { ...col, name: p.section.name, icon: p.section.icon };
  let body;
  try { body = p.hidden ? lookUp() : R.student ? R.student(p.data, ctx()) : html`<div class="card">${p.data.title}</div>`; } catch (e) { console.error(e); body = html`<div class="warn">${ic('alert')}<span>Diese Folie konnte nicht angezeigt werden.</span></div>`; }
  const locked = !p.hidden && !!(p.lock && p.lock.locked);
  if (locked) body = html`${body}<div class="locknote anim" role="status">${ic('lock')}<span>${p.lock.max > 0 ? html`<b>Deine Antwort ist jetzt fixiert.</b> Du hast sie schon ${{ 1: 'einmal', 2: 'zweimal', 3: 'dreimal', 5: 'fünfmal' }[p.lock.max] || `${p.lock.max}-mal`} geändert. Bei der nächsten Aufgabe kannst du wieder mitmachen.` : html`<b>Deine Antwort ist gespeichert.</b> Sie lässt sich bei dieser Aufgabe nicht mehr ändern.`}</span></div>`;
  content.classList.toggle('locked', locked);
  content.classList.toggle('enter', !!fresh);
  // eingebettete Website nicht neu laden – außer die Sprache wurde gewechselt (dann müssen Auftrag und Schritte neu gezeichnet werden)
  const trSig = p.tr ? `${p.tr.lang}|${Object.keys(p.tr.map).length}` : '', trSame = trSig === lastTrSig;
  lastTrSig = trSig;
  if (!fresh && !p.hidden && trSame && R.keep && R.keep(content, p.data)) return;
  const typed = Date.now() < keepTyped; keepTyped = 0;
  const KEEP = typed ? 'textarea[name], input[name]:not([type=radio]):not([type=checkbox]):not([type=hidden])' : '[data-keepval][name]';
  const kept = fresh ? [] : [...content.querySelectorAll(KEEP)].map((el) => ({ n: el.name, v: el.value, f: document.activeElement === el, s: el.selectionStart }));
  content.innerHTML = String(withGraphic(p.type === 'title' || p.hidden ? '' : shead(p.data.title, sec), body, p.type === 'title' || p.type === 'label' ? null : p.graphic));
  kept.forEach((k) => { const el = [...content.querySelectorAll(KEEP)].find((x) => x.name === k.n); if (!el) return; el.value = k.v; if (k.f) { el.focus(); try { el.setSelectionRange(k.s, k.s); } catch { /* egal */ } } });
  if (fresh) { lastId = p.id; content.scrollTop = 0; }
  if (p.tr && !p.hidden) applyTr(content, p.tr.map, p.tr.lang, !!p.tr.replace); // Übersetzung klein unter dem deutschen Text
  fit(content);
  animWidths(content);
}
// ---------- Übersetzungshilfe: Sprache wählen (nur, wenn die Lektion Übersetzungen mitbringt) ----------
const LANG_KEY = 'plenum_lang';
const savedLang = () => { try { return localStorage.getItem(LANG_KEY) || ''; } catch { return ''; } };
const saveLang = (c) => { try { if (c) localStorage.setItem(LANG_KEY, c); else localStorage.removeItem(LANG_KEY); } catch { /* kein Speicher */ } };
let lastTrSig = '';
let keepTyped = 0; // bis zu diesem Zeitpunkt übersteht Getipptes das Neuzeichnen (Sprachwechsel mitten im Schreiben)
function setLang(code) {
  keepTyped = Date.now() + 5000;
  socket.timeout(5000).emit('lang', code, (err, r) => {
    if (err || !r || !r.ok) { toast('Das hat nicht geklappt – bitte nochmal versuchen.', 'err'); return; }
    lang = r.lang || ''; saveLang(lang); renderRoom();
  });
}
function pickLang() {
  const box = overlay(html`<div class="ov-ic">${ic('globe')}</div><h2>Sprache · Language</h2>
    <div class="langlist"><button class="btn${lang ? '' : ' primary'}" data-lang="">Deutsch</button>${langs.map((l) => html`<button class="btn${lang === l.code ? ' primary' : ''}" data-lang="${l.code}" lang="${l.code}" dir="auto">${l.own}</button>`)}</div>`);
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b) return; closeOv(); setLang(b.dataset.lang); });
}

function renderRoom() {
  const showNick = outline.some((o) => NAMED.includes(o.type));
  $('hroom').innerHTML = String(html`<span class="livebadge"><span class="pulse"></span>Verbunden</span>
    ${langs.length ? html`<button class="hbtn langbtn${lang ? ' on' : ''}" data-action="lang" title="Sprache · Language" aria-label="Sprache wählen">${ic('globe')}<span>${lang ? (langs.find((l) => l.code === lang) || {}).own || lang : 'Deutsch'}</span></button>` : ''}
    ${showNick && nick ? html`<button class="hbtn nickbtn" data-action="nick" title="Spitznamen ändern">${ic('user')}<span>${nick}</span></button>` : ''}
    ${P && !P.sync && P.index !== hostIndex ? html`<button class="hbtn" data-action="toHost">${ic('arrow')}<span>Zur Folie vorne</span></button>` : ''}`);
}

function ctx() {
  const p = P;
  return { p, canChange: !p.lock || p.lock.left > 0, sec: { ...themeCols(colorOf(p.section.color), p.theme), name: p.section.name, icon: p.section.icon }, local: local[p.id], key: 'c', next: outline[p.index + 1],
    render: () => { content.classList.remove('enter'); render(false); },
    submit: (data) => new Promise((resolve) => {
      local[p.id]._sub = true;
      pendingSubs++; lastSubAt = Date.now();
      socket.timeout(5000).emit('submit', { slideId: p.id, data }, (err, r) => {
        pendingSubs = Math.max(0, pendingSubs - 1);
        if (!err && r && r.locked) toast('Deine Antwort ist fixiert – sie lässt sich bei dieser Aufgabe nicht mehr ändern.');
        else if (err || !r || !r.ok) toast(err ? 'Keine Verbindung – bitte nochmal versuchen.' : 'Das hat nicht geklappt. Ist die Frage noch offen?', 'err');
        // Sperre gegen ständiges Umstimmen: verbleibende Änderungen merken und ansagen
        // die gezählte Antwort merken – sonst gälte die Folie beim nächsten Abgleich als „geändert“ und würde neu gezeichnet
        if (!err && r && r.ok && r.mine !== undefined && P && P.id === p.id && P.data) P.data.mine = r.mine;
        if (!err && r && r.ok && r.lock && P && P.id === p.id) {
          const before = P.lock ? P.lock.left : r.lock.max;
          P.lock = r.lock;
          if (r.lock.locked) { for (const k in local[p.id]) delete local[p.id][k]; if (r.mine !== undefined) P.data.mine = r.mine; content.classList.remove('enter'); render(false); }
          else if (r.lock.left < before) { toast(r.lock.left === 1 ? 'Du kannst deine Antwort noch einmal ändern.' : `Du kannst deine Antwort noch ${r.lock.left}-mal ändern.`); content.classList.remove('enter'); render(false); }
        }
        resolve(err ? { ok: false } : r);
      });
    }) };
}

const actions = {
  prev: () => { const o = outline[P.index - 1]; if (o) socket.emit('goto', o.id); },
  next: () => { const o = outline[P.index + 1]; if (o) socket.emit('goto', o.id); },
  toHost: () => { const o = outline[hostIndex]; if (o) socket.emit('goto', o.id); },
  lang: () => pickLang(),
  nick: async () => {
    const n = await prompt('Spitznamen ändern', 'Erscheint in der Rangliste. Bitte keinen echten vollen Namen verwenden.', nick, { max: 16, ok: 'Übernehmen' });
    if (n) socket.emit('nick', n, (r) => { if (r && r.ok) { nick = r.nick; saveNick(nick); renderRoom(); } else toast(r?.error || 'Nicht möglich', 'err'); });
  },
};
const typeAct = (kind) => (el, e) => { const fn = (RENDER[P.type][`studentActions`] || {})[el.dataset[kind].slice(2)]; if (fn) fn(el, ctx(), e); };
const handlers = new Proxy(actions, { get: (t, k) => (String(k).startsWith('t:') ? typeAct('action') : t[k]) });
delegate(document.body, 'click', handlers);
delegate(document.body, 'submit', handlers);
delegate(document.body, 'change', new Proxy({}, { get: (t, k) => (String(k).startsWith('t:') ? typeAct('change') : undefined) }), 'change');
setInterval(tickTimers, 500);
setInterval(() => document.querySelectorAll('[data-countdown]').forEach((el) => { const ms = Math.max(0, +el.dataset.countdown - Date.now()); const b = el.querySelector('b'); if (b) b.textContent = Math.ceil(ms / 1000); }), 250);

socket.on('connect', join);
socket.on('start', join);
socket.on('slide', (p) => show(p, pendingSubs > 0 && !(p.lock && p.lock.locked))); // eine Antwort ist noch unterwegs: die eigene Eingabe nicht verwerfen
socket.on('lesson', (d) => { outline = d.outline || outline; $('hchap').textContent = d.title || 'Plenum'; if (d.langs) { langs = d.langs; if (lang && !langs.some((l) => l.code === lang)) lang = ''; renderRoom(); } });
socket.on('hostSlide', (i) => { hostIndex = i; renderRoom(); });
socket.on('nick', (n) => { nick = n || ''; saveNick(nick); renderRoom(); if (!nick && joined && outline.some((o) => NAMED.includes(o.type))) askNick('Bitte wähle einen neuen Spitznamen.'); });
socket.on('stopped', () => { joined = false; for (const k in local) delete local[k]; // Eingaben gehören zur beendeten Präsentation
  waiting('Die Präsentation ist beendet', 'Sobald die Lehrkraft wieder startet, verbindet sich diese Seite automatisch.'); });
socket.on('disconnect', (reason) => {
  if (joined) waiting('Verbindung unterbrochen', 'Die Seite verbindet sich automatisch wieder, sobald die Präsentation erreichbar ist.');
  if (reason === 'io server disconnect') socket.connect(); // vom Server getrennt: socket.io verbindet dann nicht von selbst neu
});

// ---------- Verbindung nach Pausen wiederfinden ----------
// Nach Ruhezustand, gesperrtem Bildschirm oder WLAN-Wechsel hält der Browser die alte Verbindung oft noch für offen,
// obwohl sie tot ist, oder er wartet lange bis zum nächsten Versuch. Deshalb: Verbindung hart neu aufbauen, wenn der
// Server nicht antwortet, und bei jeder Rückkehr zur Seite (sichtbar, Fokus, wieder online) sofort prüfen.
let lastCheck = 0;
function reconnect() { joinSeq++; socket.disconnect(); socket.connect(); }
function checkConnection() {
  if (document.hidden || Date.now() - lastCheck < 1500) return;
  lastCheck = Date.now();
  if (!socket.connected) { socket.io.reconnectionAttempts(Infinity); if (socket.io.backoff) socket.io.backoff.reset(); reconnect(); }
  else join(); // prüft zugleich, ob die Verbindung noch lebt (ohne Antwort wird sie neu aufgebaut)
}
document.addEventListener('visibilitychange', checkConnection);
['pageshow', 'focus', 'online'].forEach((ev) => window.addEventListener(ev, checkConnection));
// Wächter: steht ein Verbindungshinweis länger da oder kam lange nichts vom Server, erneut beitreten
let lastSeen = Date.now();
socket.onAny(() => { lastSeen = Date.now(); });
socket.io.on('ping', () => { lastSeen = Date.now(); });
setInterval(() => {
  if (document.hidden) return;
  if (!socket.connected) { if (!socket.active || Date.now() - lastCheck > 20000) checkConnection(); return; }
  if (Date.now() - lastSeen > 60000) { lastSeen = Date.now(); join(); } // Server meldet sich sonst alle 25 s
}, 5000);
