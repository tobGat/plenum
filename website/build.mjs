// Baut die Infoseite https://plenum.schulapps.at nach dist-site/ – rein statisch, ohne externe Dateien; ein kleines eigenes Skript (site.js) für die Scroll-Effekte.
// Die Datenschutzerklärung entsteht aus PRIVACY.md, ergänzt um den Abschnitt zur Website.
// Aufruf: npm run build:site   (ausliefern: npm run stage:site, siehe README → „Website“)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_LIST } from '../shared/types/index.js';
import { IC } from '../public/js/core/icons.js';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(root, 'dist-site');
const SITE = 'https://plenum.schulapps.at';

// Link zur App im Microsoft Store (Partner Center → Produktidentität → Store-ID):
// https://apps.microsoft.com/detail/<Store-ID>. Leer = Hinweis „Bald im Microsoft Store“.
const STORE_URL = 'https://apps.microsoft.com/detail/9NXX8BGWT57B';

const read = (p) => readFileSync(join(root, p), 'utf8');
const storeButton = STORE_URL ? `<a class="btn" href="${STORE_URL}" rel="noopener">Im Microsoft Store laden</a>` : '<span class="btn btn-soon">Bald im Microsoft Store</span>';
// Texte der Startseite, die davon abhängen, ob die App schon im Store ist
const storeTexts = STORE_URL
  ? { '{{STORE_BADGE}}': 'Jetzt im Microsoft Store', '{{FINAL_TITLE}}': 'Jetzt im Microsoft Store verfügbar', '{{FINAL_TEXT}}': 'Plenum ist kostenlos und in wenigen Sekunden installiert – für Windows 10 und 11, ohne Konto. Für Mac und Linux gibt es eigene Anleitungen.', '{{STORE_LEAD}}': 'Jetzt im Microsoft Store' }
  : { '{{STORE_BADGE}}': 'Bald im Microsoft Store', '{{FINAL_TITLE}}': 'Plenum erscheint in Kürze', '{{FINAL_TEXT}}': 'Die App wird gerade für den Microsoft Store vorbereitet. Sobald sie verfügbar ist, findest du hier den Link.', '{{STORE_LEAD}}': 'Bald im Microsoft Store' };
// Kacheln aller Folientypen: Namen, Gruppen und Symbole kommen aus der App – die Seite zählt also immer richtig mit.
const TYPE_TEXT = {
  title: 'Großer Einstieg mit Themen-Kacheln', info: 'Erklärung in Karten, mit Bild oder Diagramm', video: 'Verlinktes Video am Beamer, Aufträge auf den Geräten',
  mc: 'Eine oder mehrere richtige Antworten, sofort Rückmeldung', truefalse: 'Aussagen beurteilen', sort: 'Begriffe in Kategorien einordnen', order: 'Schritte ordnen – oder Ereignisse auf den Zeitstrahl legen',
  match: 'Zusammengehöriges verbinden', label: 'Begriffe den Punkten in einem Bild zuordnen', short: 'Kurze Antwort eintippen: Wort oder Zahl', gap: 'Wörter aus dem Wortkasten in die Lücken ziehen', puzzle: 'Kreuzworträtsel oder Wortsuche aus deinen Begriffen',
  task: 'Auftrag fürs Heft mit „Ich bin fertig“ und Timer', web: 'Die Klasse arbeitet auf einer Website deiner Wahl', poll: 'Abstimmung als Live-Diagramm', rank: 'Die Klasse reiht Möglichkeiten nach Wichtigkeit', ask: 'Die Klasse stellt Fragen und stimmt für die wichtigsten', scale: 'Einschätzen – auch vorher und nachher',
  wordcloud: 'Begriffe der Klasse als Wolke', open: 'Freitext, sichtbar erst nach deiner Freigabe', quiz: 'Frage auf Zeit mit Punkten', leaderboard: 'Punktestand mit Spitznamen',
  lab: 'Die Klasse verstellt Diagramme und gibt sie ab', summary: 'Das Wichtigste in Kacheln', sources: 'Verwendete Quellen mit Links',
};
const TYPE_ICON = { web: 'globe', sources: 'book' };
const typeTiles = TYPE_LIST.map((x) => {
  if (!TYPE_TEXT[x.type]) throw new Error(`Website: Kurztext für den Folientyp „${x.type}“ fehlt (website/build.mjs)`);
  return `      <article class="type" data-g="${x.group}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[TYPE_ICON[x.type] || x.icon] || IC.star}</svg><b>${x.label}</b><span>${TYPE_TEXT[x.type]}</span></article>`;
}).join('\n');
// Kleines Kreuzworträtsel für das gezeichnete Arbeitsblatt (x = Kästchen)
const crossword = ['..x....', 'xxxxx..', '..x.x..', '..xxxxx', '....x..'].join('').split('').map((c) => `<span${c === 'x' ? ' class="x"' : ''}></span>`).join('');
const withStore = (s) => Object.entries({ '{{STORE_BUTTON}}': storeButton, ...storeTexts, '{{TYPE_TILES}}': typeTiles, '{{TYPE_COUNT}}': String(TYPE_LIST.length), '{{CROSSWORD}}': crossword }).reduce((t, [k, v]) => t.replaceAll(k, v), s);

