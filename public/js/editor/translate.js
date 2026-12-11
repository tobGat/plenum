// Editor: Übersetzungen einer Lektion vorbereiten – für Kinder, die Deutsch erst lernen.
// Derselbe Weg wie bei der KI-Erstellung: Auftrag kopieren, in einem KI-Chat der eigenen Wahl absenden, Antwort einfügen.
// Plenum selbst schickt dabei nichts ins Internet; die Übersetzungen liegen danach in der Lektion.
import { html, toast, copyText } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { overlay, closeOv } from '../core/overlay.js';
import { LANGS, MAX_LANGS, SIMPLE, langCode, langInfo, trStrings, trStatus, trPrompt, parseTrAnswer } from '/shared/i18n.js';

const CHATS = 'z. B. ChatGPT, Microsoft Copilot, Gemini, Claude oder den KI-Chat deiner Schule';
function on(box, handlers) { box.addEventListener('click', (e) => { const b = e.target.closest('[data-tr]'); if (b && box.contains(b) && handlers[b.dataset.tr]) { e.preventDefault(); handlers[b.dataset.tr](b); } }); return box; }

// getLesson(): aktuelle Lektion · onApply(i18n | null): Übersetzungen übernehmen (der Editor speichert und merkt sich den Schritt)
export function showTranslate({ getLesson, onApply }) {
  const list = () => {
    const L = getLesson(), all = trStrings(L), st = trStatus(L), have = new Set(st.map((x) => x.code));
    const free = LANGS.filter((l) => !have.has(l.code)), full = st.length >= MAX_LANGS;
    const box = overlay(html`<div class="ov-ic">${ic('globe')}</div><h2>Übersetzungen für die Klasse</h2>
      <p class="muted">Für Kinder, die Deutsch erst lernen: Am eigenen Gerät wählen sie ihre Sprache, dann steht die Übersetzung klein unter dem deutschen Text. Übersetzt werden Überschriften, Fragen, Aufträge, Infotexte und Antwortmöglichkeiten – Lösungswörter (Lückentext, Rätsel, Kurzantwort) bleiben deutsch. <b>Einfache Sprache</b> hilft auch Kindern, denen das Lesen schwerfällt: Dort ersetzt der einfache Text den ursprünglichen. Die Geräte brauchen dafür kein Internet.</p>
      ${st.length ? html`<div class="trlist">${st.map((x) => { const miss = x.total - x.done;
        return html`<div class="trrow"><div><b>${x.name}</b><small class="${miss ? 'trmiss' : 'trok'}">${miss ? html`${ic('alert')}${x.done} von ${x.total} Texten übersetzt – ${miss} ${miss === 1 ? 'fehlt' : 'fehlen'}` : html`${ic('check')}alle ${x.total} Texte übersetzt`}</small></div>
          <span class="trbtns">${miss ? html`<button class="btn primary" data-tr="go" data-code="${x.code}" data-mode="missing">${ic('sparkles')}Fehlende ergänzen</button>` : ''}<button class="btn" data-tr="go" data-code="${x.code}" data-mode="all">${ic('refresh')}Neu übersetzen</button><button class="btn" data-tr="remove" data-code="${x.code}" title="Diese Sprache entfernen" aria-label="${x.name} entfernen">${ic('trash')}</button></span></div>`; })}</div>` : ''}
      ${full ? html`<p class="muted">Mehr als ${MAX_LANGS} Sprachen sind nicht möglich.</p>` : html`<div class="tradd"><label class="fl"><span class="fl-l">${st.length ? 'Weitere Sprache' : 'Sprache'}</span><select class="field" id="trLang">${free.map((l) => html`<option value="${l.code}">${l.name}</option>`)}<option value="">Andere Sprache …</option></select></label>
        <label class="fl" id="trOtherBox" hidden><span class="fl-l">Name der Sprache</span><input class="field" id="trOther" maxlength="40" placeholder="z. B. Spanisch"></label>
        <button class="btn primary" data-tr="add">${ic('sparkles')}Übersetzen</button></div>`}
      <p class="muted trfoot">${all.length} Texte in dieser Lektion. Änderst du später einen deutschen Text, fehlt nur dessen Übersetzung – mit „Fehlende ergänzen“ holst du sie nach.</p>
      <div class="ov-actions"><button class="btn" data-tr="close">Schließen</button></div>`, { wide: true });
    const sel = box.querySelector('#trLang'), other = box.querySelector('#trOtherBox');
    const sync = () => { if (other) other.hidden = !!sel.value; };
    if (sel) { sel.addEventListener('change', sync); sync(); }
    on(box, {
      close: () => closeOv(),
      remove: (b) => { const i18n = { ...(getLesson().i18n || {}) }; delete i18n[b.dataset.code]; onApply(Object.keys(i18n).length ? i18n : null); toast('Sprache entfernt – mit „Rückgängig“ kommt sie zurück.'); list(); },
      go: (b) => { const e = (getLesson().i18n || {})[b.dataset.code]; step(b.dataset.code, e.name, b.dataset.mode); },
      add: () => {
        if (!trStrings(L, SIMPLE).length) { toast('Diese Lektion enthält noch keine Texte zum Übersetzen.', 'err'); return; }
        if (sel.value) { step(sel.value, langInfo(sel.value).name, 'all'); return; }
        const name = box.querySelector('#trOther').value.replace(/\s+/g, ' ').trim();
        if (name.length < 2) { toast('Bitte den Namen der Sprache eintragen.', 'err'); box.querySelector('#trOther').focus(); return; }
        step(langCode(name), name, 'all');
      },
    });
  };

  const step = (code, name, mode, answer = '') => {
    const L = getLesson(), old = ((L.i18n || {})[code] || {}).map || {}, all = trStrings(L, code), simple = code === SIMPLE;
    const strings = mode === 'missing' ? all.filter((s) => !old[s]) : all;
    const prompt = trPrompt(L, name, strings, code);
    const box = overlay(html`<div class="ov-ic">${ic('globe')}</div><h2>${name}: ${strings.length} ${strings.length === 1 ? 'Text' : 'Texte'} ${simple ? 'vereinfachen' : 'übersetzen'}</h2>
      <ol class="aisteps">
        <li><div class="ais-h"><b>Auftrag kopieren</b><span class="ais-a"><button class="btn primary" data-tr="copy">${ic('copy')}Auftrag kopieren</button></span></div>
          <details class="aiprompt"><summary>Auftrag ansehen (${prompt.length.toLocaleString('de-AT')} Zeichen)</summary><textarea class="field mono" rows="7" readonly>${prompt}</textarea></details></li>
        <li><b>In einem KI-Chat einfügen und absenden</b><small class="muted">${CHATS}. Bricht die Antwort mitten im Text ab, bitte den Chat: „Bitte weiter.“ – oder übernimm, was da ist, und ergänze den Rest danach.</small></li>
        <li><b>Die komplette Antwort kopieren und hier einfügen</b><textarea class="field mono" rows="6" id="trAnswer" placeholder="Antwort des KI-Chats hier einfügen …">${answer}</textarea></li>
      </ol>
      <p class="muted">${simple ? 'Bitte lies die einfachen Texte gegen: Sie ersetzen am Gerät der Kinder das Original – Inhalt und Aufgabe müssen dieselben bleiben.' : 'Bitte lies die Übersetzung nach Möglichkeit gegen oder lass sie von jemandem prüfen, der die Sprache spricht – KI-Übersetzungen können Fehler enthalten.'}</p>
      <div class="ov-actions"><button class="btn" data-tr="back">${ic('arrowl')}Zurück</button><button class="btn primary" data-tr="apply">${ic('check')}${simple ? 'Texte übernehmen' : 'Übersetzung übernehmen'}</button></div>`, { wide: true });
    const ta = box.querySelector('.aiprompt textarea');
    on(box, {
      copy: async (b) => { const ok = await copyText(prompt, ta); toast(ok ? 'Auftrag kopiert – jetzt im KI-Chat einfügen' : 'Kopieren nicht möglich – bitte im Feld markieren und kopieren', ok ? 'ok' : 'err'); if (ok) b.classList.add('done'); else box.querySelector('.aiprompt').open = true; },
      back: () => list(),
      apply: () => {
        const text = box.querySelector('#trAnswer').value;
        if (!text.trim()) { toast('Bitte zuerst die Antwort des KI-Chats einfügen', 'err'); box.querySelector('#trAnswer').focus(); return; }
        const r = parseTrAnswer(text, strings, { same: simple });
        if (r.error) { toast(r.error, 'err'); return; }
        // nur Übersetzungen behalten, deren deutscher Text es in der Lektion noch gibt
        const keep = new Set(all), map = Object.fromEntries(Object.entries({ ...old, ...r.map }).filter(([k]) => keep.has(k)));
        onApply({ ...(getLesson().i18n || {}), [code]: { name, map } });
        toast(r.missing ? `${Object.keys(r.map).length} Texte übernommen – ${r.missing} fehlen noch („Fehlende ergänzen“).` : `${name}: alle Texte ${simple ? 'vereinfacht' : 'übersetzt'}.`, r.missing ? 'err' : 'ok');
        list();
      },
    });
  };
  list();
}
