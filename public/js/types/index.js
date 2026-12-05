// Registry der Darstellungen (Gegenstück zu shared/types/index.js)
import { title, info, video, web, gap, lab, summary, sources } from './content.js';
import { mc, truefalse, sort, order, match, label, short, task } from './exercises.js';
import { puzzle } from './puzzle.js';
import { poll, rank, scale, wordcloud, open, ask } from './live.js';
import { quiz, leaderboard } from './quiz.js';

export const RENDER = { title, info, video, web, gap, lab, summary, sources, mc, truefalse, sort, order, match, label, short, puzzle, task, poll, rank, scale, wordcloud, open, ask, quiz, leaderboard };
