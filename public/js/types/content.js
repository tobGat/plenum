// Darstellung: Titel, Info, Lückentext, Labor, Zusammenfassung, Quellen
import { html, raw, md, richLines, fmt } from '../core/dom.js';
import { ic } from '../core/icons.js';
import { chartBox, withChart, srcLine, colorOf, themeCols, gfxHtml, isPhoto, timerHtml, timerBar } from '../core/parts.js';
import { svgBar, svgLine } from '../charts.js';
import { CHART_COLORS } from '/shared/palette.js';
import { gapAlts, videoInfo, webInfo, fmtTime, cardIcon, cardColor, LAB_HEAD_MAX } from '/shared/types/content.js';
import { shuffled } from '/shared/types/common.js';
import { takeDrop } from '../core/drag.js';

// Titelbild-Motive (weiß auf der Farbfläche, in Akzentfarben beim Aufbau „zentriert“)
function heroArt(kind = 'chart') {
  const svg = (body) => raw(`<svg class="hero-art" viewBox="0 0 300 170" aria-hidden="true">${body}</svg>`);
  if (kind === 'none') return '';
  if (kind === 'bubbles') return svg('<path class="ha-p" style="--i:0" d="M30 14h132a18 18 0 0 1 18 18v42a18 18 0 0 1-18 18H86l-28 22 7-22H30a18 18 0 0 1-18-18V32a18 18 0 0 1 18-18z"/>'
    + [0, 1, 2].map((k) => `<circle class="ha-p2" style="--i:${k + 1}" cx="${62 + k * 32}" cy="53" r="9"/>`).join('')
    + '<path class="ha-p2" style="--i:4" d="M132 70h138a18 18 0 0 1 18 18v42a18 18 0 0 1-18 18h-20l8 20-30-20h-96a18 18 0 0 1-18-18V88a18 18 0 0 1 18-18z"/>'
    + [[150, 30], [180, 50], [210, 38]].map(([x, h], k) => `<rect class="ha-ac" style="--i:${k + 5}" x="${x}" y="${134 - h}" width="22" height="${h}" rx="5"/>`).join(''));
  if (kind === 'shapes') return svg('<circle class="ha-s1" style="--i:0" cx="78" cy="78" r="58"/><rect class="ha-s2" style="--i:1" x="146" y="22" width="92" height="92" rx="22" transform="rotate(12 192 68)"/><path class="ha-s3" style="--i:2" d="M196 160l46-80 46 80z"/><circle class="ha-s4" style="--i:3" cx="150" cy="138" r="18"/><circle class="ha-s4" style="--i:4" cx="40" cy="150" r="8"/>');
  if (kind === 'waves') return svg([[40, 'ha-w'], [80, 'ha-w2'], [120, 'ha-w3']].map(([y, c], k) => `<path class="${c}" style="--i:${k}" pathLength="1" d="M8 ${y} C58 ${y - 34} 98 ${y + 34} 150 ${y} S242 ${y - 34} 292 ${y}"/>`).join('') + '<circle class="ha-s4" style="--i:3" cx="232" cy="28" r="12"/>');
  if (kind === 'dots') {
    const on = new Set([3, 12, 13, 20, 21, 22, 29, 30, 31, 38]);
    let s = '';
    for (let r = 0; r < 5; r++) for (let q = 0; q < 9; q++) { const n = r * 9 + q; s += `<circle class="ha-g${on.has(n) ? ' on' : ''}" style="--i:${n}" cx="${22 + q * 32}" cy="${22 + r * 32}" r="${on.has(n) ? 10 : 7}"/>`; }
    return svg(s);
  }
  const v = [34, 50, 44, 66, 60, 86], X = (i) => 22 + i * 46, Y = (h) => 150 - h * 1.3;
  return svg(`${v.map((h, i) => `<rect class="ha-b${i === v.length - 1 ? ' hi' : ''}" style="--i:${i}" x="${X(i)}" y="${Y(h)}" width="30" height="${150 - Y(h)}" rx="6"/>`).join('')}<line class="ha-a" x1="10" x2="290" y1="150" y2="150"/><polyline class="ha-l" pathLength="1" points="${v.map((h, i) => `${X(i) + 15},${Y(h) - 16}`).join(' ')}"/>${v.map((h, i) => `<circle class="ha-d" style="--i:${i}" cx="${X(i) + 15}" cy="${Y(h) - 16}" r="5"/>`).join('')}`);
}
// Titel-Kopf: Aufbau (Farbfläche, geteilt, zentriert) mit Motiv oder Grafik
function heroHtml({ kicker, title: t, subtitle, art, layout, graphic, mediaUrl, join, small }) {
  const lay = layout === 'split' || layout === 'center' ? layout : 'card';
  const vis = graphic && graphic.src ? gfxHtml(graphic, mediaUrl) : heroArt(art);
  const visHtml = vis ? html`<div class="hero-vis${isPhoto(graphic) ? ' photo' : ''}">${vis}</div>` : '';
  return html`<div class="hero anim lay-${lay}${vis ? '' : ' no-vis'}${small ? ' small' : ''}"><div class="hero-txt">${kicker ? html`<div class="hero-k">${kicker}</div>` : ''}<h1>${t}</h1>${subtitle ? html`<p>${subtitle}</p>` : ''}${join || ''}</div>${small && lay === 'card' ? '' : visHtml}</div>`;
}
const findSec = (lesson, name) => lesson.sections.find((x) => x.name.toLowerCase() === String(name || '').toLowerCase());

export const title = {
  host(s, c) {
    const kicker = s.kicker || [c.lesson.subject, c.lesson.grade].filter(Boolean).join(' · ');
    const join = c.joinUrl ? html`<button class="joinpill" data-action="join">${ic('wifi')}Mitmachen: <b>${c.joinUrl}</b>${ic('qr')}</button>` : '';
    return html`${heroHtml({ kicker, title: s.title, subtitle: s.subtitle, art: s.art, layout: s.layout, graphic: s.graphic, mediaUrl: c.mediaUrl, join })}
      ${(s.topics || []).length ? html`<div class="tiles">${s.topics.map((t, i) => { const sec = findSec(c.lesson, t.section); const col = themeCols(colorOf(sec ? sec.color : c.sec.color), c.theme);
        return html`<button class="tile anim" style="--i:${i + 2};--tc:${col.c};--ts:${col.s}" data-action="t:goto" data-sec="${sec ? sec.id : ''}"><span class="tile-ic">${ic(sec ? sec.icon : 'star')}</span><span class="tile-b"><span class="tile-n">${String(i + 1).padStart(2, '0')}</span><span class="tile-t">${t.text}</span></span></button>`; })}</div>` : ''}`;
  },
  hostActions: { goto(el, c) { const sid = el.dataset.sec; const first = c.lesson.slides.find((x) => x.section === sid); if (first) c.goto(first.id); } },
  student(d, c) {
    return html`${heroHtml({ kicker: d.kicker, title: d.title, subtitle: d.subtitle, art: d.art, layout: d.layout, graphic: c && c.p ? c.p.graphic : null, small: true })}
      ${(d.topics || []).length ? html`<ol class="toclist">${d.topics.map((t, i) => html`<li class="anim" style="--i:${i + 1}"><span>${String(i + 1).padStart(2, '0')}</span>${t}</li>`)}</ol>` : ''}`;
  },
};

