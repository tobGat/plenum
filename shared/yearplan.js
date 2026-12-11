// Jahresplan mit KI planen: Plenum schreibt den Auftrag (Prompt) für einen KI-Chat und baut aus der Antwort einen Jahresplan –
// mehrere Themenserien in Reihenfolge, jede mit Platzhalter-Themen, Zeitraum und Lehrplanbezug. Inhalte erstellt die KI dabei nicht.
// Ob die Antwort dem Lehrplan wirklich entspricht, kann Plenum nicht prüfen – das bleibt bei der Lehrkraft.
import { seriesFromPlan } from './seriesplan.js';
import { SPAN_MAX } from './plan.js';
import { isObj, asArr, str } from './util.js';

export const YEAR_SERIES_MAX = 20; // höchstens so viele Themenserien aus einer Antwort
export const SCHOOLS = ['Volksschule', 'Mittelschule', 'AHS-Unterstufe', 'AHS-Oberstufe', 'Polytechnische Schule', 'BMHS (z. B. HAK, HTL, HLW)', 'Berufsschule', 'Sonderschule'];
const text = (v, max) => str(v).replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, lo, hi, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };

// attach = true: Die Lehrkraft hängt den Lehrplan (oder den Auszug für die Schulstufe) im KI-Chat an.
export function buildYearPrompt({ subject = '', grade = '', school = '', country = 'Österreich', hours = 0, weeks = 36, notes = '', attach = false } = {}) {
  const h = int(hours, 0, 12, 0), w = int(weeks, 10, 45, 36), land = text(country, 60) || 'Österreich';
  const units = h ? Math.round(h * w * 0.85) : 0; // rund 15 % bleiben frei für Wiederholung, Leistungsfeststellungen und Entfall
  const example = { titel: `${subject || 'Fach'} – Jahresplanung ${grade || 'Schulstufe'}`, fach: subject || 'Fach', schulstufe: grade || 'Schulstufe', beschreibung: 'Zwei kurze Sätze: Was steht in diesem Schuljahr im Mittelpunkt?', hinweis: 'Womit der Lehrplanbezug geprüft wurde – oder dass er nicht am Originaltext geprüft werden konnte',
    serien: [{ titel: 'Erstes Kapitel', zeitraum: 'Sept.–Okt.', lehrplan: 'Bezug in den Worten des Lehrplans (Kompetenzbereich bzw. Lehrstoff)', beschreibung: 'Zwei kurze Sätze: Worum geht es, und was können die Schüler:innen am Ende?',
      themen: [{ titel: 'Erstes Thema', notiz: 'Schwerpunkt in Stichworten', inhalte: ['Inhalt A', 'Inhalt B', 'Inhalt C'] }, { titel: 'Zweites Thema', notiz: 'Schwerpunkt in Stichworten', inhalte: ['Inhalt D', 'Inhalt E'] }] },
    { titel: 'Zweites Kapitel', zeitraum: 'Nov.–Dez.', lehrplan: '…', beschreibung: '…', themen: [{ titel: 'Thema', notiz: '…', inhalte: ['…'] }] }] };
  return [
    'Du hilfst einer Lehrkraft, die Jahresplanung für ein Unterrichtsfach zu erstellen. Sie wird in der Unterrichts-App „Plenum“ als Jahresplan angelegt: mehrere Themenserien (Kapitel) in der Reihenfolge des Schuljahres, jede mit ihren Themen (Unterrichtseinheiten).',
    '',
    'AUFGABE:',
    `Fach: ${text(subject, 40) || '(bitte ergänzen)'}`,
    `Schulstufe: ${text(grade, 40) || '(bitte ergänzen)'}`,
    ...(school ? [`Schulart: ${text(school, 60)}`] : []),
    `Land / Lehrplan: ${land}`,
    ...(h ? [`Wochenstunden: ${h}`] : []),
    `Unterrichtswochen im Schuljahr: etwa ${w}${units ? ` – das ergibt rund ${units} planbare Unterrichtseinheiten (der Rest bleibt frei für Wiederholung, Leistungsfeststellungen und Entfall)` : ''}`,
    ...(notes ? [`Wünsche der Lehrkraft: ${text(notes, 600)}`] : []),
    '',
    'LEHRPLAN:',
    ...[
      `Die Planung muss dem aktuell gültigen Lehrplan für dieses Fach, diese Schulstufe${school ? ' und diese Schulart' : ''} in ${land} entsprechen: Alles, was der Lehrplan für diese Schulstufe verbindlich vorsieht (Kompetenzbereiche, Lehrstoff, Anwendungsbereiche), kommt in der Planung vor. Nimm nichts auf, was erst für eine spätere Schulstufe vorgesehen ist.`,
      attach ? 'Die Lehrkraft hängt den Lehrplan (oder den Auszug für diese Schulstufe) an diese Nachricht an. Richte dich ausschließlich nach diesem Text. Ist keine Datei angehängt, erstelle keine Planung, sondern bitte zuerst um den Lehrplan.'
        : 'Rufe den Lehrplan im Original ab, wenn du das kannst (für Österreich z. B. im Rechtsinformationssystem des Bundes, ris.bka.gv.at). Kannst du das nicht, arbeite nach deinem Wissen und schreibe das ausdrücklich in „hinweis“.',
      '„lehrplan“ je Themenserie: der Bezug zum Lehrplan in dessen eigenen Begriffen (Kompetenzbereich bzw. Lehrstoff), höchstens 200 Zeichen. Erfinde keine Paragrafen, Seitenzahlen oder wörtlichen Zitate.',
      '„hinweis“: ein Satz, womit du den Lehrplanbezug geprüft hast (angehängte Datei, abgerufene Quelle) – oder dass er nicht am Originaltext geprüft werden konnte.',
    ].map((r, k) => `${k + 1}. ${r}`),
    '',
    'REGELN:',
    ...[
      'Erstelle KEINE Unterrichtsinhalte, Folien, Aufgaben oder Texte – nur die Gliederung des Schuljahres.',
      'Gliedere das Schuljahr in 5 bis 10 Themenserien (Kapitel) in der Reihenfolge, in der sie unterrichtet werden. Was auf anderem aufbaut, kommt später.',
      `Jede Themenserie hat 3 bis 10 Themen; ein Thema entspricht einer Unterrichtseinheit (eine Stunde oder Doppelstunde).${units ? ` Insgesamt etwa ${units} Themen, verteilt nach dem Gewicht der Inhalte im Lehrplan.` : ''}`,
      '„zeitraum“ je Themenserie: wann sie im Schuljahr liegt, kurz (z. B. „Sept.–Okt.“). Die Zeiträume folgen aufeinander und decken das Schuljahr von September bis Juni ab.',
      '„beschreibung“ der Themenserie: genau zwei kurze Sätze (zusammen höchstens 220 Zeichen).',
      '„titel“ von Serien und Themen: kurz und konkret, höchstens 50 Zeichen, ohne Nummer davor.',
      '„notiz“ je Thema: Schwerpunkt oder Lernziel in Stichworten, höchstens 120 Zeichen. „inhalte“: 2–5 Stichworte, was genau behandelt wird.',
      'Die Themen sind überschneidungsfrei: Jeder Inhalt steht bei genau EINEM Thema im ganzen Jahr. Plane Wiederholung und Übung als eigene Themen ein, wo der Lehrplan sie nahelegt.',
      'Antworte ausschließlich mit einem JSON-Codeblock in genau dieser Form, ohne Text davor oder danach:',
    ].map((r, k) => `${k + 1}. ${r}`),
    '',
    '```json',
    JSON.stringify(example, null, 2),
    '```',
  ].join('\n');
}

