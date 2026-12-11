// Übersetzungshilfe am Gerät: Unter jedem deutschen Text, zu dem die Folie eine Übersetzung mitbringt, erscheint sie klein.
// Der deutsche Text bleibt stehen – das Kind folgt der Klasse und lernt die Wörter mit.
// Gesucht wird im fertig gezeichneten Inhalt: Ein Element, dessen Text genau einem übersetzten Text entspricht, bekommt die
// Übersetzung angehängt. So braucht kein Folientyp eigene Regeln.
import { md } from './dom.js';

const squeeze = (s) => String(s).replace(/\s+/g, '');
const bullet = /^\s*(?:[-•*–]|\d+[.)]|[a-zA-Z][.)])\s+/;
// Text so, wie er nach der Formatierung (fett, Links) im Dokument steht
function plain(src) { const d = document.createElement('div'); d.innerHTML = String(md(src)); return d.textContent; }

function lookup(tr) {
  const map = new Map();
  for (const [src, t] of Object.entries(tr)) {
    map.set(squeeze(plain(src)), t);
    // Info-Karten „1 · Titel“ zeigen die Nummer als Abzeichen und nur den Titel als Text
    const num = /^\d+\s*·\s*(.+)$/.exec(src);
    if (num) { const k = squeeze(plain(num[1])); if (k && !map.has(k)) map.set(k, t.replace(/^\d+\s*·\s*/, '')); }
    // mehrzeilige Texte erscheinen oft als Liste: zusätzlich Zeile für Zeile zuordnen
    const a = src.split('\n').map((x) => x.trim()).filter(Boolean), b = t.split('\n').map((x) => x.trim()).filter(Boolean);
    if (a.length > 1) {
      map.set(squeeze(a.map((x) => plain(x.replace(bullet, ''))).join('')), t);
      if (a.length === b.length) a.forEach((line, i) => { const k = squeeze(plain(line.replace(bullet, ''))); if (k && !map.has(k)) map.set(k, b[i].replace(bullet, '')); const kb = squeeze(plain(line)); if (kb && !map.has(kb)) map.set(kb, b[i]); }); // auch mit Aufzählungszeichen, falls die Ansicht es mitzeigt
    }
  }
  return map;
}

const SKIP = 'svg, input, textarea, select, option, script, style, .tr, [data-notr], [data-countdown]';
const INLINE = 'b, i, em, strong, a, u, mark, br';
// Übersetzungen in den gezeichneten Inhalt einsetzen; liefert die Zahl der eingesetzten Texte.
// replace (Einfache Sprache): der einfache Text ersetzt den ursprünglichen, statt darunter zu stehen.
export function applyTr(root, tr, lang, replace = false) {
  if (!tr || !root) return 0;
  const map = lookup(tr);
  let n = 0;
  for (const el of root.querySelectorAll('*')) {
    if (el.closest(SKIP) || el.closest('[data-trd]')) continue;
    const key = squeeze(el.textContent);
    if (!key || !map.has(key)) continue;
    // dasselbe steht in genau einem Kind (z. B. <p><b>…</b></p>)? Dann dort einsetzen, wo der Text wirklich steht
    if ([...el.children].some((c) => squeeze(c.textContent) === key && !c.matches(INLINE))) continue;
    const text = map.get(key);
    if (replace) {
      // nur reine Textstellen ersetzen: Listen und Karten bleiben aufgebaut, ihre Zeilen werden einzeln ersetzt
      if ([...el.children].some((c) => !c.matches(INLINE))) continue;
      if (squeeze(plain(text)) === key) continue; // unverändert
      el.dataset.trd = '1'; el.dataset.trorig = el.textContent;
      el.innerHTML = String(md(text)).split(String.fromCharCode(10)).join('<br>');
      n++;
      continue;
    }
    const t = document.createElement('span');
    t.className = 'tr'; t.lang = lang || ''; t.dir = 'auto'; t.innerHTML = String(md(text)); // md maskiert; **fett** und Links wie im deutschen Text
    el.dataset.trd = '1';
    el.appendChild(t);
    n++;
  }
  // Zweiter Durchgang: Text, der neben anderen Elementen steht – Rätsel-Hinweis vor „(5)“, Thema nach der Nummer „01“
  for (const el of root.querySelectorAll('*')) {
    if (!el.children.length || el.closest(SKIP) || el.closest('[data-trd]')) continue;
    const nodes = [...el.childNodes].filter((x) => x.nodeType === 3 && x.nodeValue.trim());
    if (!nodes.length) continue;
    const key = squeeze(nodes.map((x) => x.nodeValue).join(''));
    if (!key || !map.has(key)) continue;
    const text = map.get(key);
    if (replace) {
      if (squeeze(plain(text)) === key) continue;
      el.dataset.trd = '1'; el.dataset.trorig = nodes.map((x) => x.nodeValue).join('');
      nodes[0].nodeValue = `${/^\s/.test(nodes[0].nodeValue) ? ' ' : ''}${plain(text)} `; nodes.slice(1).forEach((x) => { x.nodeValue = ''; });
      n++;
      continue;
    }
    const t = document.createElement('span');
    t.className = 'tr'; t.lang = lang || ''; t.dir = 'auto'; t.innerHTML = String(md(text));
    el.dataset.trd = '1';
    el.appendChild(t);
    n++;
  }
  return n;
}

