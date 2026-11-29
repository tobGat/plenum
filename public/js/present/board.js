// Tafelmodus (ohne Geräte der Klasse): Klassenliste wählen, Teams bilden, Glücksrad.
// Die Namen der Kinder bleiben auf diesem Computer: Die Klassenliste liegt im App-Datenordner (/api/host/classes, nur lokal),
// wer heute da ist, wer schon dran war und wer in welchem Team ist, steht nur hier im Arbeitsspeicher des Programmfensters.
// An den Präsentationsdienst gehen ausschließlich die Namen der Teams.
import { html, toast } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';
import { colorOf } from '../core/parts.js';

export const TEAM_DEFS = [['Team Blau', 'blue'], ['Team Rot', 'rose'], ['Team Grün', 'emerald'], ['Team Gelb', 'amber']];

// Sitzung der laufenden Tafel-Präsentation (nur Arbeitsspeicher)
let session = null;
export const boardSession = () => session;
export const endBoardSession = () => { session = null; };
// Wer hat an der Tafel was geantwortet? Gemerkt wird der erste Versuch je Teilaufgabe – nur hier im Arbeitsspeicher,
// für die Übersicht „Ergebnisse je Kind“ (PDF), die die Lehrkraft am Ende selbst speichern kann.
export function logBoard(entry) { if (session) { session.log = session.log || []; if (session.log.length < 2000) session.log.push({ ...entry, child: entry.child || session.current || '' }); } }
export const boardLog = () => (session && session.log) || [];
// Neues Thema (z. B. „weiter mit dem nächsten Thema der Serie“): Die Klasse bleibt, das Protokoll beginnt neu
export function boardTopic(lessonId) { if (session && session.lessonId !== lessonId) { if (session.lessonId) { session.log = []; session.current = ''; } session.lessonId = lessonId; } }
export function boardReport(lessonTitle) {
  return { title: String(lessonTitle || ''), className: session ? session.className : '', date: new Date().toLocaleDateString('de-AT'),
    students: session ? [...session.students] : [], rows: boardLog().map((r) => ({ no: r.no, slide: r.slide, kind: r.kind, child: r.child, task: r.task, answer: r.answer, right: !!r.right })) };
}

