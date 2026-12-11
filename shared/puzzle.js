// Rätsel aus Wörtern bauen: Kreuzworträtsel und Wortsuche. Ohne DOM, ohne Zufall von außen – dieselben Wörter und derselbe
// Startwert ergeben immer dasselbe Gitter (Gerät, Beamer und Arbeitsblatt zeigen also dasselbe Rätsel).
import { hash } from './util.js';

export const PUZZLE_MIN = 2, PUZZLE_MAX = 14; // Buchstaben je Wort
// Wort fürs Gitter: Großbuchstaben, nur Buchstaben (ß → SS; Leerzeichen und Bindestriche entfallen)
// Akzentbuchstaben werden zum Grundbuchstaben (CAFÉ → CAFE), statt wegzufallen
export const puzzleWord = (w) => String(w ?? '').toUpperCase().replace(/[^A-ZÄÖÜ]/g, (c) => c.normalize('NFD')[0]).replace(/[^A-ZÄÖÜ]/g, '');

function rng(seed) {
  let s = parseInt(hash(String(seed)), 36) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const shuffle = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- Kreuzworträtsel ----------
const CW_MAX = 15; // größte Breite/Höhe
function tryLayout(words, order, rnd) {
  const grid = new Map(), placed = []; // grid: "x,y" → { ch, a, d } (a/d: gehört schon zu einem waagrechten/senkrechten Wort)
  let x0 = 0, y0 = 0, x1 = -1, y1 = -1;
  const at = (x, y) => grid.get(`${x},${y}`);
  const fits = (w, x, y, dir) => {
    const dx = dir === 'a' ? 1 : 0, dy = 1 - dx, n = w.length;
    if (at(x - dx, y - dy) || at(x + dx * n, y + dy * n)) return -1;
    let cross = 0;
    for (let k = 0; k < n; k++) {
      const cx = x + dx * k, cy = y + dy * k, c = at(cx, cy);
      if (c) { if (c.ch !== w[k] || c[dir]) return -1; cross++; } else if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return -1;
    }
    if (cross === n) return -1;
    const nx0 = Math.min(x0, x), ny0 = Math.min(y0, y), nx1 = Math.max(x1, x + dx * (n - 1)), ny1 = Math.max(y1, y + dy * (n - 1));
    if (nx1 - nx0 + 1 > CW_MAX || ny1 - ny0 + 1 > CW_MAX) return -1;
    return cross * 100 - ((nx1 - nx0 + 1) * (ny1 - ny0 + 1) - (x1 - x0 + 1) * (y1 - y0 + 1)); // viele Kreuzungen, wenig Wachstum
  };
  const put = (i, x, y, dir) => {
    const w = words[i], dx = dir === 'a' ? 1 : 0, dy = 1 - dx;
    for (let k = 0; k < w.length; k++) { const key = `${x + dx * k},${y + dy * k}`, c = grid.get(key) || { ch: w[k], a: false, d: false }; c[dir] = true; grid.set(key, c); }
    if (!placed.length) { x0 = x; y0 = y; x1 = x; y1 = y; }
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + dx * (w.length - 1)); y1 = Math.max(y1, y + dy * (w.length - 1));
    placed.push({ i, x, y, dir });
  };
  let rest = order.slice();
  put(rest.shift(), 0, 0, rnd() < 0.5 ? 'a' : 'd');
  for (let pass = 0; pass < 3 && rest.length; pass++) {
    const still = [];
    for (const i of rest) {
      const w = words[i];
      let best = null, bs = -Infinity;
      for (const [key, c] of grid) {
        const [cx, cy] = key.split(',').map(Number);
        for (let k = 0; k < w.length; k++) {
          if (w[k] !== c.ch) continue;
          for (const dir of ['a', 'd']) {
            if (c[dir]) continue;
            const x = dir === 'a' ? cx - k : cx, y = dir === 'a' ? cy : cy - k, sc = fits(w, x, y, dir);
            if (sc < 0) continue;
            const s2 = sc + rnd() * 0.5;
            if (s2 > bs) { bs = s2; best = { x, y, dir }; }
          }
        }
      }
      if (best) put(i, best.x, best.y, best.dir); else still.push(i);
    }
    if (still.length === rest.length) { rest = still; break; }
    rest = still;
  }
  return { grid, placed, skipped: rest, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
// words: [{ word, clue }] (word schon als puzzleWord). Liefert { w, h, rows (Zeilen: Buchstabe oder ''), nums ("x,y" → Nummer), entries, skipped }
export function crossword(list, seed = '') {
  const words = list.map((x) => x.word), idx = words.map((_, i) => i).filter((i) => words[i].length >= PUZZLE_MIN);
  if (!idx.length) return { w: 0, h: 0, rows: [], nums: {}, entries: [], skipped: words.map((_, i) => i) };
  const rnd = rng(`cw${seed}${words.join('|')}`), byLen = idx.slice().sort((a, b) => words[b].length - words[a].length);
  let best = null;
  for (let t = 0; t < 40; t++) {
    const order = t === 0 ? byLen : [byLen[t % Math.min(3, byLen.length)], ...shuffle(byLen.filter((i) => i !== byLen[t % Math.min(3, byLen.length)]), rnd)];
    const L = tryLayout(words, order, rnd), score = L.skipped.length * 10000 + Math.max(L.w, L.h) * 100 + L.w * L.h + (L.h > L.w ? 30 : 0); // lieber breit als hoch
    if (!best || score < best.score) best = { ...L, score };
    if (!L.skipped.length && t >= 12) break;
  }
  const { grid, placed, x0, y0, w, h } = best;
  const rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => { const c = grid.get(`${x + x0},${y + y0}`); return c ? c.ch : ''; }));
  const starts = placed.map((p) => ({ ...p, x: p.x - x0, y: p.y - y0 })).sort((a, b) => a.y - b.y || a.x - b.x || (a.dir < b.dir ? -1 : 1));
  const nums = {}; let n = 0;
  const entries = starts.map((p) => { const k = `${p.x},${p.y}`; if (!nums[k]) nums[k] = ++n; return { i: p.i, nr: nums[k], dir: p.dir, x: p.x, y: p.y, word: words[p.i], clue: list[p.i].clue || '' }; });
  const skipped = words.map((_, i) => i).filter((i) => !placed.some((p) => p.i === i));
  return { w, h, rows, nums, entries, skipped };
}