// Info-Karte: Symbol passend zum Inhalt (oder das gewählte); „1 · Titel“ behält die Nummer. Eigene Farbe als Akzent und zarter Hintergrund.
function infoCard(k, i, o) {
  const mm = k.title.match(/^(\d+)\s*·\s*(.+)$/), t = mm ? mm[2] : k.title, call = /^(Merke|Regel|Achtung|Wichtig|Tipp|Was heißt das)/i.test(t);
  const colName = cardColor(k, i, o.colors, o.section), col = colName ? themeCols(colorOf(colName), o.theme) : null;
  const badge = mm && !k.icon ? html`<span class="inum">${mm[1]}</span>` : html`<span class="inum ico${call ? '' : ' soft'}">${ic(cardIcon({ ...k, title: t }))}</span>`;
  return html`<div class="card info anim${call ? ' callout' : ''}${col ? ' tinted' : ''}" style="--i:${i}${col ? `;--c:${col.c};--c-d:${col.d};--c-s:${col.s};--c-l:${col.l}` : ''}"><div class="ihead">${badge}<h3>${t}</h3></div>${richLines(k.text)}</div>`;
}
// c: Kontext am Beamer (c.sec.color, c.theme) oder am Schülergerät (c.p.section.color, c.p.theme)
const infoBody = (s, c) => { const o = { colors: !!s.colors, section: (c.sec && c.sec.color) || (c.p && c.p.section && c.p.section.color) || 'indigo', theme: c.theme || (c.p && c.p.theme) || 'standard' };
  return withChart(s.chart, c.key, html`<div class="grid${s.chart ? ' one' : ''}">${(s.cards || []).map((k, i) => infoCard(k, i, o))}</div>`, s.source); };
export const info = { host: (s, c) => infoBody(s, c), student: (d, c) => infoBody(d, c) };

// Video: am Beamer zuerst nur ein Startbild – erst der Klick lädt das Video (bei YouTube also erst dann eine Verbindung dorthin).
// Die Geräte der Klasse zeigen nur die Beobachtungsaufträge.
const videoSide = (s, i0 = 1) => html`${s.intro ? html`<div class="card vintro anim" style="--i:${i0}">${richLines(s.intro)}</div>` : ''}
  ${(s.tasks || []).length ? html`<div class="card vtasks anim" style="--i:${i0 + 1}"><div class="vt-h">${ic('eye')}Achte beim Video auf</div><ol>${s.tasks.map((t) => html`<li>${md(t)}</li>`)}</ol></div>` : ''}
  ${s.discussion ? html`<div class="hint anim" style="--i:${i0 + 2}">${ic('chat')}<span>${md(s.discussion)}</span></div>` : ''}`;
// Fernsteuerung des Videos (Fernbedienung am Smartphone): Datei-Videos direkt, YouTube über die Nachrichten des eingebetteten Players –
// ohne ein Skript von YouTube zu laden. Zustand (Zeit, läuft/pausiert, Ton) meldet der Player selbst.
const YT = 'https://www.youtube-nocookie.com';
const yt = { t: 0, state: -1, muted: false, ok: false };
let ytWatch = null;
const ytSend = (f, o) => { try { f.contentWindow.postMessage(JSON.stringify({ ...o, id: 1, channel: 'widget' }), YT); } catch { /* Rahmen ist schon weg */ } };
if (typeof window !== 'undefined') window.addEventListener('message', (e) => {
  if (e.origin !== YT || typeof e.data !== 'string') return;
  const f = document.querySelector('iframe.vframe');
  if (!f || e.source !== f.contentWindow) return;
  let d; try { d = JSON.parse(e.data); } catch { return; }
  const i = d && d.info; let ch = !yt.ok; yt.ok = true;
  if (i && typeof i === 'object') {
    if (typeof i.currentTime === 'number') yt.t = i.currentTime;
    if (typeof i.playerState === 'number' && i.playerState !== yt.state) { yt.state = i.playerState; ch = true; }
    if (typeof i.muted === 'boolean' && i.muted !== yt.muted) { yt.muted = i.muted; ch = true; }
  }
  if (ch && ytWatch) ytWatch();
});
// nach dem Zeichnen: beim Player anmelden bzw. auf Ereignisse des Videos hören; onChange meldet Änderungen weiter
export function videoAttach(root, onChange) {
  ytWatch = onChange;
  const f = root.querySelector('iframe.vframe');
  if (f && !f.dataset.rc) {
    f.dataset.rc = '1'; Object.assign(yt, { t: 0, state: -1, muted: false, ok: false });
    let n = 0; const hello = () => { if (!f.isConnected || yt.ok || n++ > 20) return; ytSend(f, { event: 'listening' }); setTimeout(hello, 500); };
    f.addEventListener('load', hello);
  }
  const v = root.querySelector('video.vframe');
  if (v && !v.dataset.rc) { v.dataset.rc = '1'; ['play', 'pause', 'volumechange', 'ended'].forEach((ev) => v.addEventListener(ev, () => onChange())); }
}
export function videoState(root) {
  const v = root.querySelector('video.vframe');
  if (v) return { paused: v.paused, muted: v.muted };
  if (root.querySelector('iframe.vframe')) return { paused: yt.ok && ![1, 3].includes(yt.state), muted: yt.muted };
  return {};
}
// cmd: videoPause (Pause/weiter), videoSeek (Sekunden vor oder zurück), videoMute (Ton aus/ein)
export function videoCtl(root, cmd, arg) {
  const v = root.querySelector('video.vframe'), f = root.querySelector('iframe.vframe'), sec = Math.max(-600, Math.min(600, Number(arg) || 0));
  if (v) {
    if (cmd === 'videoPause') { if (v.paused) v.play().catch(() => {}); else v.pause(); }
    else if (cmd === 'videoSeek') v.currentTime = Math.max(0, v.currentTime + sec);
    else if (cmd === 'videoMute') v.muted = !v.muted;
  } else if (f) {
    const run = (func, args = []) => ytSend(f, { event: 'command', func, args });
    if (cmd === 'videoPause') { const p = yt.ok && ![1, 3].includes(yt.state); run(p ? 'playVideo' : 'pauseVideo'); yt.state = p ? 1 : 2; }
    else if (cmd === 'videoSeek') { yt.t = Math.max(0, yt.t + sec); run('seekTo', [yt.t, true]); }
    else if (cmd === 'videoMute') { run(yt.muted ? 'unMute' : 'mute'); yt.muted = !yt.muted; }
    if (ytWatch) ytWatch();
  }
}
export const video = {
  host(s, c) {
    const v = videoInfo(s.url, s.start, s.end), playing = !!c.local.play && !c.print && (v.kind === 'youtube' || v.kind === 'file');
    const span = v.from || v.to > v.from ? ` · ${v.from ? `ab ${fmtTime(v.from)}` : ''}${v.to > v.from ? `${v.from ? ' ' : ''}bis ${fmtTime(v.to)}` : ''}` : '';
    const open = v.watch ? html`<a class="vopen" href="${v.watch}" target="_blank" rel="noopener">${ic('link')}Im Browser öffnen</a>` : '';
    let stage;
    const what = s.search || s.title;
    // Platzhalter (noch keine Adresse): zeigt, was zu hören oder zu sehen sein soll, und sucht auf Wunsch danach
    if (!s.url) stage = html`<div class="vposter hold"><div class="vp-ic">${ic('play')}</div><div class="vp-k">Hör- oder Videobeispiel</div><div class="vp-t">${what}</div><div class="vp-s">Noch keine Adresse eingetragen${c.print ? '' : ' – im Editor bei dieser Folie einfügen'}.</div>${c.print ? '' : html`<a class="btn primary big" href="https://www.youtube.com/results?search_query=${encodeURIComponent(what)}" target="_blank" rel="noopener">${ic('search')}Auf YouTube suchen</a>`}</div>`;
    else if (v.kind === 'none') stage = html`<div class="vposter off"><div class="vp-ic">${ic('alert')}</div><div class="vp-t">Keine gültige Video-Adresse</div><div class="vp-s">Bitte im Editor einen Link eintragen, z. B. von YouTube.</div></div>`;
    else if (playing) stage = v.kind === 'youtube'
      ? html`<iframe class="vframe" src="${v.embed}&autoplay=1&enablejsapi=1" title="${s.title}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture"></iframe>`
      : html`<video class="vframe" src="${v.src}" controls autoplay playsinline></video>`;
    else if (c.print) stage = html`<div class="vposter"><div class="vp-ic">${ic('play')}</div><div class="vp-t">${v.host}${span}</div><div class="vp-s vurl">${v.watch}</div></div>`;
    else if (v.kind === 'link') stage = html`<div class="vposter"><div class="vp-ic">${ic('link')}</div><div class="vp-t">Video auf ${v.host}</div><div class="vp-s">Dieses Video lässt sich nicht einbetten.</div><a class="btn primary big" href="${v.watch}" target="_blank" rel="noopener">${ic('play')}Im Browser öffnen</a></div>`;
    else stage = html`<button class="vposter" data-action="t:play" aria-label="Video abspielen"><span class="vp-ic play">${ic('play')}</span><span class="vp-t">Video abspielen</span><span class="vp-s">${v.host}${span}${v.kind === 'youtube' ? ' · der Klick lädt das Video von YouTube' : ''}</span></button>`;
    const bar = c.print || v.kind === 'none' ? '' : html`<div class="vbar">${playing ? html`<button class="btn" data-action="t:stop">${ic('stop')}Video schließen</button>` : ''}${v.kind === 'link' ? '' : open}</div>`;
    const side = videoSide(s);
    const has = !!(s.intro || (s.tasks || []).length || s.discussion);
    return html`<div class="${has ? 'grid2 vgrid' : 'vsolo'}"><div class="vstage anim">${stage}${bar}</div>${has ? html`<div>${side}</div>` : ''}</div>${srcLine(s.source)}`;
  },
  hostActions: { play(el, c) { c.local.play = true; c.render(); }, stop(el, c) { c.local.play = false; c.render(); } },
  // Das laufende Video bleibt stehen – ein neues Zeichnen würde es von vorne beginnen lassen
  keepHost(el, s, local) { return !!(local && local.play) && !!el.querySelector('.vframe'); },
  student: (d) => html`<div class="card anim lookfront">${ic('monitor')}<div><h3>Das Video läuft vorne</h3><p>Schau zum Beamer${(d.tasks || []).length ? ' und achte auf die Fragen unten' : ''}.</p></div></div>${videoSide(d, 1)}`,
};

