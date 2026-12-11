/* scalD: the motion layer for the main site and the about page. Decoration only.
   Every link and every word works without this file. Motion uses transform and opacity,
   and none of it runs for people who ask for reduced motion. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var $ = function (s, c) { return (c || doc).querySelector(s); };
  var $$ = function (s, c) { return [].slice.call((c || doc).querySelectorAll(s)); };
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var clamp = function (n, a, b) { return Math.min(b, Math.max(a, n)); };
  window.scaldFx = true;

  /* ---------- questions: open and close with a smooth height ---------- */
  $$('.qa details').forEach(function (d) {
    var sum = $('summary', d), run = null;
    sum.addEventListener('click', function (e) {
      if (reduced || !d.animate) return;
      e.preventDefault();
      var opening = !d.open || d.classList.contains('closing'), from = d.offsetHeight;
      if (run) run.cancel();
      d.classList.toggle('closing', !opening);
      if (opening) d.open = true;
      var to = opening ? d.offsetHeight : sum.offsetHeight + (d.offsetHeight - d.clientHeight);
      run = d.animate({ height: [from + 'px', to + 'px'] }, { duration: 380, easing: 'cubic-bezier(.3,.7,.2,1)' });
      run.onfinish = function () { run = null; if (!opening) { d.open = false; d.classList.remove('closing'); } };
    });
  });

  /* ---------- the logo roll (doubled so it loops without a seam), with a pause button ---------- */
  var track = $('#track'), pp = $('#pp');
  if (track && !reduced) {
    $$('li', track).forEach(function (li) {
      var c = li.cloneNode(true); c.setAttribute('aria-hidden', 'true');
      $$('img', c).forEach(function (im) { im.alt = ''; });
      track.appendChild(c);
    });
    track.classList.add('rolling');
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { track.classList.toggle('sleep', !es[0].isIntersecting); }).observe(track);
    var paused = false;
    pp.addEventListener('click', function () { paused = !paused; track.classList.toggle('paused', paused); pp.textContent = paused ? 'Play' : 'Pause'; });
  } else if (pp) { pp.remove(); }

  /* one animation clock for the whole page, so smooth scrolling and the 3D camera move in the same frame */
  var tickers = [], ticking = false;
  var addTick = function (fn, first) {
    if (first) tickers.unshift(fn); else tickers.push(fn);
    if (ticking) return; ticking = true;
    requestAnimationFrame(function tick(now) { for (var i = 0; i < tickers.length; i++) tickers[i](now); requestAnimationFrame(tick); });
  };

  /* one scroll listener for everything that follows the scroll */
  var jobs = [], queued = false, vh = function () { return window.innerHeight; };
  var frame = function () { queued = false; for (var i = 0; i < jobs.length; i++) jobs[i](); };
  var onScroll = function () { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  /* ---------- the phone call button shows once the hero's button is gone, and steps aside where the page already offers a call ---------- */
  var dock = $('#dock'), heroCta = $('.scene .btn, .ab .btn'), blockers = $$('[data-nodock]');
  if (dock) jobs.push(function () {
    var past = !heroCta || heroCta.getBoundingClientRect().bottom < 0 || (!!heroIn && !heroIn.classList.contains('show') && window.scrollY > 60);
    var blocked = blockers.some(function (b) { var r = b.getBoundingClientRect(); return r.top < vh() - 80 && r.bottom > 0; });
    dock.classList.toggle('on', past && !blocked);
  });

  /* ---------- real footage, cut into frames: each sequence loads in the background and is drawn on a canvas,
     blending the two nearest frames so scrubbing stays smooth ---------- */
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var Seq = function (base, n, onFirst) {
    var self = this; this.n = n; this.img = []; this.ok = [];
    var next = 1, busy = 0, open = false, tries = {};
    var get = function (i, cb) {
      var im = new Image(); im.decoding = 'async';
      im.onload = function () { self.ok[i] = true; cb && cb(); done(); };
      im.onerror = function () { if (!tries[i]) { tries[i] = 1; setTimeout(function () { get(i, cb); }, 800); } else done(); };
      im.src = base + ('00' + i).slice(-3) + '.webp'; self.img[i] = im;
    };
    var done = function () { busy = Math.max(0, busy - 1); pump(); };
    var pump = function () { if (!open) return; while (busy < 3 && next < n) { busy++; get(next++); } };
    this.all = function () { if (!open) { open = true; pump(); } };   // the rest of the frames load only when asked
    busy = 1; get(0, onFirst);
  };
  var afterLoad = function (fn) { if (doc.readyState === 'complete') setTimeout(fn, 300); else addEventListener('load', function () { setTimeout(fn, 300); }); };
  Seq.prototype.frame = function (f) {          // the nearest loaded frames around f
    f = clamp(f, 0, this.n - 1);
    var i = Math.floor(f), j = Math.min(i + 1, this.n - 1), a = f - i;
    while (i > 0 && !this.ok[i]) i--;
    if (!this.ok[j]) { j = i; a = 0; }
    return this.ok[i] ? [this.img[i], this.img[j], a] : null;
  };
  /* draw a frame to fill a canvas; ax/ay say which point of the frame stays centred; minFit makes a region of the frame fit */
  var paint = function (cv, seq, f, opt) {
    var fr = seq.frame(f); if (!fr) return null;
    var W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return null;
    if (cv.width !== Math.round(W * DPR) || cv.height !== Math.round(H * DPR)) { cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); }
    var x = cv.getContext('2d'), iw = fr[0].naturalWidth, ih = fr[0].naturalHeight;
    var sc = Math.max(W / iw, H / (ih * (opt.fitH || 1)));
    var dw = iw * sc, dh = ih * sc;
    var dx = clamp(W / 2 - dw * opt.ax, W - dw, 0), dy = clamp(H / 2 - dh * opt.ay, H - dh, 0);
    x.setTransform(DPR, 0, 0, DPR, 0, 0); x.imageSmoothingQuality = 'high';
    x.globalAlpha = 1; x.drawImage(fr[0], dx, dy, dw, dh);
    if (fr[2] > .01 && fr[1] !== fr[0]) { x.globalAlpha = fr[2]; x.drawImage(fr[1], dx, dy, dw, dh); x.globalAlpha = 1; }
    return { dx: dx, dy: dy, dw: dw, dh: dh };
  };
  var smooth = function (a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  var animate = !reduced && root.classList.contains('fx');

  /* ---------- 01 the hero: a week in your calendar. Your own meetings are there; as you scroll, booked calls
     drop into the gaps one by one until the week is full ---------- */
  var scene = $('.scene'), stage = $('#stage'), heroIn = $('#hero-in');
  var heroShown = false, onHeroShow = [];
  var showHero = function () { if (heroShown) return; heroShown = true; onHeroShow.forEach(function (fn) { fn(); }); };
  var cal = $('#cal');
  if (cal && scene && stage) (function () {
    var body = $('.cal-body', cal), out = $('#cal-n'), state = $('#cal-st'), toast = $('#cal-toast');
    var tMain = toast && $('b', toast), tSub = toast && $('small', toast);
    var H0 = 9, H1 = 18, DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    /* [day, start hour, length in hours, title, where it came from, who booked] (an example week) */
    var OWN = [[0, 9, 1, 'Team stand-up'], [0, 12.5, 1, 'Lunch'], [1, 9.5, 1.5, 'Deep work'], [1, 13, 1, 'Lunch'], [2, 9, .5, 'Stand-up'],
      [2, 12.5, 1, 'Lunch'], [3, 9, 1, 'Weekly planning'], [3, 12.5, 1, 'Lunch'], [3, 15, 1, 'Content review'], [4, 9, 1, 'Ops sync'],
      [4, 12, 1, 'Lunch'], [4, 16.5, 1, 'Week wrap-up']];
    var BOOK = [[1, 11.5, .5, 'Discovery call', 'Meta ads', 'Jimmy'], [3, 10.5, 1, 'Strategy call', 'Meta ads', 'Eliana'], [0, 15, .5, 'Discovery call', 'Lead form', 'Victoria'],
      [2, 14, 1, 'Strategy call', 'Meta ads', 'Mike'], [4, 10.5, .5, 'Discovery call', 'Retargeting', 'John'], [0, 10.5, 1, 'Strategy call', 'Meta ads', 'Sofia'],
      [2, 10, .5, 'Discovery call', 'Meta ads', 'Marcus'], [3, 14, .5, 'Discovery call', 'Funnel', 'Priya'], [1, 15, 1, 'Strategy call', 'Meta ads', 'Daniel'],
      [4, 13.5, 1, 'Strategy call', 'Retargeting', 'Hannah'], [2, 16, .5, 'Discovery call', 'Meta ads', 'Omar'], [0, 16.5, .5, 'Discovery call', 'Lead form', 'Grace'],
      [3, 16.5, 1, 'Strategy call', 'Meta ads', 'Leo'], [1, 16.5, .5, 'Discovery call', 'Funnel', 'Chloe'], [4, 15, .5, 'Discovery call', 'Meta ads', 'Ethan'],
      [2, 11.5, .5, 'Discovery call', 'Retargeting', 'Maya'], [0, 14, .5, 'Discovery call', 'Meta ads', 'Noah']];
    var now = new Date(), wd = now.getDay(), today = wd >= 1 && wd <= 5 ? wd - 1 : 2;
    var monday = new Date(now); monday.setDate(now.getDate() - ((wd + 6) % 7));
    var fmt = function (h) { var hh = Math.floor(h), mm = Math.round((h - hh) * 60); return ((hh + 11) % 12 + 1) + ':' + (mm < 10 ? '0' : '') + mm + (hh >= 12 ? ' PM' : ' AM'); };
    var mk = function (tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
    var pct = function (h) { return ((h - H0) / (H1 - H0) * 100).toFixed(3) + '%'; };
    body.appendChild(mk('div', 'cal-corner'));
    DAY.forEach(function (d, i) {
      var dt = new Date(monday); dt.setDate(monday.getDate() + i);
      var hd = mk('div', 'cal-dh' + (i === today ? ' today' : '')); hd.appendChild(mk('span', '', d)); hd.appendChild(mk('b', '', String(dt.getDate()))); body.appendChild(hd);
    });
    var gut = mk('div', 'cal-gut');
    for (var h = H0 + 1; h < H1; h++) { var hs = mk('span', '', ((h + 11) % 12 + 1) + (h >= 12 ? ' PM' : ' AM')); hs.style.top = pct(h); gut.appendChild(hs); }
    body.appendChild(gut);
    var cols = DAY.map(function () { var c = mk('div', 'cal-col'); body.appendChild(c); return c; });
    var ev = function (cls, b) {
      var e = mk('div', 'ev ' + cls + (b[2] < 1 ? ' short' : '')), who = b[5];
      e.appendChild(mk('b', 'ev-t', who || b[3])); e.appendChild(mk('b', 'ev-ts', who || b[3].split(' ')[0]));
      e.appendChild(mk('span', 'ev-m', who && b[2] < 1 ? fmt(b[1]).replace(/ [AP]M$/, '') : fmt(b[1])));
      e.style.top = pct(b[1]); e.style.height = 'calc(' + (b[2] / (H1 - H0) * 100).toFixed(3) + '% - 3px)';
      cols[b[0]].appendChild(e); return e;
    };
    OWN.forEach(function (o) { ev('ev-o', o); });
    var hr = now.getHours() + now.getMinutes() / 60, nowH = wd >= 1 && wd <= 5 && hr > H0 + .25 && hr < H1 - .25 ? hr : 11.75;
    var nl = mk('div', 'cal-now'); nl.style.top = pct(nowH); cols[today].appendChild(nl);
    var calls = BOOK.map(function (b) { return ev('ev-b', b); });

    var N = calls.length, shown = -1, auto = 0, sp = 0, hideT = 0;
    var apply = function () {
      var n = clamp(Math.max(auto, Math.round(sp * N)), 0, N);
      if (n === shown) return;
      for (var i = 0; i < N; i++) calls[i].classList.toggle('on', i < n);
      if (animate && toast && shown >= 0 && n > shown) {
        var b = BOOK[n - 1];
        tMain.textContent = n === N ? 'Your week is fully booked' : 'New call booked';
        tSub.textContent = b[5] + ' · ' + b[3] + ' · ' + DAY[b[0]] + ' ' + fmt(b[1]);
        toast.classList.add('on'); clearTimeout(hideT);
        hideT = setTimeout(function () { toast.classList.remove('on'); }, n === N ? 3200 : 1700);
      }
      shown = n; out.textContent = n;
      cal.classList.toggle('full', n === N);
      if (state) state.textContent = n === N ? 'Week fully booked' : 'Scroll to fill your week';
    };
    /* how far through the hero you are: pinned on a laptop, or as the calendar passes up a phone screen */
    var mq = matchMedia('(min-width: 900px) and (min-height: 600px)'), top0 = 0, span0 = 1;
    var geom = function () { var r = scene.getBoundingClientRect(); top0 = r.top + window.scrollY; span0 = Math.max(1, scene.offsetHeight - stage.clientHeight); };
    var measure = function () {
      if (!animate) return;
      if (mq.matches) sp = clamp((window.scrollY - top0) / span0 / .85, 0, 1);
      else { var r = cal.getBoundingClientRect(), v = innerHeight; sp = clamp((v * .62 - r.top) / Math.max(200, r.height * .8), 0, 1); }   // fills while the calendar is on screen
      apply();
    };
    geom();
    if (window.ResizeObserver) new ResizeObserver(function () { geom(); measure(); }).observe(doc.body);
    addEventListener('load', function () { geom(); measure(); });
    addEventListener('resize', geom);
    jobs.push(measure);
    apply();
    /* the first few land on their own, so the week is already moving before you scroll */
    onHeroShow.push(function () {
      if (!animate) { auto = N; apply(); return; }
      [650, 1150, 1650].forEach(function (t, i) { setTimeout(function () { auto = Math.max(auto, i + 1); apply(); }, t); });
    });
  })();

  /* ---------- 03 the SCALD Method: a real tower; the floors light from the ground up as you read each step ---------- */
  var floors = $$('.floor'), big = $('#bld-big'), lit = -1;
  var twc = $('#tw-c'), twDark = $('#tw-dark'), twLine = $('#tw-line'), twLab = $('#tw-lab'), bld = $('#bld');
  var BASE = .72, TOP = .1, twBox = null, twSeq = null, twF = 0;
  var place = function () {                  // put the line where the reached floor is on the real building
    if (!twBox || !bld) return;
    var n = Math.max(lit, 0), frac = n >= 5 ? TOP - .04 : BASE - (n / 5) * (BASE - TOP);
    bld.style.setProperty('--lvl', (twBox.dy + frac * twBox.dh).toFixed(1) + 'px');
  };
  var light = function (n) {
    if (n === lit) return;
    lit = n;
    floors.forEach(function (f, i) { f.classList.toggle('on', i + 1 === n); f.classList.toggle('done', i + 1 < n); });
    if (twLab) twLab.textContent = n ? 'Floor 0' + n + ' · ' + $('h3', floors[n - 1]).textContent : 'Ground floor';
    place();
    if (big && n) {
      big.textContent = floors[n - 1].getAttribute('data-l');
      if (!reduced) { big.classList.remove('swap'); void big.offsetWidth; big.classList.add('swap'); }
    }
  };
  if (twc) {
    var twDraw = function () { var b = paint(twc, twSeq, twF, { ax: .3, ay: .43, fitH: .8 }); if (b) { twBox = b; place(); } };
    var method = $('#method'), twNear = false;
    var twStart = function () { if (twSeq) return; twSeq = new Seq('assets/scene/tower/', 32, twDraw); if (!reduced) twSeq.all(); };
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es[0].isIntersecting) twStart(); }, { rootMargin: '150% 0px 150% 0px' }).observe(method);
    else twStart();
    jobs.push(function () {
      var r = method.getBoundingClientRect();
      var f = clamp((innerHeight - r.top) / (r.height + innerHeight), 0, 1) * 31;
      if (reduced) f = 0;
      if (twSeq && (Math.abs(f - twF) > .002 || !twBox)) { twF = f; twDraw(); }
    });
    addEventListener('resize', function () { twBox = null; });
  }
  if (floors.length) jobs.push(function () {
    var mid = vh() * (innerWidth < 980 ? .74 : .55), n = 0;
    floors.forEach(function (f, i) { if (f.getBoundingClientRect().top < mid) n = i + 1; });
    light(n);
  });

  if (reduced || !('IntersectionObserver' in window)) {
    root.classList.remove('fx', 'intro-on');
    showHero();
    frame();
    return;
  }

  try {
    var go = function () { root.classList.add('go'); showHero(); };

    /* ---------- the intro: the line types itself out, the name appears, the count runs to 100, then it lifts ---------- */
    var intro = $('#intro');
    if (root.classList.contains('intro-on') && intro) {
      var chars = [];
      $$('[data-type]', intro).forEach(function (line) {
        var t = line.textContent; line.textContent = '';
        t.split('').forEach(function (c) { var i = doc.createElement('i'); i.textContent = c; line.appendChild(i); chars.push(i); });
      });
      var n = $('#intro-n'), t0 = performance.now(), TYPE = 1300, TOTAL = 2300, done = false;
      var finish = function () {
        if (done) return; done = true;
        chars.forEach(function (c) { c.classList.add('on'); });
        if (n) n.textContent = '100';
        intro.classList.add('mark', 'out'); go();
        try { sessionStorage.setItem('scald-intro', '1'); } catch (e) { }
        setTimeout(function () { root.classList.remove('intro-on'); }, 1100);
      };
      var step = function (now) {
        if (done) return;
        var p = (now - t0) / TOTAL, k = Math.floor(clamp((now - t0) / TYPE, 0, 1) * chars.length);
        for (var i = 0; i < k; i++) chars[i].classList.add('on');
        if (n) n.textContent = ('00' + Math.round(clamp(p, 0, 1) * 100)).slice(-3);
        if (now - t0 > TYPE + 150) intro.classList.add('mark');
        if (p >= 1) { setTimeout(finish, 260); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      intro.addEventListener('click', finish);
      addEventListener('keydown', finish, { once: true });
    } else {
      root.classList.remove('intro-on');
      requestAnimationFrame(function () { requestAnimationFrame(go); });
    }

    /* ---------- the nav tucks away while you read down, and comes back as soon as you scroll up ---------- */
    var nav = $('#nav'), lastY = window.scrollY;
    if (nav) jobs.push(function () {
      var y = window.scrollY;
      if (y < vh() * .6 || y < lastY - 2) nav.classList.remove('away');
      else if (y > lastY + 4) nav.classList.add('away');
      lastY = y;
    });

    /* ---------- sections fade up as they arrive, a beat apart ---------- */
    var rvIO = new IntersectionObserver(function (es) {
      var k = 0;
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target; rvIO.unobserve(el);
        el.style.transitionDelay = (k++ * 90) + 'ms'; el.classList.add('in');
        setTimeout(function () { el.style.transitionDelay = ''; }, 1200);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .06 });
    $$('[data-rv]').forEach(function (el) { rvIO.observe(el); });

    /* ---------- numbers count up when they come into view (only the digits change) ---------- */
    var countUp = function (el) {
      var end = parseFloat(el.getAttribute('data-count')), dec = (el.getAttribute('data-count').split('.')[1] || '').length, t0c = 0;
      var tick = function (now) {
        if (!t0c) t0c = now;
        var p = clamp((now - t0c) / 1400, 0, 1);
        el.textContent = (end * (1 - Math.pow(1 - p, 3))).toFixed(dec);
        if (p < 1) requestAnimationFrame(tick); else el.textContent = el.getAttribute('data-end') || end.toFixed(dec);
      };
      requestAnimationFrame(tick);
    };
    var countIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { countIO.unobserve(e.target); countUp(e.target); } });
    }, { threshold: .6 });
    var heroCounts = $$('.scene [data-count]');
    heroCounts.forEach(function (el) { el.textContent = (0).toFixed((el.getAttribute('data-count').split('.')[1] || '').length); });
    $$('[data-count]').forEach(function (el) { if (heroCounts.indexOf(el) < 0) countIO.observe(el); });
    var heroCounted = false;
    var runHeroCounts = function () { if (heroCounted) return; heroCounted = true; setTimeout(function () { heroCounts.forEach(countUp); }, 700); };
    onHeroShow.push(runHeroCounts);
    if (heroShown) runHeroCounts();

    /* ---------- desktop: smooth scrolling ---------- */
    if (fine) {
      var ls = doc.createElement('script'); ls.src = 'https://cdn.jsdelivr.net/npm/lenis@1.3.17/dist/lenis.min.js'; ls.async = true;
      ls.onload = function () {
        if (!window.Lenis) return;
        var lenis = new window.Lenis({ lerp: .085, wheelMultiplier: .9, autoRaf: false });
        addTick(function (t) { lenis.raf(t); }, true);
        $$('a[href^="#"]').forEach(function (a) {
          a.addEventListener('click', function (e) {
            var id = a.getAttribute('href'), t = id.length > 1 && $(id);
            if (!t) return;
            e.preventDefault(); lenis.scrollTo(id === '#top' ? 0 : t, { offset: -10 });
          });
        });
      };
      doc.head.appendChild(ls);
    }

    frame();
  } catch (err) {
    root.classList.remove('fx', 'intro-on');   // if any of this trips, drop the motion and show the plain page
    if (window.console) console.warn('scalD motion is off:', err && err.message);
  }
})();
