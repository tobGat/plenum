// Registry aller Folientypen (Datenteil; Darstellung in public/js/types/)
import { title, info, video, web, gap, lab, summary, sources } from './content.js';
import { mc, truefalse, sort, order, match, label, short, puzzle, task } from './exercises.js';
import { poll, rank, scale, wordcloud, open, ask } from './live.js';
import { quiz, leaderboard } from './quiz.js';

export const TYPE_LIST = [title, info, video, mc, truefalse, sort, order, match, label, short, gap, puzzle, task, web, poll, rank, scale, wordcloud, open, ask, quiz, leaderboard, lab, summary, sources];
export const TYPES = Object.fromEntries(TYPE_LIST.map((t) => [t.type, t]));
export const GROUPS = ['Inhalt', 'Aufgaben', 'Live'];
// Aufgaben mit richtig/falsch: SELF_TYPES haben vorne eine Auswertung zum Umschalten; CHECK_TYPES zählen für die Ergebnisse je Kind
export const SELF_TYPES = TYPE_LIST.filter((t) => t.selfCheck && t.live).map((t) => t.type);
export const CHECK_TYPES = [...TYPE_LIST.filter((t) => t.selfCheck).map((t) => t.type), 'quiz'];

// Häufige andere Namen (z. B. aus KI-Antworten)
export const SYNONYMS = {
  titel: 'title', titelfolie: 'title', intro: 'title', start: 'title', cover: 'title',
  information: 'info', infofolie: 'info', text: 'info', erklaerung: 'info', content: 'info', cards: 'info',
  website: 'web', webseite: 'web', internetseite: 'web', link: 'web', url: 'web', browser: 'web', scratch: 'web',
  film: 'video', clip: 'video', youtube: 'video', videoclip: 'video', movie: 'video',
  multiple_choice: 'mc', multiplechoice: 'mc', single_choice: 'mc', choice: 'mc', auswahl: 'mc', frage: 'mc',
  true_false: 'truefalse', richtig_falsch: 'truefalse', richtigfalsch: 'truefalse', wahr_falsch: 'truefalse', tf: 'truefalse',
  zuordnen: 'sort', zuordnung: 'sort', sorting: 'sort', categorize: 'sort', kategorien: 'sort',
  reihenfolge: 'order', ordnen: 'order', sequence: 'order', ordering: 'order', sortieren: 'order', ablauf: 'order',
  paare: 'match', paare_verbinden: 'match', verbinden: 'match', matching: 'match', pairs: 'match', memory: 'match',
  raetsel: 'puzzle', kreuzwortraetsel: 'puzzle', kreuzwort: 'puzzle', crossword: 'puzzle', wortsuche: 'puzzle', wortsuchraetsel: 'puzzle', wordsearch: 'puzzle', word_search: 'puzzle', suchsel: 'puzzle', buchstabensalat: 'puzzle',
  kurzantwort: 'short', short_answer: 'short', shortanswer: 'short', eingabe: 'short', antwort: 'short', rechnen: 'short',
  lueckentext: 'gap', lückentext: 'gap', fill: 'gap', cloze: 'gap', fill_in: 'gap',
  arbeitsauftrag: 'task', auftrag: 'task', book: 'task', buch: 'task', assignment: 'task',
  umfrage: 'poll', abstimmung: 'poll', vote: 'poll', survey: 'poll',
  bild_beschriften: 'label', beschriften: 'label', beschriftung: 'label', hotspot: 'label', hotspots: 'label', labeling: 'label',
  fragen: 'ask', fragen_der_klasse: 'ask', fragerunde: 'ask', questions: 'ask', qa: 'ask', q_and_a: 'ask',
  rangfolge: 'rank', ranking_umfrage: 'rank', priorisieren: 'rank', prioritaeten: 'rank', reihung: 'rank', zeitstrahl: 'order', zeitleiste: 'order', timeline: 'order',
  skala: 'scale', bewertung: 'scale', rating: 'scale', likert: 'scale',
  wortwolke: 'wordcloud', word_cloud: 'wordcloud', wordcloud: 'wordcloud', woerterwolke: 'wordcloud',
  offen: 'open', offene_frage: 'open', open_ended: 'open', freitext: 'open', openended: 'open',
  quizfrage: 'quiz', ranking: 'leaderboard', rangliste: 'leaderboard', bestenliste: 'leaderboard',
  labor: 'lab', diagrammlabor: 'lab', zusammenfassung: 'summary', ueberblick: 'summary', quellen: 'sources', literatur: 'sources',
};

export function resolveType(t) {
  const k = String(t || '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
  if (TYPES[k]) return k;
  return SYNONYMS[k] || SYNONYMS[k.replace(/_/g, '')] || null;
}