// Website: Die Klasse arbeitet auf einer Seite im Internet. Die Geräte zeigen Auftrag und Knopf (neuer Tab); mit „embed“ zusätzlich
// die Seite selbst – über die Rahmen-Seite /web/<Folie>, damit die Seiten von Plenum weiterhin nichts von außen einbetten dürfen.
const webSide = (s, i0 = 1) => html`${s.intro ? html`<div class="card vintro anim" style="--i:${i0}">${richLines(s.intro)}</div>` : ''}
  ${(s.tasks || []).length ? html`<div class="card vtasks anim" style="--i:${i0 + 1}"><div class="vt-h">${ic('list')}So gehst du vor</div><ol>${s.tasks.map((t) => html`<li>${md(t)}</li>`)}</ol></div>` : ''}
  ${s.discussion ? html`<div class="hint anim" style="--i:${i0 + 2}">${ic('chat')}<span>${md(s.discussion)}</span></div>` : ''}`;
const webFrame = (id, url, title) => html`<iframe class="wframe" data-u="${url}" src="/web/${id}?u=${encodeURIComponent(url)}" title="${title}" allow="fullscreen"></iframe>`;
export const web = {
  host(s, c) {
    const w = webInfo(s.url), showing = !!w && !!s.embed && !!c.local.show && !c.print;
    const open = w ? html`<a class="vopen" href="${w.url}" target="_blank" rel="noopener">${ic('link')}Im Browser öffnen</a>` : '';
    let stage;
    if (!w) stage = html`<div class="vposter hold"><div class="vp-ic">${ic('globe')}</div><div class="vp-k">Website</div><div class="vp-t">${s.title}</div><div class="vp-s">${s.url ? 'Die Adresse ist ungültig' : 'Noch keine Adresse eingetragen'}${c.print ? '' : ' – im Editor bei dieser Folie einfügen'}.</div></div>`;
    else if (showing) stage = webFrame(s.id, w.url, s.title);
    else stage = html`<div class="vposter wposter"><img class="wqr" src="/api/host/qr/web?u=${encodeURIComponent(w.url)}" alt="QR-Code zur Website"><div class="vp-t">${s.label || w.host}</div><div class="vp-s vurl">${w.show}</div>
      ${c.print ? '' : html`<div class="vp-s">Auf den Geräten der Klasse öffnet ein Knopf die Seite${s.embed ? ' – oder sie erscheint direkt in der Folie' : ' in einem neuen Tab'}.</div>${s.embed ? html`<button class="btn primary big" data-action="t:show">${ic('monitor')}Hier anzeigen</button>` : html`<a class="btn primary big" href="${w.url}" target="_blank" rel="noopener">${ic('link')}Im Browser öffnen</a>`}`}</div>`;
    const bar = c.print || !w ? '' : html`<div class="vbar">${showing ? html`<button class="btn" data-action="t:hide">${ic('stop')}Website schließen</button>` : ''}${showing || s.embed ? open : ''}</div>`;
    const has = !showing && !!(s.intro || (s.tasks || []).length || s.discussion);
    return html`${timerBar(s, c)}<div class="${has ? 'grid2 vgrid' : `vsolo${showing ? ' wide' : ''}`}"><div class="vstage anim">${stage}${bar}</div>${has ? html`<div>${webSide(s)}</div>` : ''}</div>`;
  },
  hostActions: { show(el, c) { c.local.show = true; c.render(); }, hide(el, c) { c.local.show = false; c.render(); } },
  // Die eingebettete Seite bleibt stehen, solange sich nichts ändert – ein neues Zeichnen würde sie neu laden (und die Arbeit darin verwerfen)
  keepHost(el, s, local, c) { if (!(local && local.show) || !el.querySelector('iframe.wframe')) return false; const box = el.querySelector('.wtimer'); if (box && c) box.outerHTML = String(timerBar(s, c)); return true; },
  keep(el, d) { const f = el.querySelector('iframe.wframe'); if (!f || !d.embed || f.dataset.u !== d.url) return false; const box = el.querySelector('.wtimer'); if (box) box.innerHTML = String(timerHtml(d.timer)); return true; },
  student(d, c) {
    if (!d.url) return html`<div class="card anim lookfront">${ic('globe')}<div><h3>Die Website fehlt noch</h3><p>Deine Lehrkraft hat noch keine Adresse eingetragen.</p></div></div>${webSide(d, 1)}`;
    const text = d.label || `${d.host} öffnen`, top = html`<div class="wtimer">${timerHtml(d.timer)}</div>${webSide({ ...d, discussion: '' }, 0)}`, talk = d.discussion ? html`<div class="hint anim" style="--i:3">${ic('chat')}<span>${md(d.discussion)}</span></div>` : '';
    if (d.embed) return html`${top}<div class="wembed anim" style="--i:2">${webFrame(c.p.id, d.url, d.title)}<div class="vbar"><span class="muted">Wird die Seite nicht angezeigt?</span><a class="vopen" href="${d.url}" target="_blank" rel="noopener noreferrer">${ic('link')}In eigenem Tab öffnen</a></div></div>${talk}`;
    return html`${top}<div class="card anim wcard" style="--i:2">${ic('globe')}<div><h3>${d.host}</h3><p>Die Seite öffnet sich in einem neuen Tab. Lass diesen Tab offen – hier geht es danach weiter.</p><a class="btn primary big wopen" href="${d.url}" target="_blank" rel="noopener noreferrer">${ic('link')}${text}</a></div></div>${talk}`;
  },
};

