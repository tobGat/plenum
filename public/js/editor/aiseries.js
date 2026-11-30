// Themenserie mit KI planen: Plenum schreibt den Auftrag für einen KI-Chat; aus der Antwort entstehen Platzhalter-Karten
// in passender Reihenfolge. Inhalte erstellt die KI dabei nicht – jede Karte wird später mit einer Präsentation gefüllt.
import { html, toast, copyText } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';
import { buildSeriesPrompt, lessonKeys, PLAN_MAX, BASE_MAX } from '/shared/seriesplan.js';
import { norm, de } from './libutil.js';

const KEY = 'plenum.aiseries';
const CHATS = 'z. B. ChatGPT, Microsoft Copilot, Gemini, Claude oder den KI-Chat deiner Schule';
const on = (box, handlers) => { box.addEventListener('click', (e) => { const b = e.target.closest('[data-ai]'); if (b && box.contains(b) && handlers[b.dataset.ai]) { e.preventDefault(); handlers[b.dataset.ai](b); } }); return box; };

// lessons: die Lektionen der Bibliothek – daraus lassen sich vorhandene Themen auswählen, die die KI in die Serie einordnet
export function showAiSeries({ api, lessons = [], onCreated }) {
  // Gewählte Lektionen (in der Reihenfolge der Auswahl): 'use' = die Lektion wird selbst ein Thema der Serie,
  // 'base' = Grundlage: ihre Inhalte werden auf mehrere neue Themen aufgeteilt und erweitert (sie selbst wird keine Karte)
  const picked = new Map();
  let lq = '';
  const of = (mode) => [...picked].filter(([, m]) => m === mode).map(([id]) => lessons.find((l) => l.id === id)).filter(Boolean);
  const chosen = () => of('use'), bases = () => of('base');
  const pickList = () => { const ws = norm(lq).split(/\s+/).filter(Boolean); return lessons.filter((l) => ws.every((w) => norm([l.title, l.subject, l.grade, l.desc].join(' ')).includes(w))).sort((a, b) => picked.has(b.id) - picked.has(a.id) || de(a.title, b.title)); };
  const pickHtml = () => { const list = pickList(); return html`${list.length ? list.map((l) => html`<label class="pickrow${picked.has(l.id) ? ' on' : ''}"><input type="checkbox" data-pick="${l.id}" ${picked.has(l.id) ? 'checked' : ''}><span class="pk-b"><b>${l.title}</b><small>${[l.subject, l.grade, `${l.slides} ${l.slides === 1 ? 'Folie' : 'Folien'}`].filter(Boolean).join(' · ')}</small></span>${picked.has(l.id) ? html`<select class="field pk-mode" data-mode="${l.id}" aria-label="Rolle von „${l.title}“ in der Serie" title="Als Thema: Die Lektion wird eine Karte der Serie. Als Grundlage: Ihre Inhalte werden auf mehrere neue Themen aufgeteilt und erweitert."><option value="use" ${picked.get(l.id) === 'use' ? 'selected' : ''}>als Thema einbinden</option><option value="base" ${picked.get(l.id) === 'base' ? 'selected' : ''}>als Grundlage aufteilen</option></select>` : ''}</label>`) : html`<p class="muted small pk-none">${lessons.length ? 'Keine Lektion passt zur Suche.' : 'Noch keine Lektionen vorhanden.'}</p>`}`; };
  const pickSum = () => { const u = chosen().length, b = bases().length; return picked.size ? [u ? `${u} als Thema` : '', b ? `${b} als Grundlage (wird auf mehrere Themen aufgeteilt)` : ''].filter(Boolean).join(' · ') : 'keine ausgewählt'; };
  const P = { topic: '', subject: '', grade: '', count: 8, notes: '', branch: false };
  try { Object.assign(P, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* Standard */ }
  let answer = '';

  function form() {
    const box = overlay(html`<div class="ov-ic">${ic('sparkles')}</div><h2>Themenserie mit KI planen</h2>
      <p class="ov-sub">Plenum schreibt einen Auftrag (Prompt) für einen KI-Chat deiner Wahl. Aus der Antwort entsteht eine Matrix mit Platzhalter-Karten in passender Reihenfolge – noch ohne Folien, aber mit Stichworten, was in jedes Thema gehört (damit sich die Lektionen später nicht überschneiden). Jede Karte füllst du später mit einer Präsentation. Plenum selbst sendet dabei nichts ins Internet.</p>
      <div class="aiform">
        <label class="fl span2"><span class="fl-l">Thema der Serie<i class="req">*</i></span><input class="field" id="asTopic" maxlength="200" value="${P.topic}" placeholder="z. B. Bruchrechnen, Die Zelle, Erster Weltkrieg, Erörterung schreiben"></label>
        <label class="fl"><span class="fl-l">Fach</span><input class="field" id="asSubject" maxlength="40" value="${P.subject}" placeholder="z. B. Mathematik"></label>
        <label class="fl"><span class="fl-l">Schulstufe / Klasse</span><input class="field" id="asGrade" maxlength="40" value="${P.grade}" placeholder="z. B. 6. Schulstufe"></label>
        <label class="fl span2"><span class="fl-l">Anzahl Themen <small class="muted">– ein Thema ist eine Unterrichtseinheit</small></span><input class="field" id="asCount" type="number" min="2" max="${PLAN_MAX}" value="${P.count}" style="max-width:120px"></label>
        <div class="fl span2 pickbox"><span class="fl-l">Vorhandene Lektionen einbinden <small class="muted">– als Thema der Serie oder als Grundlage, die auf mehrere Themen aufgeteilt wird</small></span>
          <span class="ls-box">${ic('search')}<input class="field" type="search" id="asSearch" value="${lq}" placeholder="Lektionen suchen (Titel, Fach, Schulstufe)" autocomplete="off" spellcheck="false" aria-label="Lektionen suchen"></span>
          <div class="picklist" id="asPick">${pickHtml()}</div><small class="muted" id="asPickSum">${pickSum()}</small></div>
        <label class="fl fl-check span2"><input type="checkbox" id="asBranch" ${P.branch ? 'checked' : ''}><span class="sw"></span><span><b>Verzweigungen zulassen</b> <span class="muted">– parallele Themen, die in beliebiger Reihenfolge möglich sind. Ohne Haken entsteht eine einfache Abfolge.</span></span></label>
        <label class="fl span2"><span class="fl-l">Wünsche (optional)</span><textarea class="field" id="asNotes" rows="2" maxlength="600" placeholder="z. B. mit Wiederholung vor der Schularbeit, Lehrplanbezug, ein Projekt am Ende">${P.notes}</textarea></label>
      </div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-ai="next">${ic('arrow')}Prompt erstellen</button></div>`, { wide: true });
    box.querySelector('#asTopic').focus();
    box.querySelector('#asSearch').addEventListener('input', (e) => { lq = e.target.value; box.querySelector('#asPick').innerHTML = String(pickHtml()); });
    box.querySelector('#asPick').addEventListener('change', (e) => {
      const mid = e.target.dataset.mode, id = e.target.dataset.pick;
      if (mid) { // Rolle der Lektion gewechselt
        if (e.target.value === 'base' && bases().length >= BASE_MAX) { e.target.value = 'use'; return toast(`Höchstens ${BASE_MAX} Lektionen als Grundlage`, 'err'); }
        picked.set(mid, e.target.value === 'base' ? 'base' : 'use');
      } else if (id) {
        if (e.target.checked) { if (picked.size >= PLAN_MAX) { e.target.checked = false; return toast(`Höchstens ${PLAN_MAX} Lektionen`, 'err'); } picked.set(id, 'use'); } else picked.delete(id);
        box.querySelector('#asPick').innerHTML = String(pickHtml()); // die Auswahl „als Thema / als Grundlage“ erscheint bei gewählten Lektionen
      } else return;
      box.querySelector('#asPickSum').textContent = pickSum();
      const cnt = box.querySelector('#asCount'), min = Math.max(2, chosen().length); if (+cnt.value < min) cnt.value = min; // die Serie braucht mindestens so viele Themen
    });
    on(box, { next: () => {
      const v = (id) => box.querySelector(id).value.trim();
      P.topic = v('#asTopic'); P.subject = v('#asSubject'); P.grade = v('#asGrade'); P.notes = v('#asNotes');
      P.count = Math.max(2, chosen().length, Math.min(PLAN_MAX, parseInt(v('#asCount'), 10) || 8));
      P.branch = box.querySelector('#asBranch').checked;
      if (!P.topic && !picked.size) { toast('Bitte ein Thema angeben oder Lektionen auswählen', 'err'); box.querySelector('#asTopic').focus(); return; }
      try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* egal */ }
      step2();
    } });
  }
  function step2() {
    const prompt = buildSeriesPrompt({ ...P, lessons: chosen(), bases: bases() });
    const box = overlay(html`<div class="ov-ic">${ic('sparkles')}</div><h2>Prompt kopieren und Antwort einfügen</h2>
      <ol class="aisteps">
        <li><div class="ais-h"><b>Prompt kopieren</b><span class="ais-a"><button class="btn primary" data-ai="copy">${ic('copy')}Prompt kopieren</button></span></div>
          <details class="aiprompt"><summary>Prompt ansehen (${prompt.length.toLocaleString('de-AT')} Zeichen)</summary><textarea class="field mono" rows="7" readonly>${prompt}</textarea></details></li>
        <li><b>In einem KI-Chat einfügen und absenden</b><small class="muted">${CHATS}. Antwortet der Chat ohne JSON-Block, bitte ihn: „Bitte nur den JSON-Codeblock ausgeben.“</small></li>
        <li><b>Die komplette Antwort kopieren und hier einfügen</b><textarea class="field mono" rows="6" id="asAnswer" placeholder="Antwort des KI-Chats hier einfügen …">${answer}</textarea></li>
      </ol>
      <div class="ov-actions"><button class="btn" data-ai="back">${ic('arrowl')}Zurück</button><button class="btn primary" data-ai="parse">${ic('search')}Antwort prüfen</button></div>`, { wide: true });
    const ta = box.querySelector('.aiprompt textarea');
    on(box, {
      copy: async (b) => { const ok = await copyText(prompt, ta); toast(ok ? 'Prompt kopiert – jetzt im KI-Chat einfügen' : 'Kopieren nicht möglich – bitte im Feld markieren und kopieren', ok ? 'ok' : 'err'); if (ok) b.classList.add('done'); else box.querySelector('.aiprompt').open = true; },
      back: () => { answer = box.querySelector('#asAnswer').value; form(); },
      parse: () => { answer = box.querySelector('#asAnswer').value; if (!answer.trim()) { toast('Bitte zuerst die Antwort des KI-Chats einfügen', 'err'); box.querySelector('#asAnswer').focus(); return; } check(); },
    });
  }
  async function check() {
    let r;
    try { r = await api('/series/plan', { method: 'POST', body: { text: answer, subject: P.subject, grade: P.grade, linear: !P.branch, lessons: lessonKeys(chosen()).map((l) => ({ key: l.key, id: l.id, title: l.title })) } }); } catch (e) { return toast(e.message, 'err'); }
    const S = r.series;
    const box = overlay(html`<div class="ov-ic">${ic(S ? 'check' : 'alert')}</div><h2>${S ? S.title : 'Die Antwort konnte nicht gelesen werden'}</h2>
      ${S ? html`<p class="ov-sub">${S.cards.length} Themen${S.cards.some((c) => c.lesson) ? `, davon ${S.cards.filter((c) => c.lesson).length} vorhandene ${S.cards.filter((c) => c.lesson).length === 1 ? 'Lektion' : 'Lektionen'}, der Rest als Platzhalter` : ' als Platzhalter'}, ${S.links.length} ${S.links.length === 1 ? 'Pfeil' : 'Pfeile'}${S.subject ? ` · ${S.subject}` : ''}${S.grade ? ` · ${S.grade}` : ''}</p>
        <ol class="planlist">${r.order.map((c) => html`<li><b>${c.title}</b>${c.lesson ? html` <span class="etag">vorhandene Lektion</span>` : ''}${c.note ? html`<small>${c.note}</small>` : ''}${c.scope ? html`<small class="pl-scope"><b>Inhalte:</b> ${c.scope}</small>` : ''}</li>`)}</ol>`
      : html`<p class="ov-sub">Prüfe, ob du die ganze Antwort kopiert hast. Oft hilft es, den KI-Chat zu bitten: „Bitte gib nur den vollständigen JSON-Codeblock aus.“</p>`}
      ${r.errors && r.errors.length ? html`<div class="warn">${ic('alert')}<div><b>Probleme</b><ul class="replist">${r.errors.map((x) => html`<li>${x}</li>`)}</ul></div></div>` : ''}
      ${r.notes && r.notes.length ? html`<details class="repairs" open><summary>${r.notes.length} ${r.notes.length === 1 ? 'Hinweis' : 'Hinweise'}</summary><ul class="replist">${r.notes.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}
      <div class="ov-actions"><button class="btn" data-ai="back">${ic('arrowl')}Zurück</button>${S ? html`<button class="btn primary" data-ai="create">${ic('check')}Themenserie anlegen</button>` : ''}</div>`, { wide: true });
    on(box, {
      back: step2,
      create: async () => { try { const N = await api('/series', { method: 'POST', body: { series: S } }); closeOv(); onCreated(N); } catch (e) { toast(e.message, 'err'); } },
    });
  }
  form();
}
