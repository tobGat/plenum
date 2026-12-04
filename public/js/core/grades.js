// Schulstufe als Auswahl (1.–13.). Ein vorhandener anderer Eintrag (z. B. „ab 12 Jahren“ aus einer älteren Lektion) bleibt wählbar.
import { html } from './dom.js';

export const GRADES = Array.from({ length: 13 }, (_, i) => `${i + 1}. Schulstufe`);
export function gradeOptions(value = '') {
  const v = String(value || '').trim();
  return html`<option value="">– keine Angabe –</option>${GRADES.map((g) => html`<option value="${g}" ${g === v ? 'selected' : ''}>${g}</option>`)}${v && !GRADES.includes(v) ? html`<option value="${v}" selected>${v}</option>` : ''}`;
}