// Sehr kleines Markdown (Überschriften, Absätze, Listen, fett, kursiv, Code) für die Datenschutzerklärung
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/([\w.+-]+@[\w-]+\.[\w.-]+)/g, '<a href="mailto:$1">$1</a>');
function markdown(md) {
  const html = [];
  let list = null, para = [];
  const flushP = () => { if (para.length) { html.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushL = () => { if (list) { html.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,3})\s+(.*)$/), li = line.match(/^\s*(-|\d+\.)\s+(.*)$/);
    if (h) { flushP(); flushL(); html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); }
    else if (li) { flushP(); const tag = li[1] === '-' ? 'ul' : 'ol'; if (!list || list.tag !== tag) { flushL(); list = { tag, items: [] }; } list.items.push(li[2]); }
    else if (!line.trim()) { flushP(); flushL(); }
    else if (list && /^\s{2,}/.test(raw)) list.items[list.items.length - 1] += ' ' + line.trim();
    else { flushL(); para.push(line.trim()); }
  }
  flushP(); flushL();
  return html.join('\n');
}

// Kennung aus dem Inhalt: Nach einer Änderung lädt der Browser Gestaltung und Skript neu statt die alte Fassung aus dem Zwischenspeicher zu nehmen
const ver = (file) => createHash('sha256').update(read(file)).digest('hex').slice(0, 10);
// Pfade ab der Wurzel (/style.css …): nginx liefert die 404-Seite auch unter /foo/bar aus.
function layout({ title, description, path, body }) {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Plenum">
<meta property="og:locale" content="de_AT">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/img/og.jpg?v=4">
<meta property="og:image:secure_url" content="${SITE}/img/og.jpg?v=4">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Plenum – Mach deine Klasse zum Plenum: Aufgabe auf einem Laptop und Umfrage auf einem Tablet">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${SITE}/img/og.jpg?v=4">
<meta name="theme-color" content="#4f46e5">
<link rel="icon" type="image/png" href="/img/icon.png">
<link rel="stylesheet" href="/style.css?v=${ver('website/style.css')}">
<script src="/site.js?v=${ver('website/site.js')}" defer></script>
</head>
<body>
<div id="progress" aria-hidden="true"></div>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/"><img src="/img/icon.png" alt="" width="36" height="36"><span>Plenum</span></a>
    <nav aria-label="Hauptmenü">
      <a href="/#warum">Warum</a>
      <a href="/#stunde">Eine Stunde</a>
      <a href="/#phasen">Werkzeuge</a>
      <a href="/#probieren">Ausprobieren</a>
      <a href="/#fuehrung">Im Unterricht</a>
      <a href="/#editor">Vorbereiten</a>
      <a href="/#papier">Papier</a>
      <a href="/#designs">Designs</a>
      <a href="/#datenschutz">Datenschutz</a>
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer>
  <div class="wrap foot">
    <a class="brand" href="/"><img src="/img/icon.png" alt="" width="26" height="26"><span>Plenum</span></a>
    <nav aria-label="Rechtliches">
      <a href="/mac.html">Für Mac</a>
      <a href="/linux.html">Für Linux</a>
      <a href="/impressum.html">Impressum</a>
      <a href="/datenschutz.html">Datenschutz</a>
      <a href="https://github.com/tobGat/plenum" rel="noopener">Quellcode (GPL 3.0)</a>
      <a href="https://schulapps.at">Weitere Lern-Apps: schulapps.at</a>
      <a href="https://ko-fi.com/tobiasgatterbauer" target="_blank" rel="noopener">Plenum unterstützen (Ko-fi)</a>
    </nav>
    <p class="copy">© 2026 Tobias Gatterbauer</p>
    <p class="tm">Microsoft und Windows sind Marken der Microsoft-Unternehmensgruppe. Plenum steht in keiner Verbindung zu diesem Unternehmen.</p>
  </div>
</footer>
</body>
</html>
`;
}

// Datenschutz: Abschnitt „Diese Website“ vor „Kinder“ einfügen
const appPolicy = read('PRIVACY.md');
const sitePolicy = read('website/content/datenschutz-website.md');
const MARK = '## Kinder';
if (!appPolicy.includes(MARK)) throw new Error(`PRIVACY.md: Abschnitt „${MARK}“ fehlt`);
const policy = appPolicy.replace('# Datenschutzrichtlinie – Plenum', '# Datenschutzerklärung')
  .replace(/(\*\*Stand: [^\n]+\n)/, '$1\nDiese Erklärung gilt für die App Plenum und für diese Website.\n')
  .replace(MARK, `${sitePolicy.trim()}\n\n${MARK}`);

const pages = {
  'index.html': layout({
    title: 'Plenum – Mach deine Klasse zum Plenum',
    description: storeTexts['{{STORE_LEAD}}'] + ': Plenum führt Schritt für Schritt durch die Stunde. Du präsentierst am Beamer, alle Schüler:innen antworten auf ihren Laptops oder iPads – und du siehst sofort, wo die Klasse steht. Ohne Konto, ohne Cloud.',
    path: '/',
    body: withStore(read('website/pages/index.html')),
  }),
  'datenschutz.html': layout({
    title: 'Datenschutzerklärung – Plenum',
    description: 'Datenschutzerklärung für die App Plenum und die Website plenum.schulapps.at.',
    path: '/datenschutz.html',
    body: `<article class="wrap legal">\n${markdown(policy)}\n</article>`,
  }),
  'mac.html': layout({ title: 'Plenum auf dem Mac installieren', description: 'In fünf Schritten zur eigenen Plenum-App auf dem Mac – mit einem einzigen Befehl im Terminal, ohne Vorwissen und ohne Admin-Passwort. Updates kommen von selbst.', path: '/mac.html', body: read('website/pages/mac.html') }),
  'linux.html': layout({ title: 'Plenum unter Linux installieren', description: 'Plenum unter Linux: Paket laden (.deb für Ubuntu, Mint und Debian oder AppImage für andere Distributionen), installieren, starten – Schritt für Schritt erklärt.', path: '/linux.html', body: read('website/pages/linux.html') }),
  'impressum.html': layout({ title: 'Impressum – Plenum', description: 'Impressum von plenum.schulapps.at.', path: '/impressum.html', body: read('website/pages/impressum.html') }),
  '404.html': layout({ title: 'Seite nicht gefunden – Plenum', description: 'Diese Seite gibt es nicht.', path: '/404.html',
    body: '<div class="notfound"><h1>Seite nicht gefunden</h1><p>Diese Adresse gibt es hier nicht.</p><p><a class="btn" href="/">Zur Startseite</a></p></div>' }),
};

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });
for (const [name, html] of Object.entries(pages)) writeFileSync(join(out, name), html);
writeFileSync(join(out, 'style.css'), read('website/style.css'));
writeFileSync(join(out, 'site.js'), read('website/site.js'));
cpSync(join(here, 'img'), join(out, 'img'), { recursive: true });
for (const f of ['lexend-latin-wght.woff2', 'inter-latin-wght.woff2', 'LICENSE-Lexend.txt', 'LICENSE-Inter.txt']) cpSync(join(root, 'public', 'fonts', f), join(out, 'fonts', f));
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/mac.html', '/linux.html', '/datenschutz.html', '/impressum.html'].map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`✓ dist-site/ (${Object.keys(pages).length} Seiten)${STORE_URL ? '' : ' – Hinweis „Bald im Microsoft Store“'}`);