// ---------- Wortsuche ----------
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]]; // nur vorwärts lesbar: nach rechts, nach unten, schräg
const FILL = 'ABCDEFGHIKLMNOPRSTUWEANRSTIEN';
// Liefert { size, rows (Zeilen aus Buchstaben), placed: [{ i, word, x, y, dx, dy }], skipped }
export function wordsearch(list, seed = '') {
  const words = list.map((x) => x.word), idx = words.map((_, i) => i).filter((i) => words[i].length >= PUZZLE_MIN).sort((a, b) => words[b].length - words[a].length);
  const rnd = rng(`ws${seed}${words.join('|')}`), letters = idx.reduce((n, i) => n + words[i].length, 0), longest = Math.max(0, ...idx.map((i) => words[i].length));
  let size = Math.min(PUZZLE_MAX, Math.max(8, longest, Math.ceil(Math.sqrt(letters * 1.9))));
  for (; ; size++) {
    const g = Array.from({ length: size }, () => Array(size).fill('')), placed = [], skipped = [];
    for (const i of idx) {
      const w = words[i];
      let done = false;
      for (let t = 0; t < 300 && !done; t++) {
        const [dx, dy] = DIRS[Math.floor(rnd() * (t < 200 ? DIRS.length : 2))];
        const xs = size - (dx ? w.length - 1 : 0), ys = size - (dy ? w.length - 1 : 0);
        if (xs <= 0 || ys <= 0) continue;
        const x = Math.floor(rnd() * xs), y = dy < 0 ? w.length - 1 + Math.floor(rnd() * ys) : Math.floor(rnd() * ys);
        let ok = true;
        for (let k = 0; k < w.length && ok; k++) { const c = g[y + dy * k][x + dx * k]; if (c && c !== w[k]) ok = false; }
        if (!ok) continue;
        for (let k = 0; k < w.length; k++) g[y + dy * k][x + dx * k] = w[k];
        placed.push({ i, word: w, x, y, dx, dy }); done = true;
      }
      if (!done) skipped.push(i);
    }
    if (skipped.length && size < PUZZLE_MAX) continue;
    const pool = FILL + words.join('');
    // Füllbuchstaben dürfen kein gesuchtes Wort ein zweites Mal ergeben (das Kind fände es – und nichts geschähe): notfalls neu würfeln
    let rows;
    for (let t = 0; t < 40; t++) { rows = g.map((row) => row.map((c) => c || pool[Math.floor(rnd() * pool.length)])); if (placed.every((p) => countWord(rows, p.word) <= 1)) break; }
    return { size, rows, placed: placed.sort((a, b) => a.i - b.i), skipped: [...skipped, ...words.map((_, i) => i).filter((i) => words[i].length < PUZZLE_MIN)] };
  }
}
// Wie oft steht ein Wort im Gitter (alle acht Richtungen; ein Palindrom zählt je Stelle einmal)?
function countWord(rows, w) {
  const n = rows.length, pal = w === [...w].reverse().join('');
  let c = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    if (!dx && !dy) continue;
    let k = 0;
    while (k < w.length) { const r = rows[y + dy * k]; if (!r || r[x + dx * k] !== w[k]) break; k++; }
    if (k === w.length) c++;
  }
  return pal ? c / 2 : c;
}
// Felder eines gefundenen Wortes der Wortsuche
export const wsCells = (p) => Array.from({ length: p.word.length }, (_, k) => [p.x + p.dx * k, p.y + p.dy * k]);

// Rätsel einer Folie (zwischengespeichert; es hängt nur von den Wörtern ab): { variant, words: [{ word, clue }], cw | ws }
const CACHE = new Map();
export function puzzleOf(s) {
  const words = (s.words || []).map((x) => ({ word: puzzleWord(x.word), clue: String(x.clue || '') })), variant = s.variant === 'wordsearch' ? 'wordsearch' : 'crossword';
  const key = `${variant}|${JSON.stringify(words)}`;
  if (!CACHE.has(key)) { if (CACHE.size > 60) CACHE.clear(); CACHE.set(key, variant === 'wordsearch' ? { variant, words, ws: wordsearch(words) } : { variant, words, cw: crossword(words) }); }
  return CACHE.get(key);
}
