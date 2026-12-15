// Fernbedienung am Smartphone: koppeln (Schlüssel aus dem QR-Code oder sechsstelliger Code), dann blättern, Notizen lesen,
// Aufgaben, Video, Timer und Diagramme steuern, im Tafelmodus Handzeichen zählen und Antworten freigeben. Das Gerät bekommt nur, was es dafür braucht – siehe remoteState im Dienst.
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
let more = false, askReset = '', note = ''; // „Mehr“ aufgeklappt · Rückfrage zum Zurücksetzen (Folie) · kurze Rückmeldung
const clock = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const socket = io({ transports: ['websocket', 'polling'], auth: (cb) => cb(secret ? { remote: secret } : {}) });
const call = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false, error: 'net' } : r || { ok: true })));

// Steuerung der aktuellen Folie: je Folientyp nur, was es dort gibt
function controls(c) {
  const v = c.view || {}, out = [];
  const btn = (cmd, icon, label, o = {}) => html`<button class="rc-btn${o.on ? ' on' : ''}${o.cls ? ' ' + o.cls : ''}" data-action="cmd" data-cmd="${cmd}" ${o.arg !== undefined ? raw(`data-arg="${o.arg}"`) : ''} ${o.dis ? 'disabled' : ''} ${o.aria ? raw(`aria-label="${o.aria}"`) : ''}>${icon ? ic(icon) : ''}${label}</button>`;
  if (c.video) out.push(html`<div class="rc-card" data-ctl="video"><div class="rc-k">Video</div>${v.play
    ? html`<div class="rc-row three">${btn('videoSeek', '', '−10 s', { arg: -10, aria: '10 Sekunden zurück' })}${btn('videoPause', v.paused ? 'play' : 'pause', v.paused ? 'Abspielen' : 'Pause', { on: !v.paused })}${btn('videoSeek', '', '+10 s', { arg: 10, aria: '10 Sekunden vor' })}</div>
      <div class="rc-row">${btn('videoMute', v.muted ? 'mute' : 'sound', v.muted ? 'Ton ist aus' : 'Ton aus', { on: !!v.muted })}${btn('videoStop', 'stop', 'Schließen')}</div>`
    : html`<div class="rc-row">${btn('videoPlay', 'play', 'Video abspielen')}</div>${c.video === 'youtube' ? html`<p class="rc-muted rc-top">Das Abspielen lädt das Video am Computer von YouTube.</p>` : ''}`}</div>`);
  if (c.web) out.push(html`<div class="rc-card" data-ctl="web"><div class="rc-k">Website</div><div class="rc-row">${v.show ? btn('webHide', 'stop', 'Website schließen', { on: true }) : btn('webShow', 'monitor', 'Am Beamer anzeigen')}</div></div>`);
  if (c.timer) { const run = c.timer.left != null;
    out.push(html`<div class="rc-card" data-ctl="timer"><div class="rc-k">Timer</div>${run ? html`<div class="rc-prog"><b data-end="${c.timer.end}">${clock(c.timer.end - Date.now())}</b> verbleiben</div>` : html`<p class="rc-muted">${c.timer.min} ${c.timer.min === 1 ? 'Minute' : 'Minuten'} – läuft am Beamer${S.board ? '' : ' und auf den Geräten'}.</p>`}
      <div class="rc-row"><button class="rc-btn" data-action="timer" data-t="start">${ic(run ? 'refresh' : 'play')}${run ? 'Neu starten' : 'Starten'}</button>${run ? html`<button class="rc-btn" data-action="timer" data-t="add">${ic('plus')}1 Minute</button><button class="rc-btn" data-action="timer" data-t="stop">${ic('stop')}Beenden</button>` : ''}</div></div>`); }
  if (c.poll) { const p = c.poll, none = !p.n, chart = v.chart || (p.multi ? 'hbar' : 'bar');
    out.push(html`<div class="rc-card" data-ctl="poll"><div class="rc-k">Diagramm</div>
      <div class="rc-seg">${[['bar', 'bars', 'Säulen'], ['hbar', 'hbars', 'Balken'], ['pie', 'pie', 'Kreis']].map(([k, i, l]) => btn('chart', i, l, { arg: k, on: chart === k, dis: k === 'pie' && (p.multi || (p.split && v.reveal)) }))}</div>
      <div class="rc-row">${btn('pct', '', 'in Prozent', { on: !!v.pct || !!v.cmp || !!v.reveal, dis: none || !!v.reveal })}${p.cmp ? btn('cmp', '', 'Vergleich', { on: !!v.cmp, dis: none }) : ''}${chart === 'bar' ? btn('cut', '', 'y-Achse kürzen', { on: !!v.cut, dis: none }) : ''}${p.split ? btn('reveal', 'users', 'Gruppen vergleichen', { on: !!v.reveal, dis: none }) : ''}</div></div>`); }
  if (c.gaps) { const all = !!v.gapAll || (v.gaps || 0) >= c.gaps;
    out.push(html`<div class="rc-card" data-ctl="gap"><div class="rc-k">Lücken</div><p class="rc-muted">${all ? 'Alle Lösungen sind aufgedeckt.' : `${v.gaps || 0} von ${c.gaps} aufgedeckt`}</p>
      <div class="rc-row">${btn('gapNext', 'eye', 'Nächste Lücke', { dis: all })}${btn('gapAll', all ? 'eyeoff' : 'eye', all ? 'Wieder verdecken' : 'Alle zeigen', { on: all })}</div></div>`); }
  return out;
}
// Tafelmodus: Handzeichen zählen, Begriffe eintippen, Glücksrad, nächstes Team
function boardControls(c) {
  if (!S.board) return '';
  const v = c.view || {}, out = [];
  const step = (attrs, n, label) => html`<span class="rc-step"><button data-action="count" ${raw(attrs)} data-d="-1" aria-label="${label}: eine Stimme weniger" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button class="plus" data-action="count" ${raw(attrs)} data-d="1" aria-label="${label}: eine Stimme mehr">+</button></span>`;
  if (c.count) out.push(html`<div class="rc-k">Handzeichen zählen</div>${c.count.groups.map(([g, label, cnt]) => html`${label ? html`<div class="rc-sub">${label}</div>` : ''}<div class="rc-counts">${c.count.options.map((o, i) => html`<div class="rc-crow"><span>${o}</span>${step(`data-g="${g}" data-i="${i}"`, cnt[i] || 0, o)}</div>`)}</div>`)}`);
  if (c.scale) { const sc = c.scale, n = sc.statements.length, i = Math.min(v.bidx || 0, n - 1);
    out.push(v.bresult ? html`<div class="rc-k">Skala</div><p class="rc-muted">Am Beamer ist die Auswertung zu sehen.</p><div class="rc-row"><button class="rc-btn" data-action="cmd" data-cmd="scaleStep" data-arg="count">${ic('users')}Weiter zählen</button></div>`
      : html`<div class="rc-k">Handzeichen zählen · Aussage ${i + 1} von ${n}</div><div class="rc-sub">${sc.statements[i]}</div>
        <div class="rc-counts">${Array.from({ length: sc.steps }, (_, k) => html`<div class="rc-crow"><span>Stufe ${k + 1}${k === 0 && sc.min ? ` · ${sc.min}` : k === sc.steps - 1 && sc.max ? ` · ${sc.max}` : ''}</span>${step(`data-i="${i}" data-k="${k}"`, sc.counts[i][k] || 0, `Stufe ${k + 1}`)}</div>`)}</div>
        <div class="rc-row">${i > 0 ? html`<button class="rc-btn" data-action="cmd" data-cmd="scaleStep" data-arg="prev">${ic('arrowl')}Vorige</button>` : ''}${i + 1 < n ? html`<button class="rc-btn on" data-action="cmd" data-cmd="scaleStep" data-arg="next">Nächste Aussage${ic('arrow')}</button>` : ''}<button class="rc-btn${i + 1 < n ? '' : ' on'}" data-action="cmd" data-cmd="scaleStep" data-arg="result">${ic('bars')}Auswertung</button></div>`); }
  if (c.add) out.push(html`<div class="rc-k">${c.add.what} hinzufügen</div><form class="rc-form" data-action="add"><input class="rc-in" data-keep="add" maxlength="${c.add.max}" autocomplete="off" enterkeyhint="send" placeholder="${c.add.what} eintippen …" aria-label="${c.add.what}"><button class="rc-btn on">${ic('plus')}Hinzufügen</button></form>`);
  const quizTeam = c.quiz && S.teams.length > 0;
  if (quizTeam || S.wheel) out.push(html`${quizTeam ? html`<div class="rc-prog">Dran: <b>${S.teams[S.turn]}</b></div>` : ''}<div class="rc-row">${S.wheel ? html`<button class="rc-btn" data-action="cmd" data-cmd="wheel">${ic('refresh')}Wer ist dran?</button>` : ''}${quizTeam ? html`<button class="rc-btn" data-action="team">${ic('users')}Nächstes Team</button>` : ''}</div>`);
  return out.length ? html`<div class="rc-card" data-ctl="board">${out}</div>` : '';
}
// Zwischenfrage: Die Lehrkraft stellt die Frage mündlich, hier wählt sie nur die Antwortmöglichkeiten. Das Ergebnis steht sofort
// am Smartphone, am Beamer erst nach „Ergebnis zeigen“. Im Tafelmodus werden Handzeichen gezählt.
const QUICK_KINDS = [['yesno', 'Ja / Nein'], ['yesmaybe', 'Ja / Teilweise / Nein'], ['scale5', 'Skala 1 bis 5']];
function quickCard() {
  const q = S.quick;
  if (!q) return html`<div class="rc-card" data-ctl="quick"><div class="rc-k">Zwischenfrage</div><p class="rc-muted">Du stellst die Frage mündlich – ${S.board ? 'die Klasse zeigt auf, du zählst hier mit.' : 'die Klasse antwortet auf den Geräten.'}</p>
    <div class="rc-qstart">${QUICK_KINDS.map(([k, l]) => html`<button class="rc-btn" data-action="quick" data-q="start" data-kind="${k}">${ic('vote')}${l}</button>`)}</div></div>`;
  const top = Math.max(1, ...q.counts);
  return html`<div class="rc-card rc-quick" data-ctl="quick"><div class="rc-k">Zwischenfrage läuft</div>
    <div class="rc-prog"><b>${q.n}</b> ${S.board ? (q.n === 1 ? 'Stimme gezählt' : 'Stimmen gezählt') : `von ${S.online} haben geantwortet`}${q.mean != null ? html` · Durchschnitt <b>${String(q.mean).replace('.', ',')}</b>` : ''}</div>
    <div class="rc-qres">${q.options.map((o, i) => html`<div class="rc-qrow"><span>${o}</span><div class="rc-qbar"><i style="width:${Math.round((q.counts[i] / top) * 100)}%"></i></div>${S.board
      ? html`<span class="rc-step"><button data-action="qcount" data-i="${i}" data-d="-1" aria-label="${o}: eine Stimme weniger" ${q.counts[i] ? '' : 'disabled'}>−</button><b>${q.counts[i]}</b><button class="plus" data-action="qcount" data-i="${i}" data-d="1" aria-label="${o}: eine Stimme mehr">+</button></span>`
      : html`<b>${q.counts[i]}</b>`}</div>`)}</div>
    <div class="rc-row"><button class="rc-btn${q.show ? ' on' : ''}" data-action="quick" data-q="${q.show ? 'hide' : 'show'}">${ic(q.show ? 'eyeoff' : 'eye')}${q.show ? 'Ergebnis verbergen' : 'Ergebnis zeigen'}</button><button class="rc-btn" data-action="quick" data-q="stop">${ic('stop')}Beenden</button></div>
    <p class="rc-muted rc-top">${q.show ? 'Das Ergebnis ist am Beamer zu sehen.' : 'Am Beamer stehen nur die Antwortmöglichkeiten.'} Weiterblättern beendet die Zwischenfrage.</p></div>`;
}
// Seltener gebraucht: Fenster am Computer, Stand, Zurücksetzen
function moreCard(c) {
  if (!more) return html`<button class="rc-more" data-action="more" aria-expanded="false">${ic('more')}Mehr</button>`;
  return html`<div class="rc-card" data-ctl="more"><button class="rc-more in" data-action="more" aria-expanded="true">${ic('more')}Mehr</button>
    <div class="rc-row">${S.board ? '' : html`<button class="rc-btn${S.join ? ' on' : ''}" data-action="cmd" data-cmd="join">${ic('qr')}${S.join ? 'Beitreten-Fenster schließen' : 'Beitreten-Fenster zeigen'}</button>`}<button class="rc-btn${S.full ? ' on' : ''}" data-action="cmd" data-cmd="full">${ic(S.full ? 'shrink' : 'expand')}Vollbild${S.full ? ' beenden' : ''}</button></div>
    <div class="rc-k rc-top">Stand speichern</div><form class="rc-form" data-action="save"><input class="rc-in" data-keep="save" maxlength="40" autocomplete="off" placeholder="Name, z. B. Klasse 4a" value="${S.slot}" aria-label="Name des Stands"><button class="rc-btn">${ic('save')}Speichern</button></form>
    <p class="rc-muted rc-top">${note || (S.slot ? `„${S.slot}“ wird laufend automatisch gespeichert.` : 'Mit einem Namen wird der Stand laufend automatisch gespeichert.')}</p>
    ${c.reset ? (askReset === c.id
      ? html`<div class="rc-warn"><b>Antworten dieser Folie löschen?</b><span>${S.board ? 'Die Ergebnisse an der Tafel werden gelöscht.' : 'Die Klasse kann die Folie noch einmal beantworten.'}</span><div class="rc-row"><button class="rc-btn" data-action="resetNo">Abbrechen</button><button class="rc-btn danger" data-action="resetYes">${ic('trash')}Ja, löschen</button></div></div>`
      : html`<div class="rc-row"><button class="rc-btn dangerline" data-action="reset">${ic('refresh')}Folie zurücksetzen</button></div>`) : ''}</div>`;
}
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
  // Getipptes übersteht das Neuzeichnen (jede neue Antwort der Klasse zeichnet neu)
  const typed = [...root.querySelectorAll('[data-keep]')].map((el) => ({ k: el.dataset.keep, v: el.value, f: document.activeElement === el, a: el.selectionStart }));
  if (askReset && askReset !== c.id) askReset = '';
  root.innerHTML = String(html`${head(S.title)}
    <div class="rc-main">
      <div class="rc-card"><div class="rc-k">Folie ${S.index + 1} von ${S.slides.length} · ${c.label}</div><h1>${c.title}</h1>${nx ? html`<div class="rc-next">Als Nächstes: <b>${nx.title}</b></div>` : html`<div class="rc-next">Das ist die letzte Folie.</div>`}</div>
      ${S.quick ? quickCard() : ''}
      ${c.notes ? html`<div class="rc-card"><div class="rc-k">Notizen</div><div class="rc-notes">${c.notes}</div></div>` : ''}
      ${c.quiz || !S.board ? html`<div class="rc-card">
        ${c.done != null && !S.board ? html`<div class="rc-prog"><b>${c.done}</b> von ${S.online} ${c.self || c.type === 'task' || c.type === 'gap' ? 'fertig' : 'haben geantwortet'}</div>` : ''}
        ${c.quiz ? html`<p class="rc-muted">Quiz: ${PHASE[c.quiz.phase] || c.quiz.phase} · ${c.quiz.n} Antworten</p>` : ''}
        <div class="rc-row">${c.self && !S.board ? html`<button class="rc-btn${c.view.sol ? ' on' : ''}" data-action="sol">${ic('check')}Lösung</button><button class="rc-btn${c.view.eval ? ' on' : ''}" data-action="eval">${ic('bars')}Auswertung</button>` : ''}
          ${c.quiz ? [['start', 'play', 'Starten'], ['stop', 'stop', 'Beenden'], ['reveal', 'eye', 'Auflösen']].map(([q, i, l]) => html`<button class="rc-btn" data-action="quiz" data-q="${q}">${ic(i)}${l}</button>`) : ''}
          ${S.board ? '' : html`<button class="rc-btn${S.sync ? ' on' : ''}" data-action="sync">${ic('users')}Alle folgen: ${S.sync ? 'ein' : 'aus'}</button>`}</div></div>` : ''}
      ${controls(c)}${boardControls(c)}
      ${c.mod ? html`<div class="rc-card"><div class="rc-k">Freigabe (${c.mod.filter((x) => x.visible).length} von ${c.mod.length} sichtbar)</div>
        <div class="rc-row"><button class="rc-btn" data-action="mod" data-mod="showAll">${ic('eye')}Alle freigeben</button><button class="rc-btn" data-action="mod" data-mod="hideAll">${ic('eyeoff')}Zurücknehmen</button></div>
        <div class="rc-mod">${c.mod.length ? c.mod.map((x) => html`<button class="rc-chip${x.visible ? ' vis' : ''}${x.flagged ? ' flag' : ''}" data-action="mod" data-mod="${x.visible ? 'hide' : 'show'}" data-key="${x.key}">${ic(x.flagged ? 'alert' : x.visible ? 'eye' : 'eyeoff')}<span>${x.text}</span>${x.n > 1 ? html`<small>${x.n}×</small>` : ''}</button>`) : html`<p class="rc-muted">Noch keine Antworten.</p>`}</div></div>` : ''}
      ${S.quick ? '' : quickCard()}
      <select class="rc-sel" data-change="jump" aria-label="Zu einer Folie springen">${S.slides.map((x, i) => html`<option value="${x.id}" ${i === S.index ? 'selected' : ''}>${i + 1}. ${x.title}</option>`)}</select>
      ${moreCard(c)}
    </div>
    <div class="rc-nav"><button data-action="prev" ${S.index === 0 ? 'disabled' : ''} aria-label="Zurück">${ic('arrowl')}Zurück</button><button class="go" data-action="next" ${nx ? '' : 'disabled'} aria-label="Weiter">Weiter${ic('arrow')}</button></div>`);
  root.querySelector('.rc-main').scrollTop = keep;
  for (const t of typed) { const el = root.querySelector(`[data-keep="${t.k}"]`); if (!el) continue; if (t.k !== 'save' || t.f) el.value = t.v; if (t.f) { el.focus(); try { el.setSelectionRange(t.a, t.a); } catch { /* Feld ohne Auswahl */ } } }
}
// laufender Timer zählt am Smartphone mit
setInterval(() => root.querySelectorAll('[data-end]').forEach((el) => { el.textContent = clock(+el.dataset.end - Date.now()); }), 500);

