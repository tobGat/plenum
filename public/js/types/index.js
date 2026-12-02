// Registry der Darstellungen (Gegenstück zu shared/types/index.js)
import { title, info, video, web, gap, lab, summary, sources } from './content.js';
import { mc, truefalse, sort, order, match, short, task } from './exercises.js';
import { puzzle } from './puzzle.js';
import { poll, scale, wordcloud, open } from './live.js';
import { quiz, leaderboard } from './quiz.js';

export const RENDER = { title, info, video, web, gap, lab, summary, sources, mc, truefalse, sort, order, match, short, puzzle, task, poll, scale, wordcloud, open, quiz, leaderboard };
