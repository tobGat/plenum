// Präsentationsansicht der Lehrkraft (Beamer): Folien, Live-Auswertung, Beitritt (Link + QR), Stände
import { html, raw, esc, delegate, fmt, toast, whenStr, copyText } from '../core/dom.js';
import { ic, logo } from '../core/icons.js';
import { fit, autoFit } from '../core/fit.js';
import { overlay, closeOv, ask, ovOpen } from '../core/overlay.js';
import { shead, colorOf, ring, animWidths, resetSegs, resetRings, applyTheme, themeCols, withGraphic, awayBadge, lockBadge, stampTimer, tickTimers, timerBar } from '../core/parts.js';
import { CH, chartReset } from '../charts.js';
import { RENDER } from '../types/index.js';
import { videoAttach, videoState, videoCtl } from '../types/content.js';
import { TYPES, SELF_TYPES, CHECK_TYPES } from '/shared/types/index.js';
import { boardSession, showWheel, logBoard, boardLog, boardReport, boardTopic, endBoardSession } from './board.js';
import { BOARD } from '../types/board.js';

const SELF = SELF_TYPES;
// Tafelmodus: Diese Aufgaben werden direkt an der Tafel gelöst (mit der Darstellung der Schülergeräte)
const boardView = (s) => (BOARD[s.type] && !(s.type === 'mc' && s.options.filter((o) => o.correct).length > 1) ? BOARD[s.type] : null);
const BOARD_TASKS = ['mc', 'truefalse', 'sort', 'order', 'match', 'short', 'puzzle', 'gap', 'task', 'rank', 'label'];