// Aus der Antwort (schon als Objekt gelesen) einen Jahresplan bauen.
// Liefert { plan: { title, subject, grade, description }, series: [{ span, curriculum, series (Themenserie mit Platzhaltern) }], hint, errors, notes }.
export function yearFromPlan(data, { subject = '', grade = '' } = {}) {
  const errors = [], notes = [];
  if (isObj(data) && isObj(data.jahresplan)) data = data.jahresplan;
  const raw = isObj(data) ? asArr(data.serien ?? data.themenserien ?? data.kapitel ?? data.series).filter(isObj) : [];
  if (!raw.length) { errors.push('In der Antwort wurden keine Themenserien gefunden (erwartet wird ein JSON-Objekt mit „serien“).'); return { plan: null, series: [], hint: '', errors, notes }; }
  if (raw.length > YEAR_SERIES_MAX) notes.push(`Mehr als ${YEAR_SERIES_MAX} Themenserien – der Rest wurde weggelassen`);
  const sub = text(subject, 40) || text(data.fach ?? data.subject, 40), grd = text(grade, 40) || text(data.schulstufe ?? data.grade ?? data.klasse, 40);
  const series = [];
  raw.slice(0, YEAR_SERIES_MAX).forEach((s, i) => {
    const title = text(s.titel ?? s.title ?? s.thema, 90), curriculum = text(s.lehrplan ?? s.lehrplanbezug ?? s.curriculum, 200), desc = text(s.beschreibung ?? s.description, 300);
    const r = seriesFromPlan({ titel: title || `Themenserie ${i + 1}`, fach: sub, schulstufe: grd, beschreibung: [curriculum ? desc.slice(0, Math.max(0, 388 - curriculum.length)).trim() : desc, curriculum ? `Lehrplan: ${curriculum}` : ''].filter(Boolean).join(' '), themen: s.themen ?? s.topics ?? s.einheiten ?? [] }, { subject: sub, grade: grd });
    if (!r.series) { notes.push(`„${title || `Themenserie ${i + 1}`}“ hat keine Themen und wurde weggelassen`); return; }
    r.notes.forEach((n) => notes.push(`${r.series.title}: ${n}`));
    r.series.subject = sub; r.series.grade = grd;
    series.push({ span: text(s.zeitraum ?? s.span ?? s.zeit, SPAN_MAX), curriculum, series: r.series });
  });
  if (!series.length) { errors.push('Keine der Themenserien enthält Themen.'); return { plan: null, series: [], hint: '', errors, notes }; }
  if (series.some((x) => !x.curriculum)) notes.push('Bei mindestens einer Themenserie fehlt der Lehrplanbezug');
  return { plan: { title: text(data.titel ?? data.title, 90) || [sub, grd].filter(Boolean).join(' – ') || 'Jahresplan', subject: sub, grade: grd, description: text(data.beschreibung ?? data.description, 400) }, series,
    hint: text(data.hinweis ?? data.hint, 300), errors, notes };
}