const GAP_RE = /(\[\[[^\]]+\]\])/g, isGap = (part) => /^\[\[[^\]]+\]\]$/.test(part);
// Beamer: Lücken bleiben verdeckt, die Lehrkraft deckt zum Besprechen auf; darunter der Fortschritt der Klasse
function gapHost(s, c) {
  const st = c.local.gap || (c.local.gap = {}), seen = c.local.seen || (c.local.seen = {}), alts = gapAlts(s.text);
  let i = -1;
  const parts = String(s.text || '').split(GAP_RE).map((part) => {
    if (!isGap(part)) return md(part);
    i++;
    if (!(st.all || st[i])) return c.print ? html`<span class="gap blank"></span>` : html`<button class="gap" data-action="t:reveal" data-i="${i}" aria-label="Lösung zeigen">?</button>`;
    const nw = !seen[i]; seen[i] = 1;
    return html`<span class="gap open${nw ? ' new' : ''}">${(alts[i] || []).join(' / ')}</span>`;
  });
  // Druck ohne Lösungen: Wortkasten wie auf den Geräten (Lösungswörter und zusätzliche Wörter, gemischt)
  const bank = c.print && !st.all ? html`<div class="wordbank static anim">${shuffled([...alts.map((a) => a[0]), ...(s.extra || [])], `druck${s.id}`).map((w) => html`<span class="wchip">${w}</span>`)}</div>` : '';
  return withChart(s.chart, c.key, html`${s.tip ? html`<div class="tip anim">${ic('bulb')}<span>${md(s.tip)}</span></div>` : ''}<div class="filltext anim" style="--i:1">${parts}</div>${bank}
    <div class="bar"><button class="btn" data-action="t:revealAll">${ic('eye')}Alle Lösungen zeigen</button><span class="gapprog muted">Die Klasse zieht die Wörter aus dem Wortkasten in die Lücken.</span></div>`, s.source);
}
const gapHostActions = { reveal(el, c) { (c.local.gap || (c.local.gap = {}))[el.dataset.i] = true; c.render(); }, revealAll(el, c) { (c.local.gap || (c.local.gap = {})).all = true; c.render(); } };

// Schülergerät: Wörter aus dem Wortkasten in die Lücken ziehen (oder Wort antippen, dann Lücke), danach prüfen.
// Zustand: place = Lücke → Wort-ID, ok = geprüft und richtig (fest), pick = angetipptes Wort, bad = eben falsch (für die Animation)
function gapState(d, local) {
  if (local.g) return local.g;
  const alts = gapAlts(d.text), g = local.g = { place: {}, ok: {}, pick: null, tries: 0, bad: {} };
  (d.mine || []).forEach((txt, i) => { // schon abgegebene richtige Wörter wiederherstellen
    if (txt == null || !alts[i] || !alts[i].includes(txt)) return;
    const used = new Set(Object.values(g.place)), chip = d.bank.find((x) => x.text === txt && !used.has(x.id));
    if (chip) { g.place[i] = chip.id; g.ok[i] = true; }
  });
  if (d.mine) g.tries = 1;
  return g;
}
function gapStudent(d, c) {
  const g = gapState(d, c.local), n = gapAlts(d.text).length, byId = new Map(d.bank.map((x) => [x.id, x]));
  const used = new Set(Object.values(g.place)), bad = g.bad, picking = g.pick !== null;
  g.bad = {};
  let i = -1, open = 0;
  const parts = String(d.text || '').split(GAP_RE).map((part) => {
    if (!isGap(part)) return md(part);
    i++;
    const chip = byId.get(g.place[i]);
    if (g.ok[i] && chip) return html`<span class="gap open">${chip.text}</span>`;
    if (chip) { open++; return html`<button class="gap filled" data-action="t:place" data-drop="1" data-drag="${chip.id}" data-i="${i}" title="Antippen legt das Wort zurück">${chip.text}</button>`; }
    return html`<button class="gap blank${bad[i] ? ' bad' : ''}${picking ? ' target' : ''}" data-action="t:place" data-drop="1" data-i="${i}" aria-label="Lücke ${i + 1}"></button>`;
  });
  const okN = Object.keys(g.ok).length, all = n > 0 && okN === n, rest = d.bank.filter((x) => !used.has(x.id));
  const bank = all ? '' : html`<div class="wordbank anim" data-drop="1" data-action="t:unplace" aria-label="Wortkasten">${rest.length
    ? rest.map((x) => html`<button class="wchip${g.pick === x.id ? ' on' : ''}" data-action="t:pick" data-drag="${x.id}" data-id="${x.id}">${x.text}</button>`)
    : html`<span class="muted">Alle Wörter sind eingesetzt – jetzt prüfen.</span>`}</div>`;
  const foot = all
    ? html`<div class="fb ok anim">${ic('check')}<span><b>Alles richtig!</b> ${g.tries > 1 ? `Geschafft in ${g.tries} Versuchen.` : 'Gleich beim ersten Versuch.'}</span></div>`
    : html`<div class="bar"><button class="btn primary" data-action="t:check" ${open ? '' : 'disabled'}>${ic('check')}Prüfen</button><span class="muted">${g.tries && Object.keys(bad).length ? 'Falsche Wörter sind zurück im Wortkasten – versuch es noch einmal.' : okN ? `${okN} von ${n} richtig` : open ? 'Fertig eingesetzt? Dann prüfen.' : 'Ziehe die Wörter in die Lücken.'}</span></div>`;
  return withChart(d.chart, c.key, html`${d.tip ? html`<div class="tip anim">${ic('bulb')}<span>${md(d.tip)}</span></div>` : ''}${bank}<div class="filltext anim" style="--i:1">${parts}</div>${foot}`, d.source);
}
const gapFree = (g, id) => { for (const k of Object.keys(g.place)) if (String(g.place[k]) === String(id) && !g.ok[k]) delete g.place[k]; };
const gapStudentActions = {
  pick(el, c) { const g = c.local.g, id = +el.dataset.id; g.pick = g.pick === id ? null : id; c.render(); },
  place(el, c) {
    const g = c.local.g, i = +el.dataset.i, dv = takeDrop();
    if (g.ok[i]) return;
    const val = dv !== null ? +dv : g.pick;
    if (val === null || val === undefined) { if (g.place[i] !== undefined) { delete g.place[i]; c.render(); } return; } // antippen: Wort zurücklegen
    if (Object.keys(g.ok).some((k) => g.place[k] === val)) return; // dieses Wort sitzt schon fest
    gapFree(g, val);
    g.place[i] = val; g.pick = null; c.render();
  },
  unplace(el, c) { const dv = takeDrop(); if (dv === null) return; gapFree(c.local.g, dv); c.render(); },
  check(el, c) {
    const g = c.local.g, d = c.p.data, alts = gapAlts(d.text), byId = new Map(d.bank.map((x) => [x.id, x]));
    g.tries++; g.bad = {}; g.pick = null;
    for (const k of Object.keys(g.place)) {
      if (g.ok[k]) continue;
      const chip = byId.get(g.place[k]);
      if (chip && alts[k] && alts[k].includes(chip.text)) g.ok[k] = true; else { delete g.place[k]; g.bad[k] = 1; }
    }
    c.render();
    c.submit({ answers: alts.map((_, k) => (g.ok[k] ? byId.get(g.place[k]).text : null)) });
  },
};
export const gap = { host: gapHost, student: gapStudent, hostActions: gapHostActions, studentActions: gapStudentActions };

