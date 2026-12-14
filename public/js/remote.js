// Fernbedienung am Smartphone: koppeln (Schlüssel aus dem QR-Code oder sechsstelliger Code), dann blättern, Notizen lesen,
// Aufgaben steuern und Antworten freigeben. Das Gerät bekommt nur, was es dafür braucht – siehe remoteState im Dienst.
import { io } from '/socket.io/socket.io.esm.min.js';
import { html, raw, delegate } from './core/dom.js';
import { ic, logo } from './core/icons.js';

const root = document.getElementById('root');
const KEY = 'plenum.remote';
const store = { get: () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }, set: (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* privates Fenster */ } } };
const PHASE = { idle: 'noch nicht gestartet', ready: 'Countdown läuft', running: 'Frage läuft', closed: 'beendet', revealed: 'aufgelöst' };
const ERR = { expired: 'Der Code ist abgelaufen. Öffne am Computer „Fernbedienung“ noch einmal.', locked: 'Zu viele falsche Versuche. Öffne am Computer „Fernbedienung“ noch einmal.', wrong: 'Der Code stimmt nicht.', none: 'Am Computer läuft gerade keine Präsentation.' };

// Schlüssel aus dem QR-Code (#k=…) sofort aus der Adresszeile nehmen
let pairKey = (/^#k=([\w-]{10,60})$/.exec(location.hash) || [])[1] || '';
if (location.hash) history.replaceState(null, '', location.pathname);

let secret = store.get(), S = null, view = 'wait', msg = '', online = false;
const socket = io({ transports: ['websocket', 'polling'], auth: (cb) => cb(secret ? { remote: secret } : {}) });
const call = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false, error: 'net' } : r || { ok: true })));

function render() {
  const head = (title) => html`<div class="rc-head">${raw(logo())}<b>${title}</b><span class="rc-on${online ? '' : ' off'}"><i></i>${online ? (S && S.presenting && !S.board ? `${S.online} online` : 'verbunden') : 'keine Verbindung'}</span></div>`;
  if (view === 'code' || view === 'closed' || view === 'wait') {
    root.innerHTML = String(html`${head('Fernbedienung')}<div class="rc-center"><div class="rc-box">${view === 'wait' ? html`<p>Verbinde …</p>` : html`
      <h1>${view === 'closed' ? 'Getrennt' : 'Fernbedienung koppeln'}</h1>
      <p>${view === 'closed' ? 'Die Fernbedienung wurde getrennt oder die Präsentation ist beendet.' : ''} Öffne am Computer in der Präsentation <b>„Fernbedienung“</b> und scanne den QR-Code – oder tippe den sechsstelligen Code ein.</p>
      <form data-action="pair"><input class="rc-code" name="c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" aria-label="Code"></form>
      ${msg ? html`<p class="rc-err">${msg}</p>` : ''}<button class="rc-btn on" data-action="pairBtn">Koppeln</button>`}</div></div>`);
    return;
  }
  if (!S || !S.presenting) { root.innerHTML = String(html`${head('Fernbedienung')}<div class="rc-center"><div class="rc-box"><h1>Keine Präsentation</h1><p>Am Computer läuft gerade keine Präsentation.</p></div></div>`); return; }
  const c = S.cur, nx = S.slides[S.index + 1], keep = root.querySelector('.rc-main') ? root.querySelector('.rc-main').scrollTop : 0;
  root.innerHTML = String(html`${head(S.title)}
    <div class="rc-main">
      <div class="rc-card"><div class="rc-k">Folie ${S.index + 1} von ${S.slides.length} · ${c.label}</div><h1>${c.title}</h1>${nx ? html`<div class="rc-next">Als Nächstes: <b>${nx.title}</b></div>` : html`<div class="rc-next">Das ist die letzte Folie.</div>`}</div>
      ${c.notes ? html`<div class="rc-card"><div class="rc-k">Notizen</div><div class="rc-notes">${c.notes}</div></div>` : ''}
      ${c.done != null || c.self || c.quiz || !S.board ? html`<div class="rc-card">
        ${c.done != null && !S.board ? html`<div class="rc-prog"><b>${c.done}</b> von ${S.online} ${c.self || c.type === 'task' || c.type === 'gap' ? 'fertig' : 'haben geantwortet'}</div>` : ''}
        ${c.quiz ? html`<p class="rc-muted">Quiz: ${PHASE[c.quiz.phase] || c.quiz.phase} · ${c.quiz.n} Antworten</p>` : ''}
        <div class="rc-row">${c.self ? html`<button class="rc-btn" data-action="sol">${ic('check')}Lösung</button><button class="rc-btn" data-action="eval">${ic('bars')}Auswertung</button>` : ''}
          ${c.quiz ? [['start', 'play', 'Starten'], ['stop', 'stop', 'Beenden'], ['reveal', 'eye', 'Auflösen']].map(([q, i, l]) => html`<button class="rc-btn" data-action="quiz" data-q="${q}">${ic(i)}${l}</button>`) : ''}
          ${S.board ? '' : html`<button class="rc-btn${S.sync ? ' on' : ''}" data-action="sync">${ic('users')}Alle folgen: ${S.sync ? 'ein' : 'aus'}</button>`}</div></div>` : ''}
      ${c.mod ? html`<div class="rc-card"><div class="rc-k">Freigabe (${c.mod.filter((x) => x.visible).length} von ${c.mod.length} sichtbar)</div>
        <div class="rc-row"><button class="rc-btn" data-action="mod" data-mod="showAll">${ic('eye')}Alle freigeben</button><button class="rc-btn" data-action="mod" data-mod="hideAll">${ic('eyeoff')}Zurücknehmen</button></div>
        <div class="rc-mod">${c.mod.length ? c.mod.map((x) => html`<button class="rc-chip${x.visible ? ' vis' : ''}${x.flagged ? ' flag' : ''}" data-action="mod" data-mod="${x.visible ? 'hide' : 'show'}" data-key="${x.key}">${ic(x.flagged ? 'alert' : x.visible ? 'eye' : 'eyeoff')}<span>${x.text}</span>${x.n > 1 ? html`<small>${x.n}×</small>` : ''}</button>`) : html`<p class="rc-muted">Noch keine Antworten.</p>`}</div></div>` : ''}
      <select class="rc-sel" data-change="jump" aria-label="Zu einer Folie springen">${S.slides.map((x, i) => html`<option value="${x.id}" ${i === S.index ? 'selected' : ''}>${i + 1}. ${x.title}</option>`)}</select>
    </div>
    <div class="rc-nav"><button data-action="prev" ${S.index === 0 ? 'disabled' : ''} aria-label="Zurück">${ic('arrowl')}Zurück</button><button class="go" data-action="next" ${nx ? '' : 'disabled'} aria-label="Weiter">Weiter${ic('arrow')}</button></div>`);
  root.querySelector('.rc-main').scrollTop = keep;
}