export function createPresenter({ root, socket, api, info, onExit: leave, onNext, seriesId }) {
  let alive = true;
  const onExit = () => { endBoardSession(); leave(); }; // die Namen der Tafel-Sitzung enden mit der Präsentation
  // Liegt die Lektion in einer Themenserie, wird am Ende gefragt, ob es mit dem nächsten Thema weitergehen soll
  let nextInfo = [];
  async function loadNext() {
    try { const list = await api(`/lessons/${S.lesson.id}/next`); nextInfo = list.sort((a, b) => (b.seriesId === seriesId) - (a.seriesId === seriesId)); } catch { nextInfo = []; }
    if (alive && S) render();
  }
  const nextOptions = () => { const first = nextInfo[0]; return first && (first.seriesId === seriesId || nextInfo.length === 1) ? [first] : nextInfo; };
  // stopped = die Präsentation ist schon beendet (Frage beim Beenden); sonst Frage auf der letzten Folie
  function askNext(stopped) {
    const groups = nextOptions();
    const keepBoard = S.board ? { teams: S.board.teams } : undefined; // das nächste Thema läuft im selben Modus weiter
    const startNext = (id, sid) => { closeOv(); if (stopped) onNext(id, sid, keepBoard); else socket.emit('host:stop', () => onNext(id, sid, keepBoard)); };
    const box = overlay(html`<div class="ov-ic">${ic('arrow')}</div><h2>Mit dem nächsten Thema fortsetzen?</h2>
      ${groups.map((g) => html`<p class="ov-sub">${g.planTitle ? html`„${S.lesson.title}“ ist das letzte Thema von „${g.after}“. Im Jahresplan <b>„${g.planTitle}“</b> geht es weiter mit der Themenserie <b>„${g.seriesTitle}“</b>.` : html`„${S.lesson.title}“ gehört zur Themenserie <b>„${g.seriesTitle}“</b>.`} ${g.next.length === 1 ? 'Danach kommt:' : 'Danach stehen diese Themen zur Wahl – welchen Weg geht ihr?'}</p>
        <div class="menu nextmenu">${g.next.map((n) => html`<button class="btn primary" data-next="${n.lesson}" data-series="${g.seriesId}">${ic('play')}<span>${n.title}${n.skipped.length ? html`<small>übersprungen (noch ohne Präsentation): ${n.skipped.join(', ')}</small>` : ''}</span></button>`)}</div>`)}
      <p class="muted small">${S.board ? '' : 'Die Geräte der Klasse wechseln von selbst mit. '}Der Stand dieser Lektion bleibt gespeichert.${!stopped && childResults() ? (S.board ? ' Wer an der Tafel was geantwortet hat, merkt sich Plenum nur bis zum Wechsel.' : ' Die Auswertung je Spitzname lässt sich nur jetzt noch speichern.') : ''}</p>
      <div class="ov-actions">${stopped ? '' : html`<button class="btn" data-next="_stay">Hier bleiben</button>`}${!stopped && childResults() ? html`<button class="btn" data-next="_pdf">${ic('users')}Ergebnisse je ${S.board ? 'Kind' : 'Spitzname'} (PDF)</button>` : ''}<button class="btn" data-next="_back" title="${stopped ? '' : 'Beendet die Präsentation; der Stand bleibt gespeichert'}">${ic('arrowl')}${seriesId ? 'Zurück zur Themenserie' : 'Zurück zur Übersicht'}</button></div>`, { closable: !stopped });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-next]'); if (!b) return;
      const v = b.dataset.next;
      if (v === '_stay') closeOv();
      else if (v === '_pdf') actions.childPdf();
      else if (v === '_back') { closeOv(); if (stopped) onExit(); else socket.emit('host:stop', () => onExit()); } // zurück dorthin, wo gestartet wurde
      else startNext(v, b.dataset.series);
    });
  }
  let S = null; // Zustand vom Server: { lesson, slideId, sync, aggs, online, slot, changed, players, freeNicks }
  let lastId = null, savedAt = 0, full = false, adapter = info.settings?.adapter || '';
  const prefs = {}, local = {};
  const blocal = {}; // Tafelmodus: Eingaben an der Tafel je Folie
  let focusAdd = false;
  const isBoard = () => !!(S && S.board);
  // Gibt es eine Auswertung je Kind bzw. Spitzname, die mit dem Beenden verloren ginge?
  const childResults = () => !!(window.plenumApp && window.plenumApp.exportPdf) && (isBoard() ? boardLog().some((r) => r.child)
    : (S.players || []).length > 0 && S.lesson.slides.some((x) => CHECK_TYPES.includes(x.type) && S.aggs[x.id] && (S.aggs[x.id].done || S.aggs[x.id].n || S.aggs[x.id].students)));

  root.innerHTML = String(html`<div id="app" class="present">
    <header id="hd"><div class="brand">${raw(logo())}<span class="chap" id="hchap"></span></div><div class="secpill" id="hsec"></div><div class="hspace"></div><div id="hroom"></div><div id="hnum"></div></header>
    <div id="tabs" role="tablist"></div><div id="prog"><div id="pbar"></div></div>
    <main id="content" tabindex="-1"></main>
    <nav><button class="nb" id="prev" data-action="prev">${ic('arrowl')}<span>Zurück</span></button><div id="dots"></div><button class="nb" id="next" data-action="next"><span>Weiter</span>${ic('arrow')}</button></nav></div>`);
  const $ = (id) => document.getElementById(id), content = $('content');
  const offFit = autoFit(content);
  // Zwischenfrage (von der Fernbedienung gestellt): eigene Ebene über dem Folieninhalt – Tasten, Fenster und Fernbedienung arbeiten darunter weiter
  const quickEl = document.createElement('div'); quickEl.id = 'quicklayer'; quickEl.hidden = true; $('app').append(quickEl);
  const QUICK_COLORS = { yesno: ['#10b981', '#ef4444'], yesmaybe: ['#10b981', '#f59e0b', '#ef4444'] };
  function renderQuick() {
    const q = S && S.quick;
    if (!q) { if (!quickEl.hidden) { quickEl.hidden = true; quickEl.innerHTML = ''; } return; }
    const r = content.getBoundingClientRect();
    Object.assign(quickEl.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
    const a = S.aggs[q.id] || q.agg || { counts: {}, n: 0 }, opts = q.slide.options, cnt = opts.map((_, i) => a.counts[i] || 0), n = a.n || 0, top = Math.max(1, ...cnt), cols = QUICK_COLORS[q.kind];
    const mean = q.scale && n ? cnt.reduce((t, c, i) => t + c * (i + 1), 0) / n : null;
    const sig = JSON.stringify([q.id, q.show, cnt, S.online, isBoard()]);
    if (!quickEl.hidden && quickEl.dataset.sig === sig) return;
    const fresh = quickEl.dataset.qid !== q.id;
    quickEl.dataset.sig = sig; quickEl.dataset.qid = q.id; quickEl.hidden = false;
    quickEl.innerHTML = String(html`<div class="qk-box${fresh ? ' fresh' : ''}${q.show ? ' show' : ''}${q.scale ? ' scale' : ''}" role="status">
      <div class="qk-k">${ic('vote')}Zwischenfrage</div>
      <div class="qk-opts">${opts.map((o, i) => html`<div class="qk-opt" style="--qc:${cols ? cols[i] : 'var(--c)'}"><div class="qk-l">${o}</div>${q.show ? html`<div class="qk-bar"><i style="width:${Math.round((cnt[i] / top) * 100)}%"></i></div><div class="qk-n">${cnt[i]}<small>${n ? `${Math.round((cnt[i] / n) * 100)} %` : ''}</small></div>` : ''}</div>`)}</div>
      ${q.slide.hint ? html`<div class="qk-hint">${q.slide.hint}</div>` : ''}
      <div class="qk-foot"><div class="qk-part">${isBoard() ? '' : ring(S.online ? n / S.online : n ? 1 : 0, `qk:${q.id}`, 54)}<div><b>${n}</b>${isBoard() ? (n === 1 ? ' Stimme gezählt' : ' Stimmen gezählt') : html` von ${S.online} haben geantwortet`}</div></div>
        ${q.show && mean !== null ? html`<div class="qk-mean">Durchschnitt <b>${fmt(mean)}</b></div>` : ''}
        ${q.show ? '' : html`<div class="qk-wait">${ic('lock')}Das Ergebnis ist noch verdeckt</div>`}
        <button class="btn" data-action="quickStop">${ic('x')}Beenden</button></div></div>`);
  }
  const onQuickResize = () => { if (S && S.quick) { delete quickEl.dataset.sig; renderQuick(); } };
  window.addEventListener('resize', onQuickResize);

  const cur = () => S.lesson.slides.find((s) => s.id === S.slideId) || S.lesson.slides[0];
  const secOf = (s) => S.lesson.sections.find((x) => x.id === s.section) || S.lesson.sections[0];
  const secCol = (sec) => ({ ...themeCols(colorOf(sec.color), S.lesson.theme), name: sec.name, icon: sec.icon, color: sec.color });
  const mediaUrl = (id) => `/media/${S.lesson.id}/${id}`;
  const urls = () => info.urls || [];
  const joinUrl = () => { const u = urls().find((x) => x.address === adapter) || urls()[0]; return u ? u.url : ''; };

  // Ansicht „Lösung“: die richtige Lösung statt der Aufgabe (das Diagramm „Auswertung“ bleibt die zweite Ansicht)
  const solOn = (s) => !!(prefs[s.id] || {}).sol && SELF.includes(s.type) && !isBoard();
  function ctxFor(s) {
    const i = S.lesson.slides.indexOf(s);
    return { lesson: S.lesson, sec: secCol(secOf(s)), agg: S.aggs[s.id], aggOf: (id) => S.aggs[id] || null, prefs: prefs[s.id] || (prefs[s.id] = {}), local: local[s.id] || (local[s.id] = {}), key: 'c',
      online: S.online, joinUrl: isBoard() ? '' : joinUrl(), board: S.board ? { ...S.board } : null, next: S.lesson.slides[i + 1], render: () => renderBody(false), goto, theme: S.lesson.theme || 'standard', mediaUrl, ...(solOn(s) ? { solution: true, solLive: true } : {}) };
  }

  // ---------- Tafelmodus ----------
  // Kontext für die Schüler-Renderer direkt an der Tafel: Antworten gehen als „Tafel“ an den Dienst (gleiche Prüfung wie am Gerät)
  function boardCtx(s) {
    const i = S.lesson.slides.indexOf(s), sec = secOf(s), def = TYPES[s.type];
    const data = def.toStudent ? def.toStudent(s, { cid: 'tafel-0', group: 'a', mine: undefined, now: Date.now() }) : { title: s.title };
    const p = { id: s.id, type: s.type, index: i, total: S.lesson.slides.length, hostIndex: i, sync: true, section: { name: sec.name, color: sec.color, icon: sec.icon }, theme: S.lesson.theme || 'standard', data,
      graphic: s.graphic ? { ...s.graphic, src: s.graphic.src.startsWith('media:') ? `/media/${S.lesson.id}/${s.graphic.src.slice(6)}` : s.graphic.src } : null }; // „Bild beschriften“ braucht das Bild auch an der Tafel
    const sess = boardSession();
    return { p, s, log: (task, answer, right) => logBoard({ no: i + 1, slide: s.title, kind: def.label, task, answer, right }), wheel: !!(sess && sess.students.length), sec: secCol(sec), local: blocal[s.id] || (blocal[s.id] = {}), key: 'c', canChange: true, board: true, next: S.lesson.slides[i + 1], render: () => renderBody(false),
      submit: (d) => new Promise((res) => socket.emit('host:boardAnswer', { slideId: s.id, data: d }, (r) => res(r || { ok: false }))) };
  }
  // Eingaben der Lehrkraft unter der Auswertung: Handzeichen zählen (Umfrage, Skala) bzw. Begriffe und Antworten eintippen
  function boardInput(s) {
    const a = S.aggs[s.id] || {};
    const stepper = (attrs, n, label) => html`<span class="bc-step"><button type="button" class="bc-b" data-action="bcount" ${raw(attrs)} data-d="-1" aria-label="${label}: eine Stimme weniger" ${n ? '' : 'disabled'}>−</button><b class="bc-n">${n}</b><button type="button" class="bc-b plus" data-action="bcount" ${raw(attrs)} data-d="1" aria-label="${label}: eine Stimme mehr">+</button></span>`;
    if (s.type === 'poll') {
      const groups = s.splitA ? [['a', s.splitLabelA || 'Frage A', (a.A || {}).counts || {}, s.splitA], ['b', s.splitLabelB || 'Frage B', (a.B || {}).counts || {}, s.splitB]] : [['a', '', a.counts || {}, '']];
      return html`<div class="bcount card anim"><div class="bc-h">${ic('users')}<b>Handzeichen zählen</b><small>Frage die Klasse und tippe ein, wie viele sich melden.</small></div>
        ${groups.map(([g, label, cnt, q]) => html`${label ? html`<div class="bc-g"><b>${label}</b>${q ? html` – „${q}“` : ''}</div>` : ''}<div class="bc-rows">${s.options.map((o, i) => html`<div class="bc-row"><span class="bc-l">${o}</span>${stepper(`data-g="${g}" data-i="${i}"`, cnt[i] || 0, o)}</div>`)}</div>`)}</div>`;
    }
    if (s.type === 'scale') {
      const p = prefs[s.id] || (prefs[s.id] = {}), n = s.statements.length;
      if (p.bresult) return html`<div class="bnav"><button type="button" class="btn big" data-action="bscale" data-v="count">${ic('users')}Weiter zählen</button></div>`;
      const i = Math.min(p.bidx || 0, n - 1), cnt = ((a.items || [])[i] || {}).counts || {};
      return html`<div class="bview bscalev"><div class="bstep"><span>Aussage ${i + 1} von ${n} · Handzeichen zählen</span></div><div class="bstate anim">${s.statements[i]}</div>
        <div class="bsteps n${s.steps}">${Array.from({ length: s.steps }, (_, k) => html`<div class="bstepc"><span class="bstep-k">${k + 1}</span><small>${k === 0 ? s.minLabel : k === s.steps - 1 ? s.maxLabel : ''}</small>${stepper(`data-i="${i}" data-k="${k}"`, cnt[k + 1] || 0, `Stufe ${k + 1}`)}</div>`)}</div>
        <div class="bnav">${i > 0 ? html`<button type="button" class="btn big" data-action="bscale" data-v="prev">${ic('arrowl')}Vorige Aussage</button>` : ''}${i + 1 < n ? html`<button type="button" class="btn primary big" data-action="bscale" data-v="next">Nächste Aussage${ic('arrow')}</button>` : ''}<button type="button" class="btn${i + 1 < n ? '' : ' primary'} big" data-action="bscale" data-v="result">${ic('bars')}Auswertung zeigen</button></div></div>`;
    }
    if (s.type === 'scaleOLD') {
      return html`<div class="bcount card anim"><div class="bc-h">${ic('users')}<b>Handzeichen zählen</b><small>Je Aussage: Wie viele wählen welche Stufe? (${s.minLabel} = 1 … ${s.maxLabel} = ${s.steps})</small></div>
        ${s.statements.map((st, i) => { const cnt = ((a.items || [])[i] || {}).counts || {}; return html`<div class="bc-scale"><span class="bc-l">${st}</span><div class="bc-steps">${Array.from({ length: s.steps }, (_, k) => html`<span class="bc-cell"><small>${k + 1}</small>${stepper(`data-i="${i}" data-k="${k}"`, cnt[k + 1] || 0, `${st}, Stufe ${k + 1}`)}</span>`)}</div></div>`; })}</div>`;
    }
    if (s.type === 'wordcloud' || s.type === 'open' || s.type === 'ask') {
      const wc = s.type === 'wordcloud', qs = s.type === 'ask';
      return html`<form class="badd card anim" data-action="badd"><label for="baddIn">${ic(wc ? 'cloud' : qs ? 'mic' : 'chat')}<b>${wc ? 'Begriff hinzufügen' : qs ? 'Frage hinzufügen' : 'Antwort hinzufügen'}</b></label><input class="field" id="baddIn" maxlength="${wc ? 25 : s.maxLength}" autocomplete="off" placeholder="${wc ? 'Begriff eintippen …' : qs ? 'Frage eintippen …' : 'Antwort eintippen …'}"><button class="btn primary">${ic('plus')}Hinzufügen</button></form>`;
    }
    return '';
  }
  function currentCounts(s) {
    const a = S.aggs[s.id] || {}, arr = (cnt) => s.options.map((_, i) => (cnt || {})[i] || 0);
    if (s.type === 'poll') return s.splitA ? { a: arr((a.A || {}).counts), b: arr((a.B || {}).counts) } : arr(a.counts);
    return s.statements.map((_, i) => Array.from({ length: s.steps }, (_, k) => (((a.items || [])[i] || {}).counts || {})[k + 1] || 0));
  }

  // ---------- Zeichnen ----------
  function render() {
    const s = cur(), sec = secOf(s), col = colorOf(sec.color), fresh = s.id !== lastId;
    applyTheme($('app'), S.lesson.theme, col);
    $('hchap').textContent = S.lesson.title;
    $('hsec').innerHTML = String(html`${ic(sec.icon)}<span>${sec.name}</span>`);
    const idx = S.lesson.slides.indexOf(s), n = S.lesson.slides.length;
    $('hnum').innerHTML = `<b>${idx + 1}</b> / ${n}`;
    $('pbar').style.width = `${((idx + 1) / n) * 100}%`;
    $('tabs').innerHTML = String(html`${S.lesson.sections.filter((x) => S.lesson.slides.some((y) => y.section === x.id)).map((x) => html`<button class="${x.id === sec.id ? 'on' : ''}" style="--tc:${colorOf(x.color).c}" data-action="sec" data-id="${x.id}" role="tab" aria-selected="${String(x.id === sec.id)}"><i></i>${x.name}</button>`)}`);
    $('dots').innerHTML = String(html`<select id="jump" aria-label="Folie wählen" data-change="jump">${S.lesson.sections.map((x) => html`<optgroup label="${x.name}">${S.lesson.slides.map((y, j) => (y.section === x.id ? html`<option value="${y.id}" ${y.id === s.id ? 'selected' : ''}>${j + 1}. ${y.title}</option>` : ''))}</optgroup>`)}</select>`);
    $('prev').disabled = idx === 0; const more = idx === n - 1 && nextOptions().length > 0; // letzte Folie: weiter in der Themenserie
    $('next').disabled = idx === n - 1 && !more;
    $('next').classList.toggle('nextseries', more);
    $('next').title = more ? 'Weiter mit dem nächsten Thema der Themenserie' : '';
    $('next').firstElementChild.textContent = more ? 'Nächstes Thema' : 'Weiter';
    renderRoom();
    renderBody(fresh);
    if (fresh) { lastId = s.id; const t = $('tabs').querySelector('.on'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }

  function statsStrip(s) {
    const own = SELF.includes(s.type) || ['task', 'gap', 'scale', 'wordcloud', 'open', 'rank', 'ask'].includes(s.type) || (s.type === 'lab' && s.devices !== false && !isBoard());
    // Tafelmodus: bei jeder Aufgabe das Glücksrad und wer gerade dran ist; keine Zählung „n von m Geräten“
    if (isBoard()) {
      if (!TYPES[s.type].accept) return '';
      const ss = boardSession(), wheel = ss && ss.students.length;
      if (!wheel && !own) return '';
      return html`<div class="stats board" id="stats">${wheel ? html`<button class="btn primary" data-action="wheel" title="Glücksrad drehen (Taste G)">${ic('refresh')}Wer ist dran?</button>${ss.current ? html`<span class="whonow">${ic('user')}An der Tafel: <b>${ss.current}</b></span>` : ''}` : ''}${own ? html`<div class="stat-actions"><button class="btn" data-action="reset">${ic('refresh')}${BOARD_TASKS.includes(s.type) ? 'Nochmal' : 'Zurücksetzen'}</button></div>` : ''}</div>`;
    }
    if (!own) return '';
    const a = S.aggs[s.id] || {}, done = a.done || 0, p = prefs[s.id] || {};
    return html`<div class="stats" id="stats"><div class="stat">${ring(S.online ? done / S.online : 0, `pr:${s.id}`, 42)}<div><b>${done}</b> von ${S.online}<small>${s.type === 'task' ? 'fertig' : s.type === 'gap' ? 'haben alle Lücken richtig' : s.type === 'puzzle' ? 'haben alles gefunden' : SELF.includes(s.type) ? 'fertig' : s.type === 'lab' ? 'haben abgegeben' : 'haben geantwortet'}</small></div></div>
      ${SELF.includes(s.type) && a.total ? html`<div class="stat plain"><div><span class="big">${fmt((a.ok / a.total) * 100)} %</span><small>im Schnitt richtig</small></div></div>` : ''}
      <div class="stat-actions">${SELF.includes(s.type) ? html`<div class="segctl viewctl" role="group" aria-label="Ansicht"><button class="${!p.eval && !p.sol ? 'on' : ''}" data-action="viewTask" aria-pressed="${String(!p.eval && !p.sol)}">Aufgabe</button><button class="${p.sol ? 'on' : ''}" data-action="solution" aria-pressed="${String(!!p.sol)}" title="Die richtige Lösung zeigen (Taste L)">${ic('check')}Lösung</button><button class="${p.eval ? 'on' : ''}" data-action="eval" aria-pressed="${String(!!p.eval)}" title="Diagramm: So hat die Klasse geantwortet (Taste A)">${ic('bars')}Auswertung</button></div>` : ''}<button class="btn" data-action="reset">${ic('refresh')}Zurücksetzen</button></div></div>`;
  }

  function renderBody(fresh) {
    const s = cur(), R = RENDER[s.type], sec = secOf(s);
    if (fresh) { chartReset(s.id); resetSegs(`${s.id}|`); resetRings(`:${s.id}`); }
    CH.ctx = s.id; CH.seq = 0;
    if (!fresh && R.keepHost && R.keepHost(content, s, local[s.id], ctxFor(s))) { reportView(); return; } // eingebettete Website und laufendes Video nicht neu laden
    const snap = !fresh && R.snap ? R.snap(content) : null;
    const changed = (S.changed || []).includes(s.id);
    let body;
    const board = isBoard();
    try { if (board && BOARD_TASKS.includes(s.type)) { const bc = boardCtx(s); body = html`${s.type === 'task' ? timerBar(s, ctxFor(s)) : ''}<div class="boardtask">${boardView(s) ? boardView(s).view(s, bc) : R.student(bc.p.data, bc)}</div>`; } else if (board && s.type === 'scale' && !(prefs[s.id] || {}).bresult) body = boardInput(s); // Skala: erst zählen (eine Aussage nach der anderen), dann die Auswertung
      else body = html`${R.host(s, ctxFor(s))}${board ? boardInput(s) : ''}`; } catch (e) { console.error(e); body = html`<div class="warn">${ic('alert')}<span>Diese Folie konnte nicht angezeigt werden. Bitte im Editor prüfen.</span></div>`; }
    content.classList.toggle('enter', fresh);
    content.classList.toggle('solview', solOn(s));
    const head = s.type === 'title' ? '' : shead(s.title, secCol(sec));
    const rest = html`${changed ? html`<div class="warn anim">${ic('alert')}<span>Diese Folie wurde seit dem gespeicherten Stand geändert – die alten Ergebnisse passen eventuell nicht mehr.</span><button class="btn" data-action="reset">Ergebnisse verwerfen</button></div>` : ''}${statsStrip(s)}${body}`;
    content.innerHTML = String(withGraphic(head, rest, s.type === 'title' || s.type === 'label' ? null : s.graphic, mediaUrl));
    if (R.flip && snap) R.flip(content, snap);
    fit(content);
    animWidths(content);
    if (focusAdd) { focusAdd = false; const inp = $('baddIn'); if (inp) inp.focus(); }
    if (s.type === 'video') videoAttach(content, reportView);
    reportView();
  }
  // Teil-Aktualisierung (Live-Daten): Auftritt nicht wiederholen
  const refresh = () => { content.classList.remove('enter'); renderBody(false); };

  function renderRoom() {
    $('app').classList.toggle('board', isBoard());
    if (isBoard()) { // an der Tafel: Glücksrad statt Beitritt, keine Geräte-Anzeigen
      const sess = boardSession(), s = cur(), teams = S.board.teams, onQuiz = s.type === 'quiz' && teams.length > 0;
      $('hroom').innerHTML = String(html`<span class="boardbadge" title="Tafelmodus: ohne Geräte der Klasse">${ic('monitor')}An der Tafel</span>
        ${onQuiz ? html`<button class="hbtn teambadge" data-action="nextTeam" title="Dieses Team ist dran – antippen, um zum nächsten Team zu wechseln">${ic('users')}<span>Dran: <b>${teams[S.board.turn]}</b></span></button>` : ''}
        ${sess && sess.students.length ? html`<button class="hbtn hprimary" data-action="wheel" title="Glücksrad: Wer kommt an die Tafel? (Taste G)">${ic('refresh')}<span>Wer ist dran?</span></button>${sess.current ? html`<span class="whobadge" title="Zuletzt gezogen">${ic('user')}<b>${sess.current}</b></span>` : ''}` : ''}
        <button class="hbtn${S.slot ? ' saved' : ''}" data-action="states" title="Stand speichern oder laden">${ic('save')}<span>${S.slot ? S.slot.name : 'Speichern'}</span></button>
        <button class="hbtn" data-action="moderation" title="Moderationsfenster (z. B. am Laptop, während die Tafel die Folie zeigt)">${ic('settings')}<span>Moderation</span></button>${remoteBtn()}
        <button class="hbtn" data-action="full" title="${full ? 'Vollbild beenden (F11 oder Esc)' : 'Vollbild (F11)'}" aria-label="${full ? 'Vollbild beenden' : 'Vollbild'}" aria-pressed="${full ? 'true' : 'false'}">${ic(full ? 'shrink' : 'expand')}</button>
        <button class="hbtn" data-action="exit" title="Präsentation beenden">${ic('x')}</button>`);
      return;
    }
    $('hroom').innerHTML = String(html`<span class="livebadge"><span class="pulse"></span><b>${S.online}</b> online</span>${awayBadge(S.away)}${lockBadge(S.locked)}
      <button class="hbtn" data-action="join" title="Link und QR-Code zum Mitmachen">${ic('qr')}<span>Beitreten</span></button>
      <button class="hbtn${S.slot ? ' saved' : ''}" data-action="states" title="${S.slot ? `Stand „${S.slot.name}“ – wird automatisch gespeichert${savedAt ? `, zuletzt um ${new Date(savedAt).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'Stand speichern oder laden'}">${ic('save')}<span>${S.slot ? S.slot.name : 'Speichern'}</span></button>
      <button class="hbtn" data-action="moderation" title="Moderationsfenster (z. B. am Laptop, während der Beamer die Folie zeigt)">${ic('settings')}<span>Moderation</span></button>${remoteBtn()}
      <button class="hbtn tglh${S.sync ? ' on' : ''}" data-action="sync" title="Alle Geräte zeigen dieselbe Folie wie vorne"><span class="sw"></span><span>Alle folgen</span></button>
      <button class="hbtn" data-action="full" title="${full ? 'Vollbild beenden (F11 oder Esc)' : 'Vollbild – am Beamer ist nur Plenum zu sehen (F11)'}" aria-label="${full ? 'Vollbild beenden' : 'Vollbild'}" aria-pressed="${full ? 'true' : 'false'}">${ic(full ? 'shrink' : 'expand')}</button>
      <button class="hbtn" data-action="exit" title="Präsentation beenden">${ic('x')}</button>`);
  }

  // ---------- Vollbild (im Programmfenster über den Hauptprozess, im Browser über die Fullscreen-API) ----------
  const appFull = window.plenumApp?.fullScreen ? window.plenumApp : null;
  const setFull = (on) => { if (on === full) return; full = on; if (S) { renderRoom(); reportView(); } };
  const onDocFull = () => { if (!appFull) setFull(!!document.fullscreenElement); };
  document.addEventListener('fullscreenchange', onDocFull);
  const offFull = appFull?.onFullScreen?.(setFull);
  if (appFull) appFull.fullScreen('get').then(setFull, () => {}); else onDocFull();
  function toggleFull() {
    if (appFull) appFull.fullScreen('toggle').then(setFull, () => {});
    else if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => toast('Vollbild ist hier nicht möglich', 'err'));
  }
  function leaveFull() {
    if (appFull) appFull.fullScreen('off').catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // ---------- Fernbedienung (Smartphone der Lehrkraft) ----------
  let remotePaired = false;
  socket.emit('host:remoteInfo', (r) => { if (r && r.paired) { remotePaired = true; renderRoom(); } });
  // Was vorne gerade zu sehen ist (Video läuft, Diagrammart, Vollbild …): Die Fernbedienung zeigt ihre Knöpfe danach. Keine Inhalte, keine Namen.
  let lastView = '';
  function reportView() {
    if (!S || !alive) return;
    const s = cur(), p = prefs[s.id] || {}, l = local[s.id] || {}, ss = isBoard() ? boardSession() : null;
    const v = { slideId: s.id, full: !!full, join: !!$('joinov'), wheel: !!(ss && ss.students.length && TYPES[s.type].accept) };
    if (s.type === 'video') Object.assign(v, { play: !!l.play }, l.play ? videoState(content) : {});
    if (s.type === 'web') v.show = !!l.show;
    if (s.type === 'poll') Object.assign(v, { chart: p.type || '', pct: !!p.pct, cmp: !!p.cmp, cut: !!p.cut, reveal: !!p.reveal });
    if (s.type === 'gap') { const g = l.gap || {}; v.gapAll = !!g.all; v.gaps = Object.keys(g).filter((k) => k !== 'all' && g[k]).length; }
    if (s.type === 'scale' && isBoard()) { v.bidx = Math.min(p.bidx || 0, s.statements.length - 1); v.bresult = !!p.bresult; }
    if (SELF.includes(s.type)) { v.sol = !!p.sol; v.eval = !!p.eval; }
    const j = JSON.stringify(v);
    if (j === lastView) return;
    lastView = j; socket.emit('host:view', v);
  }
  // Befehle der Fernbedienung für dieses Fenster – der Dienst lässt nur eine feste Liste durch
  function remoteCmd(d) {
    if (!S || !d) return;
    const s = cur(), c = d.cmd, a = d.arg;
    if (c === 'full') return toggleFull();
    if (c === 'join') { if ($('joinov')) closeOv(); else if (!isBoard() && !ovOpen()) showJoin(); return; }
    if (d.slideId !== s.id) return;
    const H = RENDER[s.type].hostActions || {}, p = prefs[s.id] || (prefs[s.id] = {}), l = local[s.id] || (local[s.id] = {});
    if (c === 'resetLocal') { delete blocal[s.id]; delete p.bidx; delete p.bresult; delete p.boardResult; S.changed = (S.changed || []).filter((x) => x !== s.id); renderBody(isBoard()); }
    else if (c === 'wheel') { const ss = boardSession(); if (isBoard() && ss && ss.students.length && !ovOpen()) actions.wheel(); }
    else if (s.type === 'video' && c === 'videoPlay') { if (!l.play) H.play(null, ctxFor(s)); }
    else if (s.type === 'video' && c === 'videoStop') { if (l.play) H.stop(null, ctxFor(s)); }
    else if (s.type === 'video' && /^video(Pause|Seek|Mute)$/.test(c)) { if (l.play) videoCtl(content, c, a); }
    else if (s.type === 'web' && (c === 'webShow' || c === 'webHide')) { if (s.embed && !!l.show !== (c === 'webShow')) H[c === 'webShow' ? 'show' : 'hide'](null, ctxFor(s)); }
    else if (s.type === 'poll' && c === 'chart') { if (['bar', 'hbar', 'pie'].includes(a)) { p.type = a; renderBody(false); } }
    else if (s.type === 'poll' && ['pct', 'cmp', 'cut', 'reveal'].includes(c)) { p[c] = !p[c]; renderBody(false); }
    else if (s.type === 'gap' && !isBoard() && (c === 'gapNext' || c === 'gapAll')) {
      const n = (String(s.text || '').match(/\[\[[^\]]+\]\]/g) || []).length; let g = l.gap || (l.gap = {});
      const open = (i) => !!(g.all || g[i]), all = Array.from({ length: n }, (_, i) => i).every(open);
      if (c === 'gapAll') { if (all) { l.gap = {}; l.seen = {}; } else g.all = true; } // noch einmal antippen: wieder verdecken
      else { const i = Array.from({ length: n }, (_, k) => k).find((k) => !open(k)); if (i !== undefined) g[i] = true; }
      renderBody(false);
    }
    else if (s.type === 'scale' && isBoard() && c === 'scaleStep' && ['next', 'prev', 'result', 'count'].includes(a)) { if (a !== 'next' || (p.bidx || 0) + 1 < s.statements.length) actions.bscale({ dataset: { v: a } }); }
    reportView();
  }
  const remoteBtn = () => html`<button class="hbtn${remotePaired ? ' saved' : ''}" data-action="remote" title="${remotePaired ? 'Fernbedienung ist verbunden – anklicken zum Trennen' : 'Präsentation mit dem Smartphone steuern'}">${ic('phone')}<span>${remotePaired ? 'Fernbedienung verbunden' : 'Fernbedienung'}</span></button>`;
  async function showRemote() {
    if (remotePaired) {
      if (await ask('Fernbedienung trennen?', 'Das Smartphone kann die Präsentation dann nicht mehr steuern. Du kannst es jederzeit neu koppeln.', { ok: 'Trennen', danger: true })) socket.emit('host:remoteClose');
      return;
    }
    try { Object.assign(info, await api('/info')); } catch { /* alte Daten verwenden */ }
    const base = joinUrl();
    if (!base) { toast('Dieser Computer ist mit keinem Netzwerk verbunden.', 'err'); return; }
    const r = await new Promise((res) => socket.emit('host:remoteOpen', (x) => res(x || { ok: false })));
    if (!r.ok) { toast('Die Fernbedienung lässt sich gerade nicht koppeln.', 'err'); return; }
    const u = `${base}/remote#k=${r.key}`;
    overlay(html`<div class="ov-ic">${ic('phone')}</div><h2>Fernbedienung koppeln</h2>
      <div class="joinbox"><div class="jl"><p class="ov-sub">Scanne den QR-Code mit <b>deinem</b> Smartphone. Es steuert dann diese Präsentation: blättern, Notizen lesen, Lösung und Auswertung, Quiz, Video, Timer, Diagramme, Antworten freigeben – und jederzeit eine Zwischenfrage stellen.</p>
        <p class="ov-sub">Ohne Kamera: am Smartphone <b>${base.replace('http://', '')}/remote</b> öffnen und diesen Code eintippen:</p>
        <div class="rccode" aria-label="Code">${r.code.slice(0, 3)} ${r.code.slice(3)}</div>
        <div class="ov-net">${ic('lock')}Der Code gilt ${Math.round(r.ttl / 60000)} Minuten und nur für das erste Gerät, das sich verbindet. Meldet Plenum „Fernbedienung verbunden“, ohne dass es dein Smartphone ist: oben anklicken und trennen.</div>
        <div class="ov-net">${ic('wifi')}Das Smartphone muss im selben Netzwerk (WLAN) sein wie dieser Computer.</div></div>
      <div class="jq"><img class="qrimg" src="/api/host/qr?u=${encodeURIComponent(u)}" alt="QR-Code zum Koppeln der Fernbedienung"></div></div>
      <div class="ov-actions"><button class="btn" data-action="close">Schließen</button></div>`, { wide: true });
  }
  // ---------- Steuerung ----------
  // Tafelmodus: Mit jeder neuen Folie ist niemand mehr „dran“ – das Glücksrad wird für jede Aufgabe neu gedreht
  const clearWho = () => { const ss = boardSession(); if (ss) ss.current = ''; };
  function goto(id) { if (!S.lesson.slides.some((s) => s.id === id)) return; if (id !== S.slideId) clearWho(); S.slideId = id; S.locked = 0; socket.emit('host:slide', id); render(); content.scrollTop = 0; }
  const go = (d) => { const i = S.lesson.slides.indexOf(cur()) + d; if (i >= 0 && i < S.lesson.slides.length) goto(S.lesson.slides[i].id); else if (d > 0 && nextOptions().length) askNext(false); };

  async function showJoin() {
    try { Object.assign(info, await api('/info')); } catch { /* Netz geändert? alte Daten verwenden */ }
    const u = joinUrl(), list = urls();
    const body = u ? html`<div class="joinbox"><div class="jl"><p class="ov-sub">Öffnet den Link im Browser oder scannt den QR-Code – auf dem Handy, Tablet oder Laptop.</p>
        <div class="urlbox"><span class="url"><small>http://</small>${u.replace('http://', '')}</span><button class="btn primary" data-action="copy">${ic('copy')}Kopieren</button></div>
        <div class="sharerow"><span>Link an die Klasse schicken:</span><button class="btn" data-action="share" data-to="teams" title="Öffnet Teams im Browser dieses Computers – dort die Klasse auswählen">${ic('send')}Teams</button><button class="btn" data-action="share" data-to="classroom" title="Öffnet Google Classroom im Browser dieses Computers – dort den Kurs auswählen">${ic('send')}Classroom</button></div>
        ${list.length > 1 ? html`<label class="adapter">${ic('wifi')}Netzwerk: <select data-change="adapter">${list.map((x) => html`<option value="${x.address}" ${x.url === u ? 'selected' : ''}>${x.name} (${x.address})</option>`)}</select></label>` : ''}
        <div class="ov-net">${ic('wifi')}Alle Geräte müssen im selben Netzwerk (WLAN) sein wie dieser Computer.</div>
        <button class="btn" data-action="testStudent">${ic('phone')}Schüleransicht testen</button></div>
      <div class="jq"><img class="qrimg" src="/api/host/qr?u=${encodeURIComponent(u)}" alt="QR-Code zum Beitreten: ${u}"></div></div>`
      : html`<div class="warn">${ic('alert')}<span>Dieser Computer ist mit keinem Netzwerk verbunden. Verbinde ihn mit dem WLAN oder LAN und öffne dieses Fenster erneut.</span></div>`;
    overlay(html`<div class="ov-ic">${ic('users')}</div><h2 id="joinov">Teilnehmen</h2>${body}<div><button class="btn close" data-action="close">Schließen</button></div>`, { wide: true, onclose: () => setTimeout(reportView, 0) });
    reportView();
  }

  function showStates() {
    socket.emit('host:states', (list) => {
      const rows = (list || []).map((x) => { const sl = S.lesson.slides.find((y) => y.id === x.slideId), curr = S.slot && S.slot.id === x.id;
        return html`<div class="slot${curr ? ' cur' : ''}"><div class="slot-i">${ic(x.id === '_auto' ? 'refresh' : 'save')}</div><div class="slot-b"><div class="slot-n">${x.name}${curr ? html` <span class="etag">aktuell</span>` : ''}</div><div class="slot-m">${whenStr(x.savedAt)}${sl ? ` · ${sl.title}` : ''} · ${x.votes} Antworten</div></div>
          <div class="slot-a">${curr ? '' : html`<button class="btn" data-action="loadState" data-id="${x.id}">Laden</button>`}${x.id === '_auto' ? '' : html`<button class="btn icon danger" title="Löschen" data-action="delState" data-id="${x.id}" data-name="${x.name}">${ic('trash')}</button>`}</div></div>`; });
      overlay(html`<div class="ov-ic">${ic('save')}</div><h2>Stand speichern</h2><p class="ov-sub">Sichert Folie, Abstimmungen und Ergebnisse – zum Beispiel für jede Klasse einen eigenen Stand. Mit Namen wird danach laufend automatisch gespeichert.</p>
        <form class="saveform" data-action="saveState"><input class="field" name="n" maxlength="40" required placeholder="Name, z. B. Klasse 4a" value="${S.slot ? S.slot.name : ''}" aria-label="Name des Stands"><button class="btn primary">${ic('save')}Speichern</button></form>
        <div class="slots-h">Gespeicherte Stände dieser Lektion</div><div class="slots">${rows.length ? rows : html`<div class="slot-empty">Noch keine gespeicherten Stände.</div>`}</div>
        <div class="ov-actions"><button class="btn" data-action="clearRoom">${ic('plus')}Neu beginnen</button><button class="btn" data-action="pdfResults" title="Folien mit den Ergebnissen dieser Stunde als PDF speichern">${ic('file')}Ergebnisse als PDF</button>${isBoard() ? (boardSession() && boardSession().students.length ? html`<button class="btn" data-action="childPdf" title="Wer hat an der Tafel was geantwortet – richtig oder falsch (erster Versuch)">${ic('users')}Ergebnisse je Kind (PDF)</button>` : '') : S.lesson.slides.some((x) => CHECK_TYPES.includes(x.type)) ? html`<button class="btn" data-action="childPdf" title="Aufgaben und Quizfragen: richtig oder falsch je Spitzname. Umfragen, Skalen, Wortwolken und offene Antworten bleiben anonym.">${ic('users')}Ergebnisse je Spitzname (PDF)</button>` : ''}<button class="btn" data-action="close">Schließen</button></div>`, { wide: true });
    });
  }
  const applyState = (r) => { if (r && r.presenting !== undefined) { const keepId = r.slideId; S = { ...S, ...r }; S.slideId = keepId; Object.values(S.aggs || {}).forEach(stampTimer); for (const k in local) delete local[k]; for (const k in blocal) delete blocal[k]; Object.values(prefs).forEach((p) => { delete p.bidx; delete p.bresult; delete p.boardResult; }); lastId = null; render(); renderQuick(); } };

  // Ansicht einer Aufgabe: '' = Aufgabe, 'sol' = Lösung, 'eval' = Auswertung (Diagramm); dieselbe noch einmal = zurück zur Aufgabe
  function setView(v) { const s = cur(); if (!SELF.includes(s.type) || isBoard()) return; const p = prefs[s.id] || (prefs[s.id] = {}), on = v && !p[v]; p.eval = on && v === 'eval'; p.sol = on && v === 'sol'; resetSegs(`${s.id}|`); renderBody(true); }
  const actions = {
    prev: () => go(-1), next: () => go(1),
    sec: (el) => { const f = S.lesson.slides.find((x) => x.section === el.dataset.id); if (f) goto(f.id); },
    sync: () => { S.sync = !S.sync; socket.emit('host:sync', S.sync); renderRoom(); },
    join: showJoin, states: showStates, close: closeOv, full: toggleFull,
    quickStop: () => socket.emit('host:quickStop'),
    // Tafelmodus: Übersicht, welches Kind was (beim ersten Versuch) geantwortet hat – das PDF entsteht nur auf diesem Computer
    childPdf: async () => {
      closeOv();
      if (!window.plenumApp || !window.plenumApp.exportPdf) return toast('Der PDF-Export ist nur in der Plenum-App verfügbar.', 'err');
      // an der Tafel: Protokoll aus dem Programmfenster (Namen der Klassenliste); mit Geräten: Auswertung je Spitzname vom Dienst
      const rep = isBoard() ? boardReport(S.lesson.title) : await new Promise((res) => socket.emit('host:report', (r) => res(r && r.ok ? r : { rows: [] })));
      if (!rep.rows.length) return toast(isBoard() ? 'Es wurde noch keine Aufgabe an der Tafel gelöst.' : 'Es gibt noch keine Antworten zu Aufgaben oder Quizfragen.');
      let r;
      try { r = await window.plenumApp.exportPdf({ report: rep, name: `${S.lesson.title} – Ergebnisse je ${isBoard() ? 'Kind' : 'Spitzname'}${rep.className ? ` ${rep.className}` : ''}` }); } catch (e) { r = { ok: false, error: e.message }; }
      if (!r || r.canceled) return;
      if (!r.ok) return toast(r.error || 'Das PDF konnte nicht erstellt werden.', 'err');
      overlay(html`<div class="ov-ic">${ic('check')}</div><h2>PDF gespeichert</h2><p class="ov-sub">${r.path}</p><p class="muted small">${isBoard() ? 'Die Datei enthält die Namen der Kinder' : 'Die Datei enthält die Spitznamen der Kinder und ihre Antworten'} – bitte entsprechend aufbewahren.</p><div class="ov-actions"><button class="btn" data-action="close">Schließen</button><button class="btn primary" data-action="openPdf">${ic('file')}Öffnen</button></div>`);
    },
    openPdf: () => { closeOv(); window.plenumApp.openPdf(); },
    pdfResults: async () => { closeOv(); const { showPdfExport } = await import('../editor/pdf.js'); showPdfExport({ api, lessonId: S.lesson.id, title: S.lesson.title, live: true, preset: { variant: 'results', state: '_live' } }); },
    copy: async (el) => { if (await copyText(joinUrl())) el.innerHTML = String(html`${ic('check')}Kopiert`); else toast('Kopieren nicht möglich – den Link bitte abschreiben', 'err'); },
    // Link über Teams oder Classroom verteilen: öffnet nur am Computer der Lehrkraft den Teilen-Dialog des Dienstes; übergeben werden der Link und ein fester Hinweistext
    share: (el) => {
      const u = joinUrl(); if (!u) return;
      const text = 'Plenum – hier mitmachen (nur im Schul-WLAN)';
      window.open(el.dataset.to === 'teams'
        ? `https://teams.microsoft.com/share?href=${encodeURIComponent(u)}&msgText=${encodeURIComponent(text)}&referrer=Plenum`
        : `https://classroom.google.com/share?url=${encodeURIComponent(u)}&title=${encodeURIComponent(text)}`, '_blank', 'noopener');
    },
    testStudent: () => { window.open(`http://127.0.0.1:${info.port}/`, '_blank', 'width=420,height=860'); },
    remote: showRemote,
    moderation: () => { window.open('/host#/moderation', 'plenum-moderation', 'width=1100,height=760'); },
    eval: () => setView('eval'), solution: () => setView('sol'), viewTask: () => setView(''),
    // Tafelmodus
    wheel: () => { const s = cur(); showWheel({ team: s.type === 'quiz' && S.board && S.board.teams.length ? S.board.turn : -1, onPick: () => { renderRoom(); renderBody(false); } }); },
    nextTeam: () => { if (S.board && S.board.teams.length) socket.emit('host:boardTeam', (S.board.turn + 1) % S.board.teams.length); },
    bcount: (el) => {
      const s = cur(), counts = currentCounts(s), d = +el.dataset.d, i = +el.dataset.i, bump = (v) => Math.max(0, Math.min(99, v + d));
      if (s.type === 'poll') { if (s.splitA) counts[el.dataset.g][i] = bump(counts[el.dataset.g][i]); else counts[i] = bump(counts[i]); } else counts[i][+el.dataset.k] = bump(counts[i][+el.dataset.k]);
      socket.emit('host:boardCounts', { slideId: s.id, counts });
    },
    bscale: (el) => { const s = cur(), p = prefs[s.id] || (prefs[s.id] = {}), v = el.dataset.v; if (v === 'next') p.bidx = (p.bidx || 0) + 1; else if (v === 'prev') p.bidx = Math.max(0, (p.bidx || 0) - 1); else p.bresult = v === 'result'; renderBody(true); },
    badd: (el) => {
      const s = cur(), inp = el.querySelector('input'), v = inp.value.trim();
      if (!v) return;
      socket.emit('host:boardAdd', { slideId: s.id, data: s.type === 'wordcloud' ? { words: [v] } : { text: v } }, (r) => { if (!r || !r.ok) toast((r && r.error) || 'Das konnte nicht hinzugefügt werden.', 'err'); });
      inp.value = ''; focusAdd = true; inp.focus();
    },
    boardQuiz: (el) => {
      const s = cur();
      socket.emit('host:boardAnswer', { slideId: s.id, data: { choice: +el.dataset.i } }, (r) => {
        if (!r || !r.ok) return toast('Die Antwort wurde nicht gezählt. Läuft die Frage noch?', 'err');
        (prefs[s.id] || (prefs[s.id] = {})).boardResult = { team: r.team >= 0 ? S.board.teams[r.team] : '', right: r.right, points: r.points, choice: +el.dataset.i };
        logBoard({ no: S.lesson.slides.indexOf(s) + 1, slide: s.title, kind: TYPES.quiz.label, task: s.question, answer: `${s.options[+el.dataset.i].text}${r.team >= 0 ? ` (${S.board.teams[r.team]})` : ''}`, right: r.right });
        refresh(); // die Auswertung kam schon vor dieser Bestätigung an
      });
    },
    reset: async () => { if (await ask('Ergebnisse zurücksetzen?', 'Die Antworten zu dieser Folie werden gelöscht. Die Klasse kann sie noch einmal beantworten.', { ok: 'Zurücksetzen', danger: true })) { const s = cur(); delete blocal[s.id]; if (prefs[s.id]) { delete prefs[s.id].bidx; delete prefs[s.id].bresult; delete prefs[s.id].boardResult; } socket.emit('host:reset', s.id); if (isBoard()) renderBody(true); S.changed = (S.changed || []).filter((x) => x !== s.id); } },
    quiz: (el) => { if (el.dataset.q === 'start' && prefs[cur().id]) delete prefs[cur().id].boardResult; socket.emit('host:quiz', { slideId: cur().id, action: el.dataset.q }); },
    moderate: (el) => socket.emit('host:moderate', { slideId: cur().id, action: el.dataset.mod, key: el.dataset.key }),
    timer: (el) => socket.emit('host:timer', { slideId: cur().id, action: el.dataset.t }),
    loadState: (el) => socket.emit('host:loadState', el.dataset.id, (r) => { if (r && r.ok) { closeOv(); applyState(r); toast('Stand geladen'); } else toast('Der Stand konnte nicht geladen werden.', 'err'); }),
    delState: async (el) => { if (await ask(`Stand „${el.dataset.name}“ löschen?`, 'Das lässt sich nicht rückgängig machen.', { ok: 'Löschen', danger: true })) socket.emit('host:deleteState', el.dataset.id, (r) => { if (r && r.ok) { S.slot = r.slot; renderRoom(); } showStates(); }); else showStates(); },
    saveState: (el) => socket.emit('host:saveAs', el.querySelector('input').value, (r) => { if (r && r.ok) { S.slot = r.slot; savedAt = Date.now(); renderRoom(); showStates(); toast(`Gespeichert als „${r.slot.name}“`); } else toast(r?.error || 'Speichern nicht möglich', 'err'); }),
    clearRoom: async () => { if (await ask('Neu beginnen?', S.slot ? `„${S.slot.name}“ bleibt gespeichert.` : 'Der bisherige Stand wird als „Vor dem Neubeginn“ gesichert.', { ok: 'Neu beginnen' })) socket.emit('host:clearRoom', (r) => { if (r && r.ok) applyState(r); }); },
    exit: async () => {
      // Tafelmodus mit Antworten: vor dem Beenden die Übersicht je Kind anbieten (danach sind die Zuordnungen weg)
      if (isBoard() && boardLog().length && boardLog().some((r) => r.child)) {
        const go = await new Promise((res) => { const box = overlay(html`<h2>Präsentation beenden?</h2><p class="ov-sub">Der Stand bleibt gespeichert. Wer an der Tafel was geantwortet hat, merkt sich Plenum nur bis zum Beenden – speichere vorher die Übersicht, wenn du sie brauchst.</p><div class="ov-actions"><button class="btn" data-x="0">Abbrechen</button><span class="bs-go"><button class="btn" data-x="pdf">${ic('users')}Ergebnisse je Kind (PDF)</button><button class="btn primary" data-x="1">Beenden</button></span></div>`, { onclose: () => res('0') }); box.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (b) res(b.dataset.x); }); });
        if (go === 'pdf') return actions.childPdf();
        closeOv();
        if (go !== '1') return;
        return socket.emit('host:stop', () => (nextOptions().length ? askNext(true) : onExit()));
      }
      // Mit Geräten: Spitznamen gibt es nur, solange die Präsentation läuft – die Auswertung je Spitzname vorher anbieten
      if (!isBoard() && window.plenumApp && window.plenumApp.exportPdf && (S.players || []).length && S.lesson.slides.some((x) => CHECK_TYPES.includes(x.type) && S.aggs[x.id] && (S.aggs[x.id].done || S.aggs[x.id].n || S.aggs[x.id].students))) {
        const go = await new Promise((res) => { const box = overlay(html`<h2>Präsentation beenden?</h2><p class="ov-sub">Die Geräte der Klasse werden getrennt. Der Stand bleibt gespeichert – die Spitznamen aber nicht: Die Auswertung je Spitzname lässt sich nur jetzt noch speichern.</p><div class="ov-actions"><button class="btn" data-x="0">Abbrechen</button><span class="bs-go"><button class="btn" data-x="pdf">${ic('users')}Ergebnisse je Spitzname (PDF)</button><button class="btn primary" data-x="1">Beenden</button></span></div>`, { onclose: () => res('0') }); box.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (b) res(b.dataset.x); }); });
        if (go === 'pdf') return actions.childPdf();
        closeOv();
        if (go !== '1') return;
        return socket.emit('host:stop', () => (nextOptions().length ? askNext(true) : onExit()));
      }
      if (await ask('Präsentation beenden?', isBoard() ? 'Der Stand bleibt gespeichert.' : 'Die Geräte der Klasse werden getrennt. Der Stand bleibt gespeichert.', { ok: 'Beenden' })) socket.emit('host:stop', () => (nextOptions().length ? askNext(true) : onExit()));
    },
  };
  const changeActions = {
    jump: (el) => goto(el.value),
    adapter: async (el) => { adapter = el.value; try { await api('/settings', { method: 'PUT', body: { adapter } }); info.settings.adapter = adapter; } catch { /* egal */ } showJoin(); renderBody(false); },
  };
  // Typ-spezifische Aktionen: data-action="t:name"
  const typeAction = (el, e, kind) => {
    const name = el.dataset[kind].slice(2), s = cur();
    // Tafelmodus: Aufgaben reagieren wie am Schülergerät
    if (isBoard() && BOARD_TASKS.includes(s.type)) { const f = ((boardView(s) ? boardView(s).actions : RENDER[s.type].studentActions) || {})[name]; if (f) f(el, boardCtx(s), e); return; }
    const fn = (RENDER[s.type].hostActions || {})[name];
    if (fn) fn(el, ctxFor(s), e);
  };
  const handlers = new Proxy(actions, { get: (t, k) => (String(k).startsWith('t:') ? (el, e) => typeAction(el, e, 'action') : t[k]) });
  const chHandlers = new Proxy(changeActions, { get: (t, k) => (String(k).startsWith('t:') ? (el, e) => typeAction(el, e, 'change') : t[k]) });
  const undel = [delegate(document.body, 'click', handlers), delegate(document.body, 'submit', handlers), delegate(document.body, 'change', chHandlers, 'change')];

  let bdrag = null, noClick = 0;
  const onBDown = (e) => { const el = e.target.closest('[data-bdrag]'); if (!el || !isBoard() || e.button > 0) return; if (bdrag) return; bdrag = { el, v: el.dataset.bdrag, x: e.clientX, y: e.clientY, ghost: null, pid: e.pointerId }; };
  const onBMove = (e) => {
    if (!bdrag || e.pointerId !== bdrag.pid) return; // ein zweiter Finger zieht nicht mit
    if (!bdrag.ghost) {
      if (Math.hypot(e.clientX - bdrag.x, e.clientY - bdrag.y) < 10) return;
      const r = bdrag.el.getBoundingClientRect(), g = bdrag.el.cloneNode(true);
      g.classList.add('bghost'); g.style.width = `${r.width}px`; g.style.height = `${r.height}px`;
      document.body.appendChild(g); bdrag.ghost = g; bdrag.el.classList.add('dragging');
    }
    e.preventDefault();
    bdrag.ghost.style.left = `${e.clientX}px`; bdrag.ghost.style.top = `${e.clientY}px`;
    const over = document.elementFromPoint(e.clientX, e.clientY), t = over && over.closest('[data-bdrop]');
    content.querySelectorAll('.bover').forEach((x) => x.classList.remove('bover'));
    if (t) t.classList.add('bover');
  };
  const onBUp = (e) => {
    if (!bdrag || e.pointerId !== bdrag.pid) return;
    const d = bdrag; bdrag = null;
    if (!d.ghost) return; // nur angetippt → normales Klick-Ereignis
    d.ghost.remove(); d.el.classList.remove('dragging'); noClick = Date.now();
    if (e.type === 'pointercancel') { content.querySelectorAll('.bover').forEach((x) => x.classList.remove('bover')); return; } // abgebrochen: nichts ablegen
    const over = document.elementFromPoint(e.clientX, e.clientY), t = over && over.closest('[data-bdrop]'), s = cur();
    content.querySelectorAll('.bover').forEach((x) => x.classList.remove('bover'));
    if (t && BOARD[s.type] && BOARD[s.type].dragDrop) BOARD[s.type].dragDrop(boardCtx(s), d.v, t.dataset.bdrop);
  };
  // nach dem Ziehen kein Klick auf das Element unter dem Finger
  const onBClick = (e) => { if (Date.now() - noClick < 350 && e.target.closest('[data-bdrag],[data-bdrop]')) { e.stopPropagation(); e.preventDefault(); } };
  content.addEventListener('pointerdown', onBDown);
  window.addEventListener('pointermove', onBMove, { passive: false });
  window.addEventListener('pointerup', onBUp);
  window.addEventListener('pointercancel', onBUp);
  document.addEventListener('click', onBClick, true);
  const offBoardDrag = () => { window.removeEventListener('pointermove', onBMove); window.removeEventListener('pointerup', onBUp); window.removeEventListener('pointercancel', onBUp); document.removeEventListener('click', onBClick, true); document.querySelectorAll('.bghost').forEach((g) => g.remove()); };

  const onKey = (e) => {
    if (!S || ovOpen() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    if (/^[la]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && SELF.includes(cur().type) && !isBoard()) { e.preventDefault(); setView(/l/i.test(e.key) ? 'sol' : 'eval'); }
    if ((e.key === 'g' || e.key === 'G') && isBoard() && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); actions.wheel(); }
  };
  document.addEventListener('keydown', onKey);

  // Countdown-Anzeigen (Quiz) laufen lokal weiter
  const timerTick = setInterval(tickTimers, 500);
  const ticker = setInterval(() => document.querySelectorAll('[data-countdown]').forEach((el) => { const ms = Math.max(0, +el.dataset.countdown - Date.now()); const b = el.querySelector('b'); if (b) b.textContent = Math.ceil(ms / 1000); }), 250);

  // ---------- Live-Ereignisse ----------
  const on = (ev, fn) => { socket.on(ev, fn); return () => socket.off(ev, fn); };
  const offs = [
    on('quick', (q) => { if (!S) return; if (S.quick && (!q || q.id !== S.quick.id)) delete S.aggs[S.quick.id]; S.quick = q || null; if (q && q.agg) S.aggs[q.id] = q.agg; renderQuick(); }),
    on('agg', (d) => { if (!S) return; if (S.quick && d.slideId === S.quick.id) { S.aggs[d.slideId] = d.data; renderQuick(); return; } S.aggs[d.slideId] = stampTimer(d.data); if (d.data && typeof d.data.remainingMs === 'number') d.data.endsAt = Date.now() + d.data.remainingMs; /* Quiz: Ende fest merken, damit ein Neuzeichnen den Countdown nicht zurückstellt */ if (d.slideId === S.slideId) refresh(); }),
    on('online', (n) => { if (!S) return; S.online = n; renderRoom(); renderQuick(); const s = cur(); if (TYPES[s.type].live && !S.board) refresh(); }), // an der Tafel gibt es keine Geräte – Neuzeichnen würde dort nur Getipptes löschen
    on('away', (n) => { if (S && S.away !== n) { S.away = n; renderRoom(); } }),
    on('locked', (d) => { if (S && d.slideId === S.slideId && S.locked !== d.n) { S.locked = d.n; renderRoom(); } }),
    on('players', (p) => { if (S) S.players = p; }),
    on('saved', (d) => { savedAt = d.at; if (S) { S.slot = d.slot || S.slot; renderRoom(); } }),
    on('slideChanged', (d) => { if (S && d.slideId !== S.slideId) { clearWho(); S.slideId = d.slideId; S.locked = 0; render(); } }),
    on('syncChanged', (d) => { if (S) { S.sync = d.sync; renderRoom(); } }),
    on('board', (b) => { if (S) { S.board = b; render(); } }),
    on('remote', (d) => { const was = remotePaired; remotePaired = !!(d && d.paired); if (remotePaired && !was) { if (document.querySelector('#ov .rccode')) closeOv(); toast('Fernbedienung verbunden.'); } else if (was && !remotePaired) toast('Fernbedienung getrennt.'); if (S) renderRoom(); }),
    on('remoteCmd', remoteCmd),
    on('remoteEval', (d) => { const s = S && cur(); if (s && d && d.slideId === s.id && SELF.includes(s.type) && !isBoard()) setView(d.view === 'solution' ? 'sol' : 'eval'); }),
  ];

  window.plenumApp?.setPresenting?.(true);
  return {
    show(state) { S = state; lastView = ''; Object.values(S.aggs || {}).forEach(stampTimer); lastId = null; if (state.board) boardTopic(state.lesson.id); render(); renderQuick(); if (!state.board && !(state.online > 0)) showJoin(); loadNext(); },
    update(state) { applyState(state); },
    destroy() { alive = false; offFit(); offBoardDrag(); offs.forEach((f) => f()); undel.forEach((f) => f()); window.removeEventListener('resize', onQuickResize); clearInterval(ticker); clearInterval(timerTick); document.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onDocFull); if (offFull) offFull(); leaveFull(); window.plenumApp?.setPresenting?.(false); },
    get state() { return S; },
  };
}

export { esc, logo };
