// Plenum-Infoseite: Scroll-Effekte und kleine Beispiele zum Antippen – ohne Bibliotheken.
// Ohne JavaScript ist alles sichtbar; bei „Bewegung reduzieren“ bleiben die Beispiele bedienbar, aber die Scroll-Effekte ruhen.
(function () {
  var doc = document.documentElement;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v) { return Math.max(0, Math.min(1, v)); };
  var ease = function (t) { return 1 - Math.pow(1 - t, 3); };
  var el = function (tag, attrs, parent, text) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  // HTML-Element mit Klasse und Text (Text wird nie als HTML gelesen)
  var h = function (tag, cls, parent, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  var motion = !calm && 'IntersectionObserver' in window;

  // ====================== Beispiele zum Antippen ======================

  // ---------- Folientypen filtern ----------
  var tiles = $$('.type');
  $$('.filter button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.filter button').forEach(function (x) { x.classList.toggle('on', x === b); });
      var g = b.getAttribute('data-filter');
      tiles.forEach(function (t) { t.classList.toggle('dim', !!g && t.getAttribute('data-g') !== g); });
    });
  });

  // ---------- Vier Folientypen ----------
  var demo = $('#demo');
  var side = function (kind, title, text) { var s = h('div', 'd-side'); h('span', 'd-k', s, kind); h('h3', '', s, title); h('p', '', s, text); return s; };
  var DEMOS = {
    // Umfrage: eigene Stimme, dann trudeln die Stimmen der Klasse ein
    poll: function (box) {
      var OPT = ['zu Fuß', 'mit dem Rad', 'mit dem Bus', 'mit dem Auto'], BASE = [7, 5, 9, 2], timer = null;
      var left = h('div', '', box), right = side('Umfrage', 'Das Bild der Klasse entsteht live', 'Jede Stimme zählt gleich viel, und niemand sieht, wer was gewählt hat. Vorne wächst das Diagramm – als Säulen, Balken oder Kreis, auf Wunsch mit Vergleichswerten.');
      h('p', 'd-q', left, 'Wie kommst du meistens zur Schule?');
      var opts = h('div', 'd-opts', left), foot = h('div', 'd-foot', left, 'Tippe eine Antwort an.');
      var bars = h('div', 'd-bars', right), rows = OPT.map(function (o) { var r = h('div', 'd-bar', bars); h('em', '', r, o).style.fontStyle = 'normal'; var s = h('span', '', r), i = h('i', '', s), b = h('b', '', r, '0'); return { i: i, b: b }; });
      var count = h('p', 'note', right, 'Noch keine Stimmen.');
      box.appendChild(right);
      var show = function (v) { var max = Math.max.apply(null, v.concat([1])), n = v.reduce(function (a, b) { return a + b; }, 0); rows.forEach(function (r, k) { r.i.style.width = (v[k] / max * 100) + '%'; r.b.textContent = v[k]; }); count.textContent = n ? n + ' von 24 haben abgestimmt.' : 'Noch keine Stimmen.'; };
      OPT.forEach(function (o, k) {
        var b = h('button', 'd-opt', opts); b.type = 'button'; h('i', '', b, '✓'); h('span', '', b, o);
        b.addEventListener('click', function () {
          clearInterval(timer);
          $$('.d-opt', opts).forEach(function (x) { x.classList.toggle('on', x === b); });
          var cur = [0, 0, 0, 0], goal = BASE.slice(), queue = []; cur[k] = 1;
          goal.forEach(function (n, j) { for (var q = 0; q < n; q++) queue.push(j); });
          queue.sort(function () { return Math.random() - 0.5; });
          show(cur); foot.textContent = 'Deine Stimme zählt – die anderen stimmen gerade ab …';
          timer = setInterval(function () { if (!queue.length) { clearInterval(timer); foot.textContent = 'Alle haben abgestimmt. Jetzt wird darüber gesprochen.'; return; } cur[queue.pop()]++; show(cur); }, 110);
        });
      });
      return function () { clearInterval(timer); };
    },
    // Wortwolke: Begriffe der Klasse, der eigene kommt dazu
    cloud: function (box) {
      var COL = ['#4f46e5', '#0d9488', '#e11d48', '#d97706', '#7c3aed'];
      var words = [['Regen', 4], ['Meer', 3], ['trinken', 3], ['Eis', 2], ['Fluss', 2], ['Leben', 2], ['Wolken', 1], ['Durst', 1], ['baden', 1]];
      var left = h('div', '', box);
      h('p', 'd-q', left, 'Woran denkst du bei Wasser?');
      var form = h('form', 'd-form', left), inp = h('input', '', form), send = h('button', 'd-btn', form, 'Senden');
      inp.maxLength = 18; inp.placeholder = 'Dein Begriff …'; inp.setAttribute('aria-label', 'Dein Begriff'); inp.autocomplete = 'off';
      var foot = h('div', 'd-foot', left, 'Schreib ein Wort – häufige Begriffe werden größer.');
      var right = side('Wortwolke', 'Vorwissen in einem Bild', 'Ein Wortfilter hält Unpassendes zurück, und auf Wunsch erscheinen Begriffe erst nach deiner Freigabe.');
      var cloud = h('div', 'd-cloud', right);
      box.appendChild(right);
      var draw = function (fresh) { cloud.textContent = ''; words.forEach(function (w, i) { var s = h('span', '', cloud, w[0]); s.style.fontSize = (15 + w[1] * 8) + 'px'; s.style.color = COL[i % COL.length]; s.style.animationDelay = (w[0] === fresh ? 0 : i * 40) + 'ms'; if (fresh && w[0] !== fresh) s.style.animation = 'none'; }); };
      draw('');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var t = inp.value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18); if (t.length < 2) return;
        var hit = words.filter(function (w) { return w[0].toLowerCase() === t.toLowerCase(); })[0];
        if (hit) hit[1] = Math.min(6, hit[1] + 1); else { words.splice(Math.floor(words.length / 2), 0, [t, 2]); if (words.length > 14) words.pop(); }
        inp.value = ''; draw(hit ? hit[0] : t);
        foot.textContent = hit ? '„' + hit[0] + '“ wurde schon genannt – es wächst.' : '„' + t + '“ steht jetzt in der Wolke.';
      });
      return null;
    },
    // Reihenfolge: der Reihe nach antippen, dann prüfen
    order: function (box) {
      var ITEMS = ['Die Sonne erwärmt das Wasser.', 'Wasserdampf steigt auf.', 'Es bilden sich Wolken.', 'Regen fällt zur Erde.'], MIX = [2, 0, 3, 1], picked = [];
      var left = h('div', '', box);
      h('p', 'd-q', left, 'Bring den Wasserkreislauf in die richtige Reihenfolge.');
      var opts = h('div', 'd-opts', left), foot = h('div', 'd-foot', left);
      box.appendChild(side('Reihenfolge', 'Sofort wissen, ob es stimmt', 'Aufgaben mit Selbstkontrolle geben jedem Kind gleich Rückmeldung. Du siehst vorne, wie viele fertig sind und was im Schnitt richtig war.'));
      var btns = MIX.map(function (idx) { var b = h('button', 'd-opt', opts); b.type = 'button'; b._i = idx; h('i', '', b); h('span', '', b, ITEMS[idx]); b.addEventListener('click', function () { if (b.disabled) return; var at = picked.indexOf(idx); if (at >= 0) picked.splice(at, 1); else picked.push(idx); paint(false); }); return b; });
      function paint(checked) {
        btns.forEach(function (b) { var at = picked.indexOf(b._i); b.className = 'd-opt' + (at >= 0 ? ' on' : '') + (checked ? (at === b._i ? ' ok' : ' no') : ''); b.firstChild.textContent = at >= 0 ? at + 1 : ''; b.disabled = checked; });
        foot.textContent = '';
        if (checked) { var ok = picked.filter(function (v, i) { return v === i; }).length; h('span', ok === 4 ? 'd-good' : 'd-bad', foot, ok === 4 ? 'Alles richtig!' : ok + ' von 4 an der richtigen Stelle.'); var again = h('button', 'd-btn ghost', foot, 'Nochmal'); again.type = 'button'; again.addEventListener('click', function () { picked = []; paint(false); }); }
        else if (picked.length === 4) { var c = h('button', 'd-btn', foot, 'Prüfen'); c.type = 'button'; c.addEventListener('click', function () { paint(true); }); }
        else h('span', '', foot, picked.length ? 'Weiter: Was kommt als ' + (picked.length + 1) + '.?' : 'Tippe zuerst an, was am Anfang steht.');
      }
      paint(false);
      return null;
    },
    // Lückentext: Wort antippen, dann die Lücke
    gap: function (box) {
      var PARTS = ['Die Sonne erwärmt das Wasser, es ', 0, '. In der Höhe kühlt der Dampf ab und bildet ', 1, '. Schließlich fällt ', 2, ' zur Erde.'];
      var SOL = ['verdunstet', 'Wolken', 'Regen'], BANK = ['Regen', 'gefriert', 'Wolken', 'verdunstet'], place = [null, null, null], ok = [false, false, false], pick = null, bad = -1;
      var left = h('div', '', box);
      var bank = h('div', 'd-bank', left), text = h('p', 'd-text', left), foot = h('div', 'd-foot', left);
      box.appendChild(side('Lückentext', 'Ziehen, antippen, selbst prüfen', 'Der Wortkasten entsteht aus deinen Lösungen – mit zusätzlichen falschen Wörtern, wenn du willst. Derselbe Text kommt aufs Arbeitsblatt.'));
      function paint() {
        bank.textContent = ''; text.textContent = '';
        BANK.forEach(function (w) { var c = h('button', 'd-chip' + (pick === w ? ' on' : '') + (place.indexOf(w) >= 0 ? ' used' : ''), bank, w); c.type = 'button'; c.addEventListener('click', function () { pick = pick === w ? null : w; paint(); }); });
        PARTS.forEach(function (p) {
          if (typeof p === 'string') { text.appendChild(document.createTextNode(p)); return; }
          var g = h('button', 'd-gap' + (ok[p] ? ' ok' : place[p] ? ' full' : pick ? ' aim' : '') + (bad === p ? ' no' : ''), text, place[p] || ' '); g.type = 'button'; g.setAttribute('aria-label', 'Lücke ' + (p + 1));
          g.addEventListener('click', function () { if (ok[p]) return; if (pick) { place[p] = pick; pick = null; } else place[p] = null; bad = -1; paint(); });
        });
        foot.textContent = '';
        if (ok.every(Boolean)) { h('span', 'd-good', foot, 'Alles richtig!'); var again = h('button', 'd-btn ghost', foot, 'Nochmal'); again.type = 'button'; again.addEventListener('click', function () { place = [null, null, null]; ok = [false, false, false]; paint(); }); return; }
        var c = h('button', 'd-btn', foot, 'Prüfen'); c.type = 'button'; c.disabled = !place.some(function (w, i) { return w && !ok[i]; });
        c.addEventListener('click', function () { bad = -1; place.forEach(function (w, i) { if (!w || ok[i]) return; if (w === SOL[i]) ok[i] = true; else { place[i] = null; bad = i; } }); paint(); });
        h('span', '', foot, bad >= 0 ? 'Falsche Wörter sind zurück im Wortkasten.' : pick ? 'Jetzt die passende Lücke antippen.' : 'Wort antippen, dann die Lücke.');
      }
      paint();
      return null;
    },
  };
  if (demo) {
    var stopDemo = null;
    var openDemo = function (name) {
      if (stopDemo) stopDemo();
      demo.textContent = '';
      stopDemo = DEMOS[name](demo);
      $$('.demo-tabs button').forEach(function (b) { var on = b.getAttribute('data-demo') === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    };
    $$('.demo-tabs button').forEach(function (b) { b.addEventListener('click', function () { openDemo(b.getAttribute('data-demo')); }); });
    openDemo('poll');
  }

  // ---------- Fernbedienung: das Smartphone steuert den Beamer ----------
  var SLIDES = [
    ['Wortwolke', 'Woran denkst du bei Wasser?', 'Vorwissen sammeln, höchstens drei Minuten.', 18, [40, 85, 60, 30, 55]],
    ['Arbeitsauftrag', 'Lies den Text zum Wasserkreislauf', 'Wer fertig ist, vergleicht mit der Sitznachbarin.', 11, [30, 45, 60, 75, 90]],
    ['Richtig / Falsch', 'Was stimmt beim Wasserkreislauf?', 'Aussage 1 genau besprechen – oft falsch.', 21, [58, 92, 79, 66, 88]],
    ['Umfrage', 'Könnten wir zu Hause Wasser sparen?', 'Erst abstimmen lassen, dann diskutieren.', 24, [80, 55, 35, 20, 10]],
    ['Quiz', 'Quiz zum Abschluss', 'Vier Fragen, je 20 Sekunden.', 6, [95, 80, 62, 50, 41]],
  ];
  var rmNext = $('#rm-next'), rmAt = 0, rmEval = false, rmTouched = false, rmAuto = null;
  if (rmNext) {
    var dots = $('#rm-dots'); SLIDES.forEach(function () { h('i', '', dots); });
    var rmShow = function () {
      var s = SLIDES[rmAt];
      $('#rm-no').textContent = 'Folie ' + (rmAt + 1) + ' von ' + SLIDES.length;
      $('#rm-kind').textContent = s[0]; $('#rm-title').textContent = s[1]; $('#rm-note').textContent = s[2];
      $('#rm-bar').style.width = (s[3] / 24 * 100) + '%';
      $('#rm-done').textContent = s[3] + ' von 24 ' + (rmAt === 1 ? 'fertig' : 'haben geantwortet');
      var art = $('#rm-art'); art.textContent = ''; art.className = 'rm-art' + (rmEval ? '' : ' hide');
      s[4].forEach(function (v) { h('i', '', art).style.height = (rmEval ? v : 22 + v / 5) + '%'; });
      $$('i', dots).forEach(function (d, i) { d.classList.toggle('on', i <= rmAt); });
      $('#rm-prev').disabled = rmAt === 0; rmNext.disabled = rmAt === SLIDES.length - 1;
      var ev = $('#rm-eval'); ev.classList.toggle('on', rmEval); ev.textContent = rmEval ? 'Zurück zur Aufgabe' : 'Auswertung zeigen';
    };
    var rmGo = function (d, auto) { if (!auto) { rmTouched = true; clearInterval(rmAuto); } rmAt = Math.max(0, Math.min(SLIDES.length - 1, rmAt + d)); rmEval = false; rmShow(); };
    rmNext.addEventListener('click', function () { rmGo(1); });
    $('#rm-prev').addEventListener('click', function () { rmGo(-1); });
    $('#rm-eval').addEventListener('click', function () { rmTouched = true; clearInterval(rmAuto); rmEval = !rmEval; rmShow(); });
    rmShow();
  }

  // ---------- Glücksrad ----------
  var wheel = $('#wheel'), NAMES = ['Anna', 'Ben', 'Clara', 'Amir', 'Emma', 'Felix', 'Aylin', 'Hannes', 'Ida', 'Jovan', 'Milica', 'Leon'];
  var WCOL = ['#4f46e5', '#0d9488', '#e11d48', '#d97706', '#7c3aed', '#0284c7'];
  var left = NAMES.slice(), turn = 0, spinning = false;
  function spin() {
    if (spinning || !wheel) return;
    if (!left.length) left = NAMES.slice();
    var name = left.splice(Math.floor(Math.random() * left.length), 1)[0], i = NAMES.indexOf(name), seg = 360 / NAMES.length, out = $('#wheel-out');
    var target = 360 - (i * seg + seg / 2); // dieses Feld soll oben beim Zeiger stehen
    turn = Math.ceil((turn + 1) / 360) * 360 + 360 * 3 + target;
    spinning = true; out.classList.remove('hit'); out.textContent = '…';
    wheel.style.transform = 'rotate(' + turn + 'deg)';
    setTimeout(function () { spinning = false; out.textContent = name + ' ist dran!'; out.classList.add('hit'); }, calm ? 60 : 4300);
  }
  if (wheel) {
    var ws = el('svg', { viewBox: '-100 -100 200 200' }, wheel), n = NAMES.length;
    NAMES.forEach(function (name, i) {
      var a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2, mid = ((i + 0.5) / n) * 360 - 90;
      el('path', { d: 'M0 0L' + (100 * Math.cos(a0)).toFixed(2) + ' ' + (100 * Math.sin(a0)).toFixed(2) + 'A100 100 0 0 1 ' + (100 * Math.cos(a1)).toFixed(2) + ' ' + (100 * Math.sin(a1)).toFixed(2) + 'Z', fill: WCOL[i % WCOL.length] }, ws);
      el('text', { x: 92, y: 4, 'text-anchor': 'end', transform: 'rotate(' + mid.toFixed(2) + ')', style: 'font-size:10.5px' }, ws, name);
    });
    $('#wheel-go').addEventListener('click', spin);
  }

  // ====================== Scroll-Effekte ======================
  if (!motion) return;
  doc.classList.add('js');

  // ---------- Einblenden beim Scrollen ----------
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
  $$('[data-stagger]').forEach(function (g) { Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty('--d', Math.min(i, 9) * 70 + 'ms'); c.setAttribute('data-reveal', ''); }); });
  $$('[data-reveal]').forEach(function (e) { io.observe(e); });

  // Einmal von selbst, sobald sichtbar: Fernbedienung blättert, Glücksrad dreht sich
  var once = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      once.unobserve(en.target);
      if (en.target === wheel) setTimeout(spin, 500);
      else if (!rmTouched) rmAuto = setInterval(function () { if (rmTouched || rmAt >= SLIDES.length - 1) { clearInterval(rmAuto); return; } rmGo(1, true); }, 2600);
    });
  }, { threshold: 0.6 });
  if (wheel) once.observe(wheel);
  if (rmNext) once.observe($('.remote'));

  // ---------- Zähler ----------
  var cio = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      cio.unobserve(en.target);
      var to = +en.target.getAttribute('data-count'), t0 = performance.now();
      (function tick(now) { var p = clamp((now - t0) / 1300); en.target.textContent = Math.round(to * ease(p)); if (p < 1) requestAnimationFrame(tick); })(t0);
    });
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(function (e) { e.textContent = '0'; cio.observe(e); });

  // ---------- Menü: der Abschnitt, in dem man gerade liest ----------
  var links = $$('.top nav a').filter(function (a) { return a.hash && $(a.hash); });
  var secs = links.map(function (a) { return $(a.hash); });

  // ---------- Bühne: eine Unterrichtsstunde in fünf Phasen ----------
  var stage = $('#stage'), steps = $$('.story-step');
  var COL = ['#4f46e5', '#0d9488', '#e11d48', '#d97706'];
  var svg, G = [], words = [], ring, ringText, taskRows = [], checks = [], bars = [], barVals = [], rows = [], label, counter, timeBar;
  var WORDS = [['Regen', 240, 150, 52, 0], ['trinken', 140, 96, 32, 1], ['Meer', 340, 226, 34, 2], ['Eis', 110, 214, 24, 3], ['Leben', 360, 100, 26, 0], ['Fluss', 226, 268, 22, 1], ['Durst', 86, 152, 20, 2], ['Wolken', 396, 164, 22, 3]];
  var TASKS = ['Lies den Text zum Wasserkreislauf.', 'Beschrifte die Skizze im Heft.', 'Vergleicht eure Ergebnisse zu zweit.'];
  var CHECKS = [['Wasser verdunstet nur bei 100 °C.', 58], ['Wolken bestehen aus Wassertröpfchen.', 92], ['Grundwasser gehört zum Kreislauf.', 79]];
  var VOTES = [11, 8, 5], VNAMES = ['ja', 'nein', 'unsicher'];
  var RANK = [['Fuchs 12', 3940], ['Wal 49', 3610], ['Eule 7', 2980], ['Luchs 31', 2450]];
  var LABELS = ['Woran denkst du bei Wasser?', 'Arbeitsauftrag: Wasserkreislauf', 'Richtig oder falsch?', 'Könnten wir zu Hause Wasser sparen?', 'Quiz zum Abschluss'];
  var MINUTES = [5, 20, 30, 40, 45];

  function build() {
    svg = el('svg', { viewBox: '0 0 480 340', role: 'img', 'aria-label': 'Animiertes Beispiel einer Unterrichtsstunde mit Plenum' }, stage);
    for (var s = 0; s < 5; s++) G.push(el('g', { class: 'sg' }, svg));
    // 0) Einstieg: Wortwolke
    WORDS.forEach(function (w) { words.push(el('text', { x: w[1], y: w[2], 'font-size': w[3], fill: COL[w[4]], class: 'word' }, G[0], w[0])); });
    // 1) Erarbeitung: Auftrag und „Ich bin fertig“
    TASKS.forEach(function (t, i) {
      var g = el('g', { class: 'trow' }, G[1]);
      el('rect', { x: 24, y: 50 + i * 62, width: 272, height: 50, rx: 12, class: 'rbg' }, g);
      el('circle', { cx: 50, cy: 75 + i * 62, r: 13, fill: COL[1] }, g);
      el('text', { x: 50, y: 80 + i * 62, class: 'tnum' }, g, 'abc'[i]);
      el('text', { x: 70, y: 80 + i * 62, class: 'ttext' }, g, t);
      taskRows.push(g);
    });
    el('circle', { cx: 388, cy: 150, r: 58, class: 'rtrack' }, G[1]);
    ring = el('circle', { cx: 388, cy: 150, r: 58, class: 'rfill', transform: 'rotate(-90 388 150)' }, G[1]);
    ringText = el('text', { x: 388, y: 160, class: 'rbig' }, G[1], '0');
    el('text', { x: 388, y: 240, class: 'lab' }, G[1], 'von 24 fertig');
    // 2) Sicherung: Aussagen mit Anteil richtiger Antworten
    CHECKS.forEach(function (c, i) {
      var y = 46 + i * 88;
      el('text', { x: 34, y: y + 16, class: 'ctext' }, G[2], c[0]);
      el('rect', { x: 34, y: y + 30, width: 350, height: 20, rx: 10, class: 'rtrackf' }, G[2]);
      var b = el('rect', { x: 34, y: y + 30, width: 0, height: 20, rx: 10, fill: c[1] < 65 ? COL[2] : '#16a34a' }, G[2]);
      var v = el('text', { x: 446, y: y + 46, class: 'cval' }, G[2], '0 %');
      checks.push({ b: b, v: v, p: c[1] });
    });
    // 3) Austausch: Abstimmung
    el('line', { x1: 70, x2: 420, y1: 270, y2: 270, class: 'ax' }, G[3]);
    VOTES.forEach(function (v, i) {
      var x = 100 + i * 110;
      bars.push(el('rect', { x: x, y: 270, width: 70, height: 0, rx: 10, fill: COL[i] }, G[3]));
      barVals.push(el('text', { x: x + 35, y: 262, class: 'val' }, G[3]));
      el('text', { x: x + 35, y: 294, class: 'lab' }, G[3], VNAMES[i]);
    });
    // 4) Abschluss: Rangliste
    RANK.forEach(function (r, i) {
      var g = el('g', { class: 'rrow' }, G[4]);
      el('rect', { x: 40, y: 0, width: 400, height: 54, rx: 14, class: 'rbg' }, g);
      el('circle', { cx: 70, cy: 27, r: 16, fill: ['#fbbf24', '#cbd5e1', '#f0b38a', '#e0e7ff'][i] }, g);
      el('text', { x: 70, y: 33, class: 'rnum' }, g, i + 1);
      el('text', { x: 100, y: 33, class: 'rname' }, g, r[0]);
      var bar = el('rect', { x: 220, y: 20, width: 0, height: 14, rx: 7, fill: COL[0] }, g);
      var pts = el('text', { x: 428, y: 33, class: 'rpts' }, g);
      rows.push({ g: g, bar: bar, pts: pts, total: r[1] });
    });
    label = $('#stage-label'); counter = $('#stage-count'); timeBar = $('#stage-time');
  }

  var shown = -1;
  function draw(step, p) {
    if (step !== shown) {
      shown = step;
      G.forEach(function (g, i) { g.classList.toggle('on', i === step); });
      steps.forEach(function (s, i) { s.classList.toggle('on', i === step); });
      if (label) label.textContent = LABELS[step];
    }
    var e = ease(clamp(p * 1.25));
    // Zeitleiste der Stunde (45 Minuten)
    if (timeBar) { var from = step ? MINUTES[step - 1] : 0; timeBar.style.width = ((from + (MINUTES[step] - from) * clamp(p)) / 45 * 100) + '%'; }
    if (step === 0) {
      var k = 0;
      words.forEach(function (w, i) { var q = clamp(e * 1.6 - i * 0.09), on = q > 0; w.style.opacity = on ? Math.min(1, q * 2) : 0; w.style.transform = 'scale(' + (0.6 + 0.4 * ease(q)) + ')'; if (on) k++; });
      if (counter) counter.textContent = k + ' Begriffe aus der Klasse – ein Bild vom Vorwissen';
    } else if (step === 1) {
      var done = Math.round(24 * e), C = 2 * Math.PI * 58;
      ring.setAttribute('stroke-dasharray', (C * done / 24) + ' ' + C);
      ringText.textContent = done;
      taskRows.forEach(function (g, i) { g.style.opacity = clamp(e * 4 - i * 0.6); });
      if (counter) counter.textContent = done < 24 ? 'Noch ' + (24 - done) + ' arbeiten – du siehst, wann es weitergehen kann' : 'Alle fertig – weiter geht’s';
    } else if (step === 2) {
      checks.forEach(function (c, i) { var q = clamp(e * 1.4 - i * 0.15), v = c.p * q; c.b.setAttribute('width', 350 * v / 100); c.v.textContent = Math.round(v) + ' %'; });
      if (counter) counter.textContent = 'Aussage 1 macht Schwierigkeiten – noch einmal aufgreifen';
    } else if (step === 3) {
      var n = 0;
      VOTES.forEach(function (v, i) { var cur = v * clamp(e * 1.3 - i * 0.1), hh = cur * 17; bars[i].setAttribute('y', 270 - hh); bars[i].setAttribute('height', hh); barVals[i].setAttribute('y', 262 - hh); barVals[i].textContent = Math.round(cur); n += Math.round(cur); });
      if (counter) counter.textContent = n + ' von 24 haben abgestimmt – jetzt wird diskutiert';
    } else {
      var mid = [2100, 2600, 1500, 1900], list = rows.map(function (r, i) { return { r: r, v: mid[i] + (r.total - mid[i]) * e }; });
      var order = list.slice().sort(function (a, b) { return b.v - a.v; });
      list.forEach(function (o) { var pos = order.indexOf(o); o.r.g.style.transform = 'translateY(' + (40 + pos * 66) + 'px)'; o.r.bar.setAttribute('width', 150 * o.v / 3940); o.r.pts.textContent = Math.round(o.v).toLocaleString('de-AT'); });
      if (counter) counter.textContent = 'Spitznamen wählen die Kinder selbst';
    }
  }

  // ---------- Scroll: Fortschrittsbalken, Titelbild, Menü, Bühne ----------
  var bar = $('#progress'), heroShot = $('.hero-shot'), heroPhone = $('.hero-tablet'), ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight, max = doc.scrollHeight - vh;
    if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? y / max : 0) + ')';
    if (heroShot && y < vh) heroShot.style.transform = 'perspective(1600px) rotateY(' + (-7 + y / vh * 7) + 'deg) rotateX(' + (3 - y / vh * 3) + 'deg) translateY(' + (-y * 0.06) + 'px)';
    if (heroPhone && y < vh) heroPhone.style.transform = 'translateY(' + (-y * 0.16) + 'px) rotate(' + (3 - y / vh * 3) + 'deg)';
    if (links.length) { var cur = -1; secs.forEach(function (s, i) { if (s.getBoundingClientRect().top <= vh * 0.4) cur = i; }); links.forEach(function (a, i) { a.classList.toggle('on', i === cur); }); }
    if (svg && steps.length) {
      var best = 0, prog = 0;
      steps.forEach(function (s, i) { var r = s.getBoundingClientRect(), c = vh * 0.55; if (r.top <= c) { best = i; prog = clamp((c - r.top) / r.height); } });
      draw(best, prog);
    }
  }
  if (stage && steps.length) { build(); draw(0, 0); }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
})();

// Knopf „Befehl kopieren“ (Seite „Für Mac“)
(function () {
  Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (b) {
    b.addEventListener('click', function () {
      var src = document.getElementById(b.getAttribute('data-copy')), text = src ? src.textContent.trim() : '', label = b.textContent;
      var done = function (ok) { b.textContent = ok ? 'Kopiert ✓' : 'Bitte markieren und kopieren'; b.classList.toggle('done', ok); setTimeout(function () { b.textContent = label; b.classList.remove('done'); }, 2200); };
      var select = function () { var r = document.createRange(); r.selectNodeContents(src); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); };
      if (!text) return;
      var old = function () { select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } done(ok); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, old);
      else old();
    });
  });
})();