let loading = false, again = false;
async function load() {
  if (loading) { again = true; return; }
  loading = true;
  const r = await call('remote:state');
  loading = false;
  if (r && r.ok === false) { if (r.error === 'closed') { secret = ''; store.set(''); S = null; view = 'closed'; } }
  else { S = r; view = 'ctl'; }
  render();
  if (again) { again = false; load(); }
}
async function pair(value) {
  const r = await call('remote:pair', value);
  if (r && r.ok) { secret = r.secret; store.set(secret); msg = ''; await load(); return; }
  msg = r.error === 'wrong' && r.left ? `${ERR.wrong} Noch ${r.left} ${r.left === 1 ? 'Versuch' : 'Versuche'}.` : ERR[r.error] || 'Keine Verbindung zum Computer.';
  view = 'code'; render();
}
const tick = () => { try { if (navigator.vibrate) navigator.vibrate(12); } catch { /* ohne Vibration */ } };
const act = async (ev, d) => { const r = await call(ev, d); if (r && r.ok === false && r.error === 'closed') load(); };
const submitCode = () => { const v = (root.querySelector('.rc-code') || {}).value || ''; if (v.replace(/\D/g, '').length === 6) pair(v.replace(/\D/g, '')); else { msg = 'Der Code hat sechs Ziffern.'; render(); } };
delegate(document.body, 'click', {
  prev: () => { tick(); act('remote:slide', 'prev'); }, next: () => { tick(); act('remote:slide', 'next'); },
  eval: () => { tick(); act('remote:eval', 'stats'); },
  sol: () => { tick(); act('remote:eval', 'solution'); },
  sync: () => act('remote:sync', !S.sync),
  quiz: (el) => act('remote:quiz', { slideId: S.cur.id, action: el.dataset.q }),
  mod: (el) => act('remote:moderate', { slideId: S.cur.id, action: el.dataset.mod, key: el.dataset.key }),
  pairBtn: submitCode,
});
delegate(document.body, 'submit', { pair: submitCode });
delegate(document.body, 'change', { jump: (el) => act('remote:slide', el.value) }, 'change');

socket.on('connect', () => {
  online = true;
  if (pairKey) { const k = pairKey; pairKey = ''; pair(k); } else if (secret) load(); else { view = 'code'; render(); }
});
// Seite ist schon offen und der QR-Code wird erst jetzt gescannt: Die Adresse ändert nur ihren #-Teil
window.addEventListener('hashchange', () => {
  const k = (/^#k=([\w-]{10,60})$/.exec(location.hash) || [])[1];
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (k) { if (socket.connected) pair(k); else pairKey = k; }
});
socket.on('disconnect', () => { online = false; render(); });
socket.on('remote:changed', () => { if (secret) load(); });
socket.on('remote:closed', () => { secret = ''; store.set(''); S = null; view = 'closed'; msg = ''; render(); });
render();