const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
function shuffle(list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const parseNames = (text) => [...new Set(String(text || '').split(/[\n;,\t]+/).map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 60);
// gleichmäßig auf n Teams verteilen
function makeTeams(names, n) {
  const teams = TEAM_DEFS.slice(0, n).map(([name, color]) => ({ name, color, members: [] }));
  shuffle(names).forEach((nm, i) => teams[i % n].members.push(nm));
  return teams;
}

// ---------- Start an der Tafel: Klasse, wer fehlt, Teams, Stand ----------
export async function showBoardSetup({ api, lessonId, title, states: allStates = [], onStart }) {
  const states = allStates.filter((x) => x.board); // nur Stände aus dem Tafelmodus
  let classes = [], hasQuiz = false;
  try { [classes, hasQuiz] = await Promise.all([api('/classes'), api(`/lessons/${lessonId}`).then((L) => L.slides.some((s) => s.type === 'quiz'))]); } catch (e) { toast(e.message, 'err'); }
  let last = '';
  try { last = localStorage.getItem('plenum.board.class') || ''; } catch { /* egal */ }
  const st = { id: classes.some((c) => c.id === last) ? last : classes[0] ? classes[0].id : '_new', name: '', text: '', absent: new Set(), teamCount: hasQuiz ? 2 : 0, teams: [], state: '', edit: false };
  const cur = () => classes.find((c) => c.id === st.id) || null;
  const load = () => { const c = cur(); st.name = c ? c.name : ''; st.text = c ? c.students.join('\n') : ''; st.absent = new Set(); st.edit = !c; remix(); };
  const names = () => parseNames(st.text);
  const present = () => names().filter((n) => !st.absent.has(n));
  function remix() { st.teams = st.teamCount >= 2 && present().length ? makeTeams(present(), st.teamCount) : st.teamCount >= 2 ? TEAM_DEFS.slice(0, st.teamCount).map(([name, color]) => ({ name, color, members: [] })) : []; }
  load();

  const body = () => {
    const all = names(), here = present();
    return html`<div class="ov-ic">${ic('monitor')}</div><h2>An der Tafel präsentieren</h2><p class="ov-sub">„${title}“ – ohne Geräte der Klasse. Die Aufgaben werden direkt an der Tafel gelöst; das Glücksrad bestimmt, wer drankommt.</p>
      <div class="bsetup">
        <div class="bs-row"><label class="fl"><span class="fl-l">Klasse</span><select class="field" id="bsClass">${classes.map((c) => html`<option value="${c.id}" ${c.id === st.id ? 'selected' : ''}>${c.name} (${c.students.length})</option>`)}<option value="_new" ${st.id === '_new' ? 'selected' : ''}>Neue Klassenliste …</option></select></label>
          ${cur() && !st.edit ? html`<button type="button" class="btn" data-b="edit">${ic('edit')}Liste bearbeiten</button><button type="button" class="btn danger" data-b="del" title="Diese Klassenliste von diesem Computer löschen">${ic('trash')}</button>` : ''}</div>
        ${st.edit ? html`<div class="bs-edit"><label class="fl"><span class="fl-l">Name der Klasse</span><input class="field" id="bsName" maxlength="40" value="${st.name}" placeholder="z. B. 4a"></label>
          <label class="fl"><span class="fl-l">Vornamen <small class="muted">– einer pro Zeile (oder aus einer Tabelle einfügen)</small></span><textarea class="field" id="bsText" rows="7" placeholder="Anna&#10;Ben&#10;Chiara" spellcheck="false">${st.text}</textarea></label>
          <button type="button" class="btn" data-b="apply">${ic('check')}Liste übernehmen</button></div>`
        : html`<div class="fl"><span class="fl-l">Wer ist heute da? <small class="muted">– antippen, wer fehlt (${here.length} von ${all.length} anwesend)</small></span>
            <div class="bs-names">${all.map((n) => html`<button type="button" class="bs-name${st.absent.has(n) ? ' off' : ''}" data-absent="${n}" aria-pressed="${st.absent.has(n) ? 'true' : 'false'}">${n}</button>`)}</div></div>
          ${hasQuiz ? html`<div class="fl"><span class="fl-l">Teams für das Quiz</span><div class="bs-teamsel"><div class="segctl">${[[0, 'Ohne Teams'], [2, '2 Teams'], [3, '3 Teams'], [4, '4 Teams']].map(([v, l]) => html`<button type="button" class="${st.teamCount === v ? 'on' : ''}" data-teams="${v}">${l}</button>`)}</div>${st.teamCount >= 2 && here.length ? html`<button type="button" class="btn" data-b="remix">${ic('refresh')}Neu mischen</button>` : ''}</div>
            ${st.teams.length ? html`<div class="bs-teams">${st.teams.map((t, i) => { const c = colorOf(t.color); return html`<div class="bs-team" style="--lc:${c.c};--lcs:${c.s}"><b>${t.name}</b><div>${t.members.length ? t.members.map((m) => html`<button type="button" class="bs-mem" data-move="${m}" data-from="${i}" title="Antippen: ins nächste Team">${m}</button>`) : html`<small class="muted">ohne Namen</small>`}</div></div>`; })}</div>` : ''}</div>` : ''}`}
        ${states.length ? html`<label class="fl"><span class="fl-l">Beginnen mit</span><select class="field" id="bsState"><option value="">Neu beginnen</option>${states.map((x) => html`<option value="${x.id}" ${st.state === x.id ? 'selected' : ''}>Stand „${x.name}“ fortsetzen</option>`)}</select></label>` : ''}
        <p class="bs-priv">${ic('lock')}<span>Die Namen bleiben auf diesem Computer. Sie werden nicht ins Internet und an kein anderes Gerät gesendet und stehen in keiner Lektion und keinem Stand. Nur wenn du am Ende selbst „Ergebnisse je Kind“ als PDF speicherst, stehen sie in dieser Datei. Tipp: nur Vornamen verwenden.</span></p>
      </div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><span class="bs-go"><button class="btn" data-b="noNames" title="Ohne Namensliste und ohne Glücksrad starten">Ohne Namen starten</button><button class="btn primary" data-b="start">${ic('play')}Starten</button></span></div>`;
  };
  const box = overlay(body(), { wide: true });
  const keep = () => { const n = box.querySelector('#bsName'), t = box.querySelector('#bsText'), s2 = box.querySelector('#bsState'); if (n) st.name = n.value; if (t) st.text = t.value; if (s2) st.state = s2.value; };
  const redraw = () => { keep(); box.innerHTML = String(body()); };
  const keepState = () => { const s2 = box.querySelector('#bsState'); if (s2) st.state = s2.value; };
  // Liste speichern (auf diesem Computer); liefert false, wenn etwas fehlt
  async function saveList() {
    keep();
    const nm = st.name.replace(/\s+/g, ' ').trim(), list = names();
    if (!nm) { toast('Bitte einen Namen für die Klasse eingeben (z. B. 4a)', 'err'); const el = box.querySelector('#bsName'); if (el) el.focus(); return false; }
    if (!list.length) { toast('Bitte mindestens einen Vornamen eingeben', 'err'); const el = box.querySelector('#bsText'); if (el) el.focus(); return false; }
    try {
      const saved = await api('/classes', { method: 'PUT', body: { id: st.id === '_new' ? undefined : st.id, name: nm, students: list } });
      classes = [...classes.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
      st.id = saved.id; st.name = saved.name; st.text = saved.students.join('\n'); st.edit = false;
      [...st.absent].forEach((n) => { if (!saved.students.includes(n)) st.absent.delete(n); });
      remix();
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  }
  const go = (withNames) => {
    keep();
    const here = withNames ? present() : [];
    if (withNames && !here.length) return toast('Es ist niemand als anwesend markiert.', 'err');
    const teams = st.teamCount >= 2 ? (withNames ? st.teams : TEAM_DEFS.slice(0, st.teamCount).map(([name, color]) => ({ name, color, members: [] }))) : [];
    session = { className: withNames ? st.name : '', students: here, done: new Set(), current: '', teams: teams.map((t) => ({ ...t, members: t.members.filter((m) => here.includes(m)) })) };
    try { if (withNames) localStorage.setItem('plenum.board.class', st.id); } catch { /* egal */ }
    closeOv();
    onStart(st.state || undefined, { teams: teams.map((t) => t.name) });
  };
  box.addEventListener('change', (e) => {
    if (e.target.id === 'bsClass') { keepState(); st.id = e.target.value; load(); box.innerHTML = String(body()); const n = box.querySelector('#bsName'); if (n) n.focus(); }
  });
  box.addEventListener('click', async (e) => {
    const ab = e.target.closest('[data-absent]'), tm = e.target.closest('[data-teams]'), mv = e.target.closest('[data-move]'), b = e.target.closest('[data-b]');
    if (ab) {
      const n = ab.dataset.absent;
      if (st.absent.has(n)) st.absent.delete(n); else st.absent.add(n);
      // von Hand eingeteilte Teams bleiben: nur dieses Kind herausnehmen bzw. ins kleinste Team setzen
      if (st.teams.some((t) => t.members.length)) { st.teams.forEach((t) => { t.members = t.members.filter((x) => x !== n); }); if (!st.absent.has(n)) st.teams.reduce((a, b) => (b.members.length < a.members.length ? b : a)).members.push(n); }
      else remix();
      redraw();
    }
    else if (tm) { st.teamCount = +tm.dataset.teams; remix(); redraw(); }
    else if (mv) { const from = +mv.dataset.from, to = (from + 1) % st.teams.length, n = mv.dataset.move; st.teams[from].members = st.teams[from].members.filter((x) => x !== n); st.teams[to].members.push(n); redraw(); }
    else if (b) {
      const k = b.dataset.b;
      if (k === 'edit') { st.edit = true; redraw(); }
      else if (k === 'apply') { if (await saveList()) box.innerHTML = String(body()); }
      else if (k === 'remix') { remix(); redraw(); }
      else if (k === 'del') { const c = cur(); if (c && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.innerHTML = String(html`${ic('trash')}Wirklich löschen?`); return; } if (c) { try { await api(`/classes/${c.id}`, { method: 'DELETE' }); classes = classes.filter((x) => x.id !== c.id); keepState(); st.id = classes[0] ? classes[0].id : '_new'; load(); box.innerHTML = String(body()); } catch (err) { toast(err.message, 'err'); } } }
      else if (k === 'noNames') go(false);
      else if (k === 'start') { if (st.edit && !(await saveList())) return; go(true); }
    }
  });
}

// ---------- Glücksrad ----------
// team: Index des Teams, aus dem gezogen wird (Quiz), sonst -1 für die ganze Klasse.
// Reihum fair: Wer dran war, kommt erst wieder ins Rad, wenn alle (der Klasse bzw. des Teams) dran waren.
export function wheelPool(team = -1) {
  if (!session) return [];
  const all = team >= 0 && session.teams[team] ? session.teams[team].members.filter((n) => session.students.includes(n)) : session.students;
  const open = all.filter((n) => !session.done.has(n));
  if (!open.length && all.length) { all.forEach((n) => session.done.delete(n)); return all.slice(); } // alle waren dran → neue Runde
  return open;
}
const WHEEL_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#e11d48', '#2563eb', '#7c3aed', '#059669', '#0891b2', '#c026d3', '#475569'];
function wheelSvg(names) {
  const n = names.length, R = 170, seg = 360 / n, pt = (deg, r) => { const a = ((deg - 90) * Math.PI) / 180; return [(200 + r * Math.cos(a)).toFixed(2), (200 + r * Math.sin(a)).toFixed(2)]; };
  const fs = n <= 8 ? 19 : n <= 14 ? 16 : n <= 22 ? 13 : n <= 32 ? 11 : 9, max = n <= 14 ? 12 : 10;
  return html`<svg class="wheel" viewBox="0 0 400 400" aria-hidden="true"><g class="wheel-g" id="wheelG">${names.map((nm, i) => {
    const [x1, y1] = pt(i * seg, R), [x2, y2] = pt((i + 1) * seg, R), mid = (i + 0.5) * seg, label = nm.length > max ? `${nm.slice(0, max - 1)}…` : nm;
    return html`<path d="${n === 1 ? `M200 30A170 170 0 1 1 199.9 30Z` : `M200 200L${x1} ${y1}A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2}Z`}" fill="${WHEEL_COLORS[i === n - 1 && n > 1 && i % WHEEL_COLORS.length === 0 ? 4 : i % WHEEL_COLORS.length]}" stroke="#fff" stroke-width="2"/>
      <text x="200" y="200" transform="rotate(${mid - 90} 200 200) translate(${R - 12} 0)" text-anchor="end" dominant-baseline="central" font-size="${fs}" class="wheel-t">${label}</text>`; })}</g>
    <circle cx="200" cy="200" r="26" fill="#fff" stroke="#0b1220" stroke-width="4"/><path d="M182 1h36l-18 31z" fill="#0b1220" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}
// onPick(name) wird aufgerufen, wenn das Kind bestätigt ist („An die Tafel!“)
export function showWheel({ team = -1, onPick }) {
  if (!session || !session.students.length) return toast('Für das Glücksrad braucht es eine Klassenliste.', 'err');
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pool = [], winner = '', spinning = false, turns = 0;
  const teamName = team >= 0 && session.teams[team] ? session.teams[team].name : '';
  const draw = () => {
    pool = wheelPool(team);
    const total = team >= 0 && session.teams[team] ? session.teams[team].members.filter((n) => session.students.includes(n)).length : session.students.length;
    return html`<h2>Wer ist dran?</h2><p class="ov-sub">${teamName ? html`<b>${teamName}</b> · ` : ''}${pool.length} von ${total} noch im Rad${session.className ? ` · ${session.className}` : ''}</p>
      <div class="wheelbox">${pool.length ? wheelSvg(pool) : html`<p class="muted">Niemand im Rad.</p>`}</div>
      <div class="wheel-res" id="wheelRes" role="status" aria-live="polite">${winner ? html`<span class="wheel-name">${winner}</span>` : html`<span class="muted">${pool.length ? 'Das Rad dreht sich …' : ''}</span>`}</div>
      <div class="ov-actions wheel-act"><button class="btn" data-w="close">Schließen</button><span class="bs-go">${winner ? html`<button class="btn" data-w="absent" title="${winner} fehlt heute – aus dem Rad nehmen und neu drehen">fehlt heute</button><button class="btn" data-w="again" title="${winner} bleibt im Rad">${ic('refresh')}Noch einmal drehen</button><button class="btn primary big" data-w="ok">${ic('check')}An die Tafel!</button>` : ''}</span></div>`;
  };
  const box = overlay(draw(), { wide: true });
  box.classList.add('wheelov');
  function spin() {
    if (spinning) return;
    winner = ''; box.innerHTML = String(draw());
    if (!pool.length) return;
    const i = rnd(pool.length), seg = 360 / pool.length, g = box.querySelector('#wheelG');
    // Ziel: Mitte des Felds i steht oben beim Zeiger (mit etwas Zufall innerhalb des Felds)
    turns += 5;
    const target = turns * 360 - ((i + 0.5) * seg) + (rnd(60) - 30) / 100 * seg;
    spinning = true;
    const done = () => { spinning = false; winner = pool[i]; const keepT = g.style.transform; box.innerHTML = String(draw()); const g2 = box.querySelector('#wheelG'); if (g2) { g2.style.transition = 'none'; g2.style.transform = keepT; } };
    if (still) { g.style.transform = `rotate(${target}deg)`; done(); return; }
    requestAnimationFrame(() => { g.style.transition = 'transform 3.6s cubic-bezier(.12,.72,.14,1)'; g.style.transform = `rotate(${target}deg)`; });
    setTimeout(done, 3750);
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]'); if (!b || spinning) return;
    const k = b.dataset.w;
    if (k === 'close') closeOv();
    else if (k === 'again') spin();
    else if (k === 'absent') { session.students = session.students.filter((n) => n !== winner); session.teams.forEach((t) => { t.members = t.members.filter((n) => n !== winner); }); spin(); }
    else if (k === 'ok') { session.done.add(winner); session.current = winner; closeOv(); if (onPick) onPick(winner); }
  });
  spin();
}