let loading = false, again = false;
async function load() {
  if (loading) { again = true; return; }
  loading = true;
  const r = await call('remote:state');
  loading = false;
  if (r && r.ok === false) { if (r.error === 'closed') { secret = ''; store.set(''); S = null; view = 'closed'; } }
  else { S = r; view = 'ctl'; if (S.cur) { S.cur.view = S.cur.view || {}; if (S.cur.timer && S.cur.timer.left != null) S.cur.timer.end = Date.now() + S.cur.timer.left; } }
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
  // Befehle an das Präsentationsfenster (Video, Diagramm, Fenster am Computer)
  cmd: (el) => { tick(); const a = el.dataset.arg; act('remote:host', { slideId: S.cur.id, cmd: el.dataset.cmd, arg: a === undefined ? null : /^-?\d+$/.test(a) ? +a : a }); },
  timer: (el) => { tick(); act('remote:timer', { slideId: S.cur.id, action: el.dataset.t }); },
  team: () => { tick(); if (S.teams.length) act('remote:boardTeam', (S.turn + 1) % S.teams.length); },
  // Handzeichen: sofort am Smartphone weiterzählen, der Dienst bekommt immer den ganzen Stand
  count: (el) => {
    tick();
    const c = S.cur, d = +el.dataset.d, i = +el.dataset.i, bump = (n) => Math.max(0, Math.min(99, n + d));
    let counts;
    if (c.count) { const g = c.count.groups.find((x) => x[0] === el.dataset.g); if (!g) return; g[2][i] = bump(g[2][i] || 0); counts = c.count.groups.length > 1 ? Object.fromEntries(c.count.groups.map((x) => [x[0], x[2]])) : c.count.groups[0][2]; }
    else if (c.scale) { const k = +el.dataset.k; c.scale.counts[i][k] = bump(c.scale.counts[i][k] || 0); counts = c.scale.counts; }
    else return;
    render(); act('remote:boardCounts', { slideId: c.id, counts });
  },
  quick: (el) => { tick(); act('remote:quick', { action: el.dataset.q, kind: el.dataset.kind }); if (el.dataset.q === 'start') { const m = root.querySelector('.rc-main'); if (m) m.scrollTop = 0; } },
  qcount: (el) => { tick(); const q = S.quick; if (!q) return; const i = +el.dataset.i; q.counts[i] = Math.max(0, Math.min(99, (q.counts[i] || 0) + +el.dataset.d)); q.n = q.counts.reduce((a, b) => a + b, 0); render(); act('remote:boardCounts', { slideId: q.id, counts: q.counts }); },
  more: () => { more = !more; note = ''; askReset = ''; render(); if (more) { const m = root.querySelector('.rc-main'); m.scrollTop = m.scrollHeight; } },
  reset: () => { askReset = S.cur.id; render(); const m = root.querySelector('.rc-main'); m.scrollTop = m.scrollHeight; },
  resetNo: () => { askReset = ''; render(); },
  resetYes: () => { tick(); askReset = ''; act('remote:reset', S.cur.id); render(); },
});
delegate(document.body, 'submit', {
  pair: submitCode,
  add: async (el) => {
    const inp = el.querySelector('input'), v = inp.value.trim(), c = S.cur;
    if (!v) return;
    inp.value = '';
    const r = await call('remote:boardAdd', { slideId: c.id, data: c.type === 'wordcloud' ? { words: [v] } : { text: v } });
    if (r && r.ok === false) { if (r.error === 'closed') return load(); const again = root.querySelector('[data-keep="add"]'); if (again && !again.value) again.value = v; }
  },
  save: async (el) => {
    const r = await call('remote:save', el.querySelector('input').value);
    note = r && r.ok ? `Gespeichert als „${r.slot.name}“.` : (r && r.error !== 'net' && r.error !== 'closed' && r.error) || 'Speichern war nicht möglich.';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (r && r.error === 'closed') load(); else if (r && r.ok) { S.slot = r.slot.name; render(); } else render();
  },
});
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
