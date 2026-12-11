// Lehrkraft-Oberfläche: Bibliothek, Editor, Präsentation, Moderationsfenster
import { io } from '/socket.io/socket.io.esm.min.js';
import { html, toast } from './core/dom.js';
import { ic } from './core/icons.js';
import { api } from './core/api.js';
import { initOverlay, closeOv, overlay } from './core/overlay.js';
import { slideTodo } from '/shared/schema.js';
import { createPresenter } from './present/presenter.js';
import { createLibrary } from './editor/library.js';

const root = document.getElementById('root');
initOverlay();

async function boot() {
  let info;
  try { info = await api('/info'); }
  catch {
    root.innerHTML = String(html`<div class="notapp"><div class="card">${ic('monitor')}<h2>Bitte die Plenum-App verwenden</h2><p>Die Lehrkraft-Ansicht funktioniert nur im Programmfenster von Plenum. Schüler:innen öffnen die Startseite ohne „/host“.</p></div></div>`);
    return;
  }
  const socket = io({ transports: ['websocket', 'polling'] });
  let view = null, kind = '';
  let fromSeries = null; // Lektion aus einer Themenserie geöffnet oder gestartet → danach dorthin zurück
  const destroy = () => { if (view && view.destroy) view.destroy(); view = null; kind = ''; closeOv(); document.documentElement.removeAttribute('style'); };
  const setHash = (h) => { if (location.hash !== h) history.replaceState(null, '', h); };

  // open: Themenserie, die aufgeklappt gezeigt wird (Rückkehr aus Editor oder Präsentation)
  async function showLibrary(open) {
    destroy(); setHash('#/'); kind = 'library'; fromSeries = null;
    const lib = createLibrary({ root, api, socket, info, init: { open: typeof open === 'string' ? open : '' }, onResume: resume,
      onPresent: (lessonId, stateId, board) => { fromSeries = lib.seriesOf(lessonId); present(lessonId, stateId, board); },
      onEdit: (lessonId, fresh) => { fromSeries = lib.seriesOf(lessonId); showEditor(lessonId, true, fresh === true); } });
    view = lib;
  }
  // Zurück aus Editor oder Präsentation: zur Themenserie, wenn man von dort kam
  const goBack = () => showLibrary(fromSeries || '');
  async function showEditor(id, keep, fresh = false) {
    const back = keep === true ? fromSeries : null;
    destroy(); setHash(`#/edit/${id}`); kind = 'editor'; fromSeries = back;
    try { info = await api('/info'); } catch { /* dann mit dem Stand vom Start */ } // läuft gerade eine Präsentation? (ändert sich seit dem Start)
    const { createEditor } = await import('./editor/editor.js');
    view = createEditor({ root, api, socket, info, lessonId: id, onClose: goBack, onPresent: present, seriesId: fromSeries || '', fresh });
  }
  function showPresenter(state) {
    destroy(); setHash('#/present'); kind = 'present';
    view = createPresenter({ root, socket, api, info, onExit: goBack, seriesId: fromSeries, onNext: (lessonId, sid, board) => { if (sid) fromSeries = sid; present(lessonId, undefined, board, goBack); } });
    view.show(state);
  }
  async function showModeration() {
    destroy(); kind = 'moderation';
    const { createModeration } = await import('./present/moderation.js');
    view = createModeration({ root, socket });
  }
  // board: Tafelmodus ohne Geräte ({ teams: [Teamnamen] }) – sonst die Präsentation mit Geräten der Klasse
  // onFail: beim Wechsel zum nächsten Thema ist die bisherige Präsentation schon beendet – scheitert der Start, zurück zur Übersicht
  async function present(lessonId, stateId, board, onFail) {
    // Vor dem Start: Gibt es Folien, die noch unvollständig sind (z. B. Hörbeispiel ohne Adresse)? Dann nachfragen –
    // nicht beim Wechsel zum nächsten Thema mitten in der Stunde (onFail).
    if (!onFail && !(await todoOk(lessonId))) return;
    socket.emit('host:present', { lessonId, stateId, board }, (st) => {
      if (!st || st.error) { toast(st?.error || 'Präsentation konnte nicht gestartet werden', 'err'); if (onFail) onFail(); return; }
      showPresenter(st);
    });
  }
  // Liefert true, wenn gestartet werden soll (nichts offen oder „Trotzdem starten“)
  async function todoOk(lessonId) {
    let open = [];
    try { const L = await api(`/lessons/${lessonId}`); open = L.slides.map((s, i) => ({ no: i + 1, title: s.title || '', todo: slideTodo(s) })).filter((x) => x.todo); } catch { return true; }
    if (!open.length) return true;
    return new Promise((res) => {
      let done = false; const end = (v) => { if (!done) { done = true; res(v); } };
      const box = overlay(html`<div class="ov-ic warnic">${ic('alert')}</div><h2>${open.length === 1 ? '1 Folie ist' : `${open.length} Folien sind`} noch unvollständig</h2>
        <p class="ov-sub">In der Präsentation ${open.length === 1 ? 'zeigt diese Folie' : 'zeigen diese Folien'} nur einen Platzhalter:</p>
        <ul class="todolist">${open.slice(0, 8).map((x) => html`<li><b>Folie ${x.no}${x.title ? ` „${x.title}“` : ''}</b><span>${x.todo}</span></li>`)}${open.length > 8 ? html`<li><span>… und ${open.length - 8} weitere</span></li>` : ''}</ul>
        <div class="ov-actions"><button class="btn" data-t="cancel">Abbrechen</button><span class="bs-go"><button class="btn" data-t="edit">${ic('edit')}Im Editor öffnen</button><button class="btn primary" data-t="go">${ic('play')}Trotzdem starten</button></span></div>`, { onclose: () => end(false) });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        const k = b.dataset.t;
        done = k !== 'go' ? (res(false), true) : (res(true), true);
        closeOv();
        if (k === 'edit' && kind !== 'editor') showEditor(lessonId, true);
      });
    });
  }
  function resume() { socket.emit('host:state', (st) => { if (st && st.presenting) showPresenter(st); }); }

  function route(st) {
    const h = location.hash || '#/';
    if (h === '#/moderation') return showModeration();
    if (st && st.presenting && (h === '#/present' || h === '#/' || !h)) return showPresenter(st);
    const m = h.match(/^#\/edit\/([\w-]+)$/);
    if (m) return showEditor(m[1]);
    const ms = h.match(/^#\/serie\/([\w-]+)$/);
    if (ms) return showLibrary(ms[1]);
    return showLibrary();
  }
  let first = true;
  socket.on('connect', () => socket.emit('host:state', (st) => {
    if (first) { first = false; route(st); return; }
    if (kind === 'present' && st && st.presenting) view.update(st); // nach Verbindungsabbruch Zustand neu holen
  }));
  // Doppelklick auf eine .plenum-Datei, während Plenum läuft
  window.plenumApp?.onOpenLesson?.((id) => { toast(kind === 'library' ? 'Lektion importiert' : 'Lektion importiert – sie liegt in der Bibliothek'); if (kind === 'library') showLibrary(); }); // Editor und offene Dialoge bleiben, wie sie sind
}
boot();