// Diagramm-Labor: dieselben Daten, aber Achse, Zeitraum, Auswahl, Form und Farbe lassen sich verstellen – so wird sichtbar, wie Darstellungen wirken.
// Einstellung (am Beamer und je Gerät): ymin, ymax (0 = automatisch), from/to (gezeigter Bereich), off (einzeln weggelassene Werte), kind, color, shape
// Die Klasse stellt am eigenen Gerät ein und gibt ab; vorne erscheinen die Abgaben anonym als Galerie.
const LAB_COLORS = { std: CHART_COLORS[0], red: '#dc2626', green: '#16a34a' };
const LAB_SHAPES = { flat: { w: 640, h: 262 }, normal: { w: 640, h: 372 }, tall: { w: 452, h: 372 } };
function labView(ch, state) {
  const all = ch.series[0].values, n = ch.labels.length;
  const L = Object.assign({ ymin: 0, ymax: 0, from: 0, to: n - 1, off: {}, kind: 'bar', color: 'std', shape: 'normal' }, state || {});
  L.to = Math.max(1, Math.min(n - 1, L.to < 0 ? n - 1 : Math.round(L.to))); L.from = Math.max(0, Math.min(L.to - 1, Math.round(L.from)));
  let idx = []; for (let i = L.from; i <= L.to; i++) if (!L.off[i]) idx.push(i);
  if (idx.length < 2) { idx = []; for (let i = L.from; i <= L.to; i++) idx.push(i); } // mindestens zwei Werte bleiben
  const vals = idx.map((i) => all[i]), lo = Math.min(...vals), hi = Math.max(...vals);
  const yminMax = Math.max(0, Math.floor(lo * 0.98)), ymin = Math.max(0, Math.min(L.ymin || 0, yminMax)), ymax = L.ymax > hi ? L.ymax : 0;
  const labels = idx.map((i) => ch.labels[i]);
  const a = vals[vals.length - 2], b = vals[vals.length - 1], real = a ? Math.round((b / a - 1) * 1000) / 10 : 0;
  // Wie wirkt es? Verhältnis der letzten beiden Werte im Bild – oder wie wenig Höhe die Werte nutzen
  const vis = a - ymin > 0 ? Math.round(((b - ymin) / (a - ymin)) * 10) / 10 : null, fill = ymax ? Math.round(((hi - ymin) / (ymax - ymin)) * 100) : 100;
  const looks = ymin > 0 && vis ? `${fmt(vis)}-mal so hoch` : fill < 60 ? `flach: nur ${fill} % der Höhe` : 'echtes Verhältnis';
  const skipped = L.to - L.from + 1 - idx.length;
  const tricks = [ymin > 0 ? `y-Achse beginnt bei ${fmt(ymin)}` : '', fill < 60 ? `y-Achse reicht bis ${fmt(ymax)}` : '',
    L.from > 0 ? `${L.from} ${L.from === 1 ? 'älterer Wert fehlt' : 'ältere Werte fehlen'}` : '', L.to < n - 1 ? `${n - 1 - L.to} ${n - 1 - L.to === 1 ? 'neuerer Wert fehlt' : 'neuere Werte fehlen'}` : '',
    skipped ? `${skipped} ${skipped === 1 ? 'Wert' : 'Werte'} dazwischen weggelassen` : '', L.color === 'red' ? 'Alarmfarbe' : L.color === 'green' ? 'Beruhigungsfarbe' : '',
    L.shape === 'tall' ? 'gestreckt' : L.shape === 'flat' ? 'gestaucht' : ''].filter(Boolean);
  return { L, n, all, idx, vals, labels, lo, hi, ymin, ymax, yminMax, skipped, real, looks, tricks };
}
// Das eingestellte Diagramm (key: Animationsgedächtnis je Diagramm)
function labChart(ch, V, key) {
  const { L, labels, vals, ymin, ymax } = V, color = LAB_COLORS[L.color] || LAB_COLORS.std, dims = LAB_SHAPES[L.shape] || LAB_SHAPES.normal;
  const top = ymax || (ymin > 0 ? Math.ceil(V.hi * 1.04) : 0);
  return L.kind === 'line'
    ? svgLine({ key: `${key}l`, labels, values: vals, color, ymin, ymax: top || undefined, ...dims })
    : svgBar({ key, labels, series: [{ name: ch.series[0].name, values: vals, color }], unit: ch.unit ? ' ' + ch.unit : '', ymin, ymax: top || undefined, ...dims });
}
const labTricks = (V, i = 1) => html`<div class="labtricks anim" style="--i:${i}">${V.tricks.length ? html`<b>${ic('alert')}Tricks in diesem Diagramm:</b>${V.tricks.map((t) => html`<span>${t}</span>`)}` : html`<b class="fair">${ic('check')}Ehrliche Darstellung: Achse ab 0, alle Werte.</b>`}</div>`;
const labKpis = (V, i = 2) => (V.vals.length >= 2 ? html`<div class="duo anim" style="--i:${i}"><div class="kpi"><small>Tatsächliche Veränderung ${V.labels[V.labels.length - 2]} → ${V.labels[V.labels.length - 1]}</small><b>${V.real > 0 ? '+' : ''}${fmt(V.real)} %</b></div><div class="kpi${V.looks === 'echtes Verhältnis' ? '' : ' alarm'}"><small>So wirkt es im Diagramm</small><b>${V.looks}</b></div></div>` : '');
// Die Regler – am Beamer mit fertigen Einstellungen, am Gerät ohne (das wäre schon die Lösung)
function labControls(ch, V, { presets, title }) {
  const { L, n, idx, ymin, ymax } = V, minAll = Math.min(...V.all), maxAll = Math.max(...V.all);
  const seg = (k, opts) => html`<span class="labseg" role="group">${opts.map(([v, t]) => html`<button type="button" class="${L[k] === v ? 'on' : ''}" data-action="t:labOpt" data-k="${k}" data-v="${v}">${t}</button>`)}</span>`;
  return html`<div class="card ctl lab anim" style="--i:1"><h3>${ic('eye')}${title}</h3>
        <div class="labpre">${presets ? html`<button type="button" class="btn" data-action="t:labPreset" data-p="alarm" data-lo="${minAll}" data-hi="${maxAll}">${ic('alert')}Dramatisch</button><button type="button" class="btn" data-action="t:labPreset" data-p="calm" data-lo="${minAll}" data-hi="${maxAll}">${ic('heart')}Beruhigend</button>` : ''}<button type="button" class="btn" data-action="t:labReset">${ic('refresh')}${presets ? 'Ehrlich' : 'Zurücksetzen'}</button></div>
        <div class="lab2"><div><label for="lab_yminN">y-Achse beginnt bei</label><input class="field num" id="lab_yminN" type="number" inputmode="decimal" min="0" max="${V.yminMax}" step="any" value="${ymin}" data-change="t:labSet" data-k="ymin" aria-label="y-Achse beginnt bei (Zahl)"></div>
          <div><label for="lab_ymax">y-Achse endet bei</label><input class="field num" id="lab_ymax" type="number" inputmode="decimal" min="0" step="any" value="${ymax || ''}" placeholder="automatisch" data-change="t:labSet" data-k="ymax"></div></div>
        <input id="lab_ymin" type="range" min="0" max="${V.yminMax}" step="${Math.max(1, Math.round(V.yminMax / 100))}" value="${ymin}" data-change="t:labSet" data-k="ymin" aria-label="y-Achse beginnt bei (Regler)">
        <div class="lab2"><div><label for="lab_from">Erster Wert <b>${ch.labels[L.from]}</b></label><input id="lab_from" type="range" min="0" max="${Math.max(0, n - 2)}" step="1" value="${L.from}" data-change="t:labSet" data-k="from"></div>
          <div><label for="lab_to">Letzter Wert <b>${ch.labels[L.to]}</b></label><input id="lab_to" type="range" min="1" max="${n - 1}" step="1" value="${L.to}" data-change="t:labSet" data-k="to"></div></div>
        <div class="labchips"><span>Einzelne Werte weglassen:</span>${ch.labels.map((l, i) => (i < L.from || i > L.to ? '' : html`<button type="button" class="labchip${idx.includes(i) ? '' : ' off'}" data-action="t:labOff" data-i="${i}" aria-pressed="${String(!idx.includes(i))}" title="${idx.includes(i) ? 'Antippen: weglassen' : 'Antippen: wieder zeigen'}">${l}</button>`))}</div>
        <div class="labopts">${seg('kind', [['bar', 'Säulen'], ['line', 'Linie']])}${seg('color', [['std', 'Neutral'], ['red', 'Rot'], ['green', 'Grün']])}${seg('shape', [['flat', 'Gestaucht'], ['normal', 'Normal'], ['tall', 'Gestreckt']])}</div></div>`;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
// Aktuelle Einstellung zum Verändern: am Beamer eine, am Gerät je Platz (Diagramm 1, 2 …) – dort geht sie von der eigenen Abgabe aus
const labKey = (c) => (c.p ? `lab${c.local.labSlot || 0}` : 'lab');
const labMine = (c) => (c.p && c.p.data && c.p.data.mine && c.p.data.mine[c.local.labSlot || 0]) || null;
const labCur = (c) => { const k = labKey(c), m = labMine(c); return c.local[k] || (c.local[k] = m ? clone(m.L) : {}); };
const labActions = {
  labSet(el, c) {
    const L = labCur(c), k = el.dataset.k;
    let v = el.value === '' ? 0 : +String(el.value).replace(',', '.');
    if (!Number.isFinite(v) || v < 0) v = 0;
    L[k] = v;
    if (k === 'from' && L.to !== undefined && v >= L.to) L.to = v + 1; // die Regler schieben einander – es bleiben mindestens zwei Werte
    if (k === 'to' && (L.from || 0) >= v) L.from = Math.max(0, v - 1);
    c.render(); const f = document.getElementById(el.id); if (f) f.focus();
  },
  labOpt(el, c) { labCur(c)[el.dataset.k] = el.dataset.v; c.render(); },
  labOff(el, c) { const L = labCur(c), off = L.off = { ...(L.off || {}) }, i = +el.dataset.i; if (off[i]) delete off[i]; else off[i] = true; c.render(); },
  labReset(el, c) { c.local[labKey(c)] = {}; c.render(); },
};
// Was das Gerät abgibt: die vollständige, begrenzte Einstellung
const labSend = (V) => ({ ymin: V.ymin, ymax: V.ymax, from: V.L.from, to: V.L.to, off: Object.fromEntries(V.idx.length === V.L.to - V.L.from + 1 ? [] : Object.keys(V.L.off).filter((i) => V.L.off[i] && +i >= V.L.from && +i <= V.L.to).map((i) => [i, true])), kind: V.L.kind, color: V.L.color, shape: V.L.shape });
const labHead = (x) => (x.head ? html`<b class="labhead">„${x.head}“</b>` : html`<b class="labhead none">ohne Schlagzeile</b>`);
// Was die Abgaben-Ansicht am Beamer gerade zeigt – ändert sich daran nichts, wird bei einer neuen Abgabe nur der Zähler
// aktualisiert (keepHost): das Vorzeigen im Labor und die Galerie bleiben ruhig, auch wenn eine ganze Klasse gleichzeitig abgibt.
const LAB_PAGE = 10; // höchstens 10 Kacheln (5 × 2) bleiben am Beamer lesbar – mehr Abgaben blättern in Seiten
function labSig(s, c) {
  const all = (c.agg || {}).items || [], items = all.filter((x) => x.visible), lo = c.local, size = `${innerWidth}x${innerHeight}`;
  const tab = s.devices !== false && !c.print ? lo.labTab || (items.length ? 'subs' : 'lab') : 'lab';
  if (tab === 'lab') return JSON.stringify(['lab', size, all.length > 0]);
  const byId = (id) => items.find((x) => x.id === id), pages = Math.ceil(items.length / LAB_PAGE), pg = Math.max(0, Math.min(pages - 1, lo.labPage || 0));
  const cmp = lo.labCmp && lo.labCmp.map(byId).filter(Boolean), open = lo.labOpen && byId(lo.labOpen);
  return JSON.stringify(['subs', size, lo.labMod ? all : all.length > 0, items.length > 1, cmp && cmp.length === 2 ? cmp : open ? [open, items.length, items.indexOf(open)] : [pages, pg, items.slice(pg * LAB_PAGE, pg * LAB_PAGE + LAB_PAGE)]]);
}
export const lab = {
  host(s, c) {
    const ch = s.chart, a = c.agg || {}, all = a.items || [], items = all.filter((x) => x.visible);
    const dev = s.devices !== false && !c.print && !c.board, lo = c.local; // an der Tafel gibt es keine Abgaben
    if (dev && !lo.labTab) lo.labTab = items.length ? 'subs' : 'lab'; // bleibt, bis die Lehrkraft umschaltet – neue Abgaben reißen nicht aus dem Vorzeigen
    lo.labSig = labSig(s, c); delete lo.labDirty;
    // PDF „mit Ergebnissen“: alle sichtbaren Abgaben als Galerie, ohne Umschalter und Seiten
    const gallery = !!c.print && s.devices !== false && !c.board && items.length > 0;
    const tab = dev ? lo.labTab : gallery ? 'subs' : 'lab', held = all.length - items.length;
    const PAGE = gallery ? items.length : LAB_PAGE, pages = Math.ceil(items.length / PAGE), pg = Math.max(0, Math.min(pages - 1, lo.labPage || 0));
    lo.labPage = pg; // gemerkte Seite an die tatsächliche Seitenzahl anpassen (z. B. nach dem Ausblenden von Abgaben)
    const pager = pages > 1 && !lo.labOpen && !lo.labCmp ? html`<span class="labpager"><button type="button" class="btn" data-action="t:labPage" data-d="-1" aria-label="Vorige Seite" ${pg ? '' : 'disabled'}>${ic('arrowl')}</button><span>Seite ${pg + 1} von ${pages}</span><button type="button" class="btn" data-action="t:labPage" data-d="1" aria-label="Nächste Seite" ${pg < pages - 1 ? '' : 'disabled'}>${ic('arrow')}</button></span>` : '';
    const tabs = dev ? html`<div class="labtabs anim"><span class="labseg" role="group"><button type="button" class="${tab === 'subs' ? 'on' : ''}" data-action="t:labTab" data-v="subs">${ic('users')}<span>Abgaben (<span class="labn">${items.length}</span>)</span></button><button type="button" class="${tab === 'lab' ? 'on' : ''}" data-action="t:labTab" data-v="lab">${ic('eye')}Labor</button></span>
      ${tab === 'subs' && items.length ? html`<span class="labtools">${items.length > 1 && !lo.labCmp ? html`<button type="button" class="btn${lo.labPick ? ' primary' : ''}" data-action="t:labPick">${ic('bars')}${lo.labPick ? 'Wähle zwei Diagramme …' : 'Zwei vergleichen'}</button>` : ''}${lo.labOpen || lo.labCmp ? html`<button type="button" class="btn" data-action="t:labBack">${ic('arrowl')}Alle Abgaben</button>` : ''}</span>` : ''}
      ${tab === 'subs' ? pager : ''}${all.length ? html`<button type="button" class="btn labmodbtn" data-action="t:labMod">${ic('settings')}Moderation<span class="labheld">${held ? ` (${held})` : ''}</span></button>` : ''}</div>` : '';
    if (tab === 'lab') {
      const V = labView(ch, lo.lab);
      // der Umschalter steht in der rechten Spalte – die linke (Diagramm, Tricks, Auftrag) ist die hohe
      return html`<div class="grid2 labgrid"><div><div class="chartbox anim">${ch.title ? html`<h4>${ch.title}</h4>` : ''}<div class="labchart ${V.L.shape}">${raw(labChart(ch, V, 'lab'))}</div>${srcLine(ch.source || s.source)}</div>
        ${labTricks(V)}
        ${s.task ? html`<div class="hint anim" style="--i:3">${ic('users')}<span>${md(s.task)}</span></div>` : ''}</div><div>
      ${tabs}${lo.labMod ? html`<div class="modlist labmodlist anim">${all.map((x) => html`<button class="modchip${x.visible ? ' vis' : ''}${x.flagged ? ' flag' : ''}" data-action="moderate" data-mod="${x.visible ? 'hide' : 'show'}" data-key="${x.id}" title="${x.visible ? 'Ausblenden' : 'Anzeigen'}">${ic(x.flagged ? 'alert' : x.visible ? 'eye' : 'eyeoff')}Diagramm ${x.no}${x.head ? `: ${x.head}` : ''}</button>`)}</div>` : ''}${labControls(ch, V, { presets: true, title: 'Stellt das Diagramm ein' })}
      ${labKpis(V)}</div></div>`;
    }
    const mod = lo.labMod ? html`<div class="modlist labmodlist anim">${all.map((x) => html`<button class="modchip${x.visible ? ' vis' : ''}${x.flagged ? ' flag' : ''}" data-action="moderate" data-mod="${x.visible ? 'hide' : 'show'}" data-key="${x.id}" title="${x.visible ? 'Ausblenden' : 'Anzeigen'}">${ic(x.flagged ? 'alert' : x.visible ? 'eye' : 'eyeoff')}Diagramm ${x.no}${x.head ? `: ${x.head}` : ''}</button>`)}</div>` : '';
    const byId = (id) => items.find((x) => x.id === id);
    const big = (x, key) => { const V = labView(ch, x.L); return { V, box: html`<div class="chartbox labbig anim"><div class="labno">Diagramm ${x.no}</div>${labHead(x)}<div class="labchart ${V.L.shape}">${raw(labChart(ch, V, key))}</div>${srcLine(ch.source || s.source)}</div>` }; };
    // ausgeblendete Abgaben: gemerkte Großansicht und Vergleich verwerfen (sonst sprängen sie beim Wiedereinblenden zurück)
    if (lo.labOpen && !byId(lo.labOpen)) delete lo.labOpen;
    if (lo.labCmp && lo.labCmp.map(byId).filter(Boolean).length < 2) delete lo.labCmp;
    const cmp = lo.labCmp && lo.labCmp.map(byId);
    if (cmp) {
      return html`${tabs}<div class="labcmp">${cmp.map((x, j) => { const B = big(x, `labc${j}`); return html`<div>${B.box}${labTricks(B.V)}<div class="labwirkt anim${B.V.looks === 'echtes Verhältnis' ? '' : ' alarm'}">So wirkt es: <b>${B.V.looks}</b></div></div>`; })}</div>${mod}`;
    }
    const open = lo.labOpen && byId(lo.labOpen);
    if (open) {
      const B = big(open, 'labo'), i = items.indexOf(open);
      return html`${tabs}<div class="grid2 labgrid"><div>${B.box}</div><div>
        ${labTricks(B.V)}${labKpis(B.V)}
        <div class="labnav anim" style="--i:3"><button type="button" class="btn" data-action="t:labShow" data-id="${items[(i - 1 + items.length) % items.length].id}" ${items.length < 2 ? 'disabled' : ''}>${ic('arrowl')}Voriges</button><span>${i + 1} von ${items.length}</span><button type="button" class="btn" data-action="t:labShow" data-id="${items[(i + 1) % items.length].id}" ${items.length < 2 ? 'disabled' : ''}>Nächstes${ic('arrow')}</button></div>
        <div class="labnav anim" style="--i:4"><button type="button" class="btn" data-action="t:labAdopt" data-id="${open.id}">${ic('eye')}Im Labor öffnen</button><button type="button" class="btn" data-action="moderate" data-mod="hide" data-key="${open.id}">${ic('eyeoff')}Ausblenden</button></div></div></div>${mod}`;
    }
    const pick = lo.labPick || null, shown = items.slice(pg * PAGE, pg * PAGE + PAGE), n = shown.length;
    return html`${tabs}${n ? html`<div class="labwall ${n <= 3 ? 'w3' : n <= 8 ? 'w4' : 'w5'} anim">${shown.map((x, i) => { const V = labView(ch, x.L);
      return html`<button type="button" class="labtile${pick && pick.includes(x.id) ? ' on' : ''}" style="--i:${i % 12}" data-action="t:labShow" data-id="${x.id}" title="${pick ? 'Zum Vergleichen wählen' : 'Groß zeigen'}"><span class="labno">${x.no}</span><span class="labchart">${raw(labChart(ch, V, `labt${x.id}`))}</span>${labHead(x)}</button>`; })}</div>`
      : html`<div class="wall-empty labempty anim">${all.length ? 'Abgaben sind eingegangen – sie sind ausgeblendet oder warten auf die Freigabe.' : 'Noch keine Abgaben. Die Klasse stellt das Diagramm am eigenen Gerät ein.'}</div>`}
      ${s.task && n <= 8 ? html`<div class="hint anim" style="--i:3">${ic('users')}<span>${md(s.task)}</span></div>` : ''}${mod}`;
  },
  hostActions: {
    ...labActions,
    // Fertige Einstellungen als Ausgangspunkt für die Diskussion
    labPreset(el, c) {
      const lo = +el.dataset.lo, hi = +el.dataset.hi, keep = c.local.lab || {};
      c.local.lab = el.dataset.p === 'alarm'
        ? { from: keep.from || 0, to: keep.to, off: keep.off || {}, ymin: Math.max(0, Math.floor(lo - (hi - lo) * 0.25)), ymax: 0, kind: 'bar', color: 'red', shape: 'tall' }
        : { from: keep.from || 0, to: keep.to, off: keep.off || {}, ymin: 0, ymax: Math.ceil(hi * 2.5), kind: 'line', color: 'green', shape: 'flat' };
      if (c.local.lab.to === undefined) delete c.local.lab.to;
      c.render();
    },
    labTab(el, c) { c.local.labTab = el.dataset.v; c.render(); },
    labMod(el, c) { c.local.labMod = !c.local.labMod; c.render(); },
    labPage(el, c) { c.local.labPage = Math.max(0, (c.local.labPage || 0) + (+el.dataset.d || 0)); c.render(); },
    labBack(el, c) { delete c.local.labOpen; delete c.local.labCmp; delete c.local.labPick; c.render(); },
    labPick(el, c) { if (c.local.labPick) delete c.local.labPick; else { c.local.labPick = []; delete c.local.labOpen; } c.render(); },
    // Kachel antippen: groß zeigen – oder, beim Vergleichen, auswählen (zwei gewählte stehen nebeneinander)
    labShow(el, c) {
      const id = el.dataset.id, p = c.local.labPick;
      if (!p) c.local.labOpen = id;
      else { const i = p.indexOf(id); if (i >= 0) p.splice(i, 1); else p.push(id); if (p.length === 2) { c.local.labCmp = p; delete c.local.labPick; } }
      c.render();
    },
    labAdopt(el, c) { const x = ((c.agg || {}).items || []).find((y) => y.id === el.dataset.id); if (!x) return; c.local.lab = clone(x.L); c.local.labTab = 'lab'; c.render(); },
  },
  student(d, c) {
    if (!d.devices) return html`<div class="card anim lookfront">${ic('monitor')}<div><h3>Schaut nach vorne</h3>${d.task ? html`<p>${md(d.task)}</p>` : ''}</div></div>`;
    const ch = d.chart, n = d.count || 1, slot = Math.min(n - 1, c.local.labSlot || 0), all = d.mine || [], mine = all[slot] || null;
    const V = labView(ch, c.local[`lab${slot}`] || (mine && mine.L)), send = labSend(V);
    const same = !!mine && JSON.stringify(send) === JSON.stringify(labSend(labView(ch, mine.L))), given = all.filter(Boolean).length;
    const slots = n > 1 ? html`<div class="labslots anim"><span class="labseg" role="group">${Array.from({ length: n }, (_, i) => html`<button type="button" class="${i === slot ? 'on' : ''}" data-action="t:labSlot" data-i="${i}">${all[i] ? ic('check') : ''}Diagramm ${i + 1}</button>`)}</span><small class="muted">${given} von ${n} abgegeben</small></div>` : '';
    return html`${d.task ? html`<div class="hint labtask anim">${ic('target')}<span>${md(d.task)}</span></div>` : ''}${slots}
      <div class="grid2 labgrid labdev"><div><div class="chartbox anim">${ch.title ? html`<h4>${ch.title}</h4>` : ''}<div class="labchart ${V.L.shape}">${raw(labChart(ch, V, `lab${slot}`))}</div>${srcLine(ch.source || d.source)}</div>
        ${labTricks(V)}</div><div>
        ${labControls(ch, V, { presets: false, title: n > 1 ? `Stell Diagramm ${slot + 1} ein` : 'Stell das Diagramm ein' })}
        <form class="card labform anim" style="--i:2" data-action="t:labSubmit"><label for="lab_head">Schlagzeile zu ${n > 1 ? `Diagramm ${slot + 1}` : 'deinem Diagramm'}</label>
          <input class="field" id="lab_head" name="head${slot}" data-keepval maxlength="${LAB_HEAD_MAX}" required autocomplete="off" placeholder="z. B. Besucherzahlen explodieren!" value="${c.local[`head${slot}`] ?? (mine ? mine.head : '')}">
          <div class="formrow"><small class="muted" role="status">${mine ? (!c.canChange ? html`${ic('check')}Abgegeben – dieses Diagramm lässt sich nicht mehr ändern.` : same ? html`${ic('check')}Abgegeben – du kannst noch ändern und erneut abgeben.` : 'Geändert – noch nicht abgegeben.') : 'Dein Diagramm erscheint vorne ohne deinen Namen.'}</small>${c.canChange || !mine ? html`<button class="btn primary">${ic('send')}${mine ? 'Erneut abgeben' : n > 1 ? `Diagramm ${slot + 1} abgeben` : 'Abgeben'}</button>` : ''}</div></form></div></div>`;
  },
  studentActions: {
    ...labActions,
    labSlot(el, c) { const f = document.getElementById('lab_head'); if (f) c.local[`head${c.local.labSlot || 0}`] = f.value; /* getippte Schlagzeile des bisherigen Platzes merken */ c.local.labSlot = +el.dataset.i || 0; c.render(); },
    async labSubmit(el, c) {
      const d = c.p.data, slot = Math.min((d.count || 1) - 1, c.local.labSlot || 0), head = el.querySelector('#lab_head').value.replace(/\s+/g, ' ').trim();
      if (!head) return;
      const r = await c.submit({ slot, L: labSend(labView(d.chart, c.local[`lab${slot}`] || (d.mine && d.mine[slot] && d.mine[slot].L))), head });
      if (r && r.ok) {
        delete c.local[`head${slot}`];
        if (Array.isArray(r.mine)) d.mine = r.mine.map((x) => (x ? { L: x.L, head: x.head } : null));
        // mehrere Diagramme: nach dem Abgeben gleich zum nächsten offenen Platz
        const next = (d.mine || []).findIndex((x, i) => !x && i < (d.count || 1));
        if (next >= 0 && d.mine[slot]) c.local.labSlot = next;
        c.render();
      }
    },
  },
};

// Eigene Aktionen zeichnen immer neu; Abgaben der Klasse nur, wenn sich das sichtbare Bild ändert
lab.hostActions = Object.fromEntries(Object.entries(lab.hostActions).map(([k, f]) => [k, (el, c, e) => { c.local.labDirty = true; return f(el, c, e); }]));
lab.keepHost = (content, s, local, c) => {
  const lo = c.local;
  if (lo.labDirty || !lo.labSig || lo.labSig !== labSig(s, c) || !content.querySelector('.labtabs')) return false;
  const all = (c.agg || {}).items || [], n = all.filter((x) => x.visible).length, held = all.length - n;
  const a = content.querySelector('.labtabs .labn'), b = content.querySelector('.labtabs .labheld');
  if (a) a.textContent = n;
  if (b) b.textContent = held ? ` (${held})` : '';
  return true;
};

export const summary = {
  host: (s, c) => html`<div class="sumgrid">${(s.items || []).map((it, i) => { const sec = findSec(c.lesson, it.section), col = themeCols(colorOf(sec ? sec.color : c.sec.color), c.theme);
    return html`<div class="sumtile anim" style="--i:${i};--tc:${col.c};--ts:${col.s}"><span class="tile-ic">${ic(it.icon)}</span><div><h3>${it.title}</h3><p>${it.text}</p></div></div>`; })}</div>`,
  student: (d, c) => html`<div class="sumgrid">${(d.items || []).map((it, i) => html`<div class="sumtile anim" style="--i:${i};--tc:${c.sec.c};--ts:${c.sec.s}"><span class="tile-ic">${ic(it.icon)}</span><div><h3>${it.title}</h3><p>${it.text}</p></div></div>`)}</div>`,
};

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const sourcesBody = (s) => html`${s.intro ? html`<p class="lead anim">${s.intro}</p>` : ''}<ol class="srclist">${(s.items || []).map((q, i) => html`<li class="anim" style="--i:${i + 1}"><span class="sn">${i + 1}</span><div><div class="st">${q.title}</div>${q.url ? html`<a href="${q.url}" target="_blank" rel="noopener noreferrer">${ic('globe')}${hostOf(q.url)}</a>` : ''}</div></li>`)}</ol>`;
export const sources = { host: sourcesBody, student: sourcesBody };
