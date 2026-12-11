// Jahresplan mit KI planen: Plenum schreibt den Auftrag für einen KI-Chat; aus der Antwort entstehen Themenserien mit
// Platzhalter-Themen, Zeitraum und Lehrplanbezug – in einem Jahresplan aneinandergereiht. Plenum selbst sendet nichts ins Internet
// und kann nicht prüfen, ob die Antwort dem Lehrplan entspricht.
import { html, toast, copyText } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';
import { gradeOptions } from '../core/grades.js';
import { buildYearPrompt, SCHOOLS } from '/shared/yearplan.js';

const KEY = 'plenum.aiplan';
const CHATS = 'z. B. ChatGPT, Microsoft Copilot, Gemini, Claude oder den KI-Chat deiner Schule';
const on = (box, handlers) => { box.addEventListener('click', (e) => { const b = e.target.closest('[data-ai]'); if (b && box.contains(b) && handlers[b.dataset.ai]) { e.preventDefault(); handlers[b.dataset.ai](b); } }); return box; };

export function showAiPlan({ api, onCreated }) {
  const P = { subject: '', grade: '', school: '', country: 'Österreich', hours: 3, weeks: 36, notes: '', attach: true };
  try { Object.assign(P, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* Standard */ }
  let answer = '';

  function form() {
    const box = overlay(html`<div class="ov-ic">${ic('sparkles')}</div><h2>Jahresplan mit KI planen</h2>
      <p class="ov-sub">Plenum schreibt einen Auftrag (Prompt) für einen KI-Chat deiner Wahl. Aus der Antwort entsteht ein Jahresplan: Themenserien in der Reihenfolge des Schuljahres, jede mit Zeitraum, Lehrplanbezug und Platzhaltern für ihre Themen. Die Präsentationen entstehen danach Thema für Thema. Plenum selbst sendet dabei nichts ins Internet.</p>
      <div class="aiform">
        <label class="fl"><span class="fl-l">Fach<i class="req">*</i></span><input class="field" id="apSubject" maxlength="40" value="${P.subject}" placeholder="z. B. Mathematik"></label>
        <label class="fl"><span class="fl-l">Schulstufe<i class="req">*</i></span><select class="field" id="apGrade">${gradeOptions(P.grade)}</select></label>
        <label class="fl"><span class="fl-l">Schulart</span><select class="field" id="apSchool"><option value="">– keine Angabe –</option>${SCHOOLS.map((s) => html`<option value="${s}" ${s === P.school ? 'selected' : ''}>${s}</option>`)}</select></label>
        <label class="fl"><span class="fl-l">Land / Lehrplan</span><input class="field" id="apCountry" maxlength="60" value="${P.country}" placeholder="z. B. Österreich"></label>
        <label class="fl"><span class="fl-l">Wochenstunden</span><input class="field" id="apHours" type="number" min="1" max="12" value="${P.hours}"></label>
        <label class="fl"><span class="fl-l">Unterrichtswochen</span><input class="field" id="apWeeks" type="number" min="10" max="45" value="${P.weeks}"></label>
        <label class="fl fl-check span2"><input type="checkbox" id="apAttach" ${P.attach ? 'checked' : ''}><span class="sw"></span><span><b>Ich hänge den Lehrplan im KI-Chat an</b> <span class="muted">– empfohlen: der Lehrplan deines Fachs als PDF (oder der Auszug für die Schulstufe). Dann richtet sich die KI nach dem Originaltext statt nach ihrem Gedächtnis.</span></span></label>
        <label class="fl span2"><span class="fl-l">Wünsche (optional)</span><textarea class="field" id="apNotes" rows="2" maxlength="600" placeholder="z. B. Schulbuch und Kapitel, Schularbeitstermine, Projektwoche im Mai, Schwerpunkt der Klasse">${P.notes}</textarea></label>
      </div>
      <div class="hint">${ic('info')}<span><b>Bitte selbst mit dem Lehrplan abgleichen.</b> Plenum kann nicht prüfen, ob die Antwort der KI dem Lehrplan entspricht. Jede Themenserie nennt ihren Lehrplanbezug, damit du das schnell kontrollieren kannst.</span></div>
      <div class="ov-actions"><button class="btn" data-action="close">Abbrechen</button><button class="btn primary" data-ai="next">${ic('arrow')}Prompt erstellen</button></div>`, { wide: true });
    box.querySelector('#apSubject').focus();
    on(box, { next: () => {
      const v = (id) => box.querySelector(id).value.trim();
      P.subject = v('#apSubject'); P.grade = v('#apGrade'); P.school = v('#apSchool'); P.country = v('#apCountry') || 'Österreich'; P.notes = v('#apNotes');
      P.hours = Math.max(1, Math.min(12, parseInt(v('#apHours'), 10) || 3)); P.weeks = Math.max(10, Math.min(45, parseInt(v('#apWeeks'), 10) || 36)); P.attach = box.querySelector('#apAttach').checked;
      if (!P.subject) { toast('Bitte das Fach angeben', 'err'); box.querySelector('#apSubject').focus(); return; }
      if (!P.grade) { toast('Bitte die Schulstufe wählen', 'err'); box.querySelector('#apGrade').focus(); return; }
      try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* egal */ }
      step2();
    } });
  }
  function step2() {
    const prompt = buildYearPrompt(P);
    const box = overlay(html`<div class="ov-ic">${ic('sparkles')}</div><h2>Prompt kopieren und Antwort einfügen</h2>
      <ol class="aisteps">
        <li><div class="ais-h"><b>Prompt kopieren</b><span class="ais-a"><button class="btn primary" data-ai="copy">${ic('copy')}Prompt kopieren</button></span></div>
          <details class="aiprompt"><summary>Prompt ansehen (${prompt.length.toLocaleString('de-AT')} Zeichen)</summary><textarea class="field mono" rows="7" readonly>${prompt}</textarea></details></li>
        <li><b>In einem KI-Chat einfügen${P.attach ? ', den Lehrplan anhängen' : ''} und absenden</b><small class="muted">${CHATS}.${P.attach ? ' Den Lehrplan findest du z. B. im Rechtsinformationssystem des Bundes (ris.bka.gv.at) oder auf der Seite deines Ministeriums.' : ''} Antwortet der Chat ohne JSON-Block, bitte ihn: „Bitte nur den JSON-Codeblock ausgeben.“</small></li>
        <li><b>Die komplette Antwort kopieren und hier einfügen</b><textarea class="field mono" rows="6" id="apAnswer" placeholder="Antwort des KI-Chats hier einfügen …">${answer}</textarea></li>
      </ol>
      <div class="ov-actions"><button class="btn" data-ai="back">${ic('arrowl')}Zurück</button><button class="btn primary" data-ai="parse">${ic('search')}Antwort prüfen</button></div>`, { wide: true });
    const ta = box.querySelector('.aiprompt textarea');
    on(box, {
      copy: async (b) => { const ok = await copyText(prompt, ta); toast(ok ? 'Prompt kopiert – jetzt im KI-Chat einfügen' : 'Kopieren nicht möglich – bitte im Feld markieren und kopieren', ok ? 'ok' : 'err'); if (ok) b.classList.add('done'); else box.querySelector('.aiprompt').open = true; },
      back: () => { answer = box.querySelector('#apAnswer').value; form(); },
      parse: () => { answer = box.querySelector('#apAnswer').value; if (!answer.trim()) { toast('Bitte zuerst die Antwort des KI-Chats einfügen', 'err'); box.querySelector('#apAnswer').focus(); return; } check(); },
    });
  }
  async function check() {
    let r;
    try { r = await api('/plans/plan', { method: 'POST', body: { text: answer, subject: P.subject, grade: P.grade } }); } catch (e) { return toast(e.message, 'err'); }
    const ok = !!r.plan, topics = ok ? r.series.reduce((n, s) => n + s.topics.length, 0) : 0;
    const box = overlay(html`<div class="ov-ic">${ic(ok ? 'check' : 'alert')}</div><h2>${ok ? r.plan.title : 'Die Antwort konnte nicht gelesen werden'}</h2>
      ${ok ? html`<p class="ov-sub">${r.series.length} ${r.series.length === 1 ? 'Themenserie' : 'Themenserien'} mit zusammen ${topics} ${topics === 1 ? 'Thema' : 'Themen'} als Platzhalter${r.plan.subject ? ` · ${r.plan.subject}` : ''}${r.plan.grade ? ` · ${r.plan.grade}` : ''}</p>
        ${r.hint ? html`<div class="hint">${ic('info')}<span><b>Hinweis der KI zum Lehrplan:</b> ${r.hint}</span></div>` : ''}
        <ol class="planlist yearlist">${r.series.map((s) => html`<li><b>${s.title}</b>${s.span ? html` <span class="etag">${s.span}</span>` : ''}<small>${s.topics.length} ${s.topics.length === 1 ? 'Thema' : 'Themen'}: ${s.topics.join(' · ')}</small>${s.curriculum ? html`<small class="pl-scope"><b>Lehrplan:</b> ${s.curriculum}</small>` : html`<small class="pl-scope"><b>Lehrplan:</b> kein Bezug genannt</small>`}</li>`)}</ol>
        <p class="muted small">Bitte gleiche die Planung mit dem Lehrplan ab – Plenum kann das nicht prüfen. Reihenfolge, Zeiträume und Themen lassen sich danach in der Übersicht ändern.</p>`
      : html`<p class="ov-sub">Prüfe, ob du die ganze Antwort kopiert hast. Oft hilft es, den KI-Chat zu bitten: „Bitte gib nur den vollständigen JSON-Codeblock aus.“</p>`}
      ${r.errors && r.errors.length ? html`<div class="warn">${ic('alert')}<div><b>Probleme</b><ul class="replist">${r.errors.map((x) => html`<li>${x}</li>`)}</ul></div></div>` : ''}
      ${r.notes && r.notes.length ? html`<details class="repairs" open><summary>${r.notes.length} ${r.notes.length === 1 ? 'Hinweis' : 'Hinweise'}</summary><ul class="replist">${r.notes.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}
      <div class="ov-actions"><button class="btn" data-ai="back">${ic('arrowl')}Zurück</button>${ok ? html`<button class="btn primary" data-ai="create">${ic('check')}Jahresplan anlegen</button>` : ''}</div>`, { wide: true });
    on(box, {
      back: step2,
      create: async () => { try { const N = await api('/plans/fromplan', { method: 'POST', body: { text: answer, subject: P.subject, grade: P.grade } }); closeOv(); onCreated(N); } catch (e) { toast(e.message, 'err'); } },
    });
  }
  form();
}
