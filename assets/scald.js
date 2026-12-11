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

  /* ---------- 01 the scene: a live 3D flight. Above the clouds at night, down through them, along an avenue
     to one tower, through its lit window, then a turn inside the dark office to look back out. The headline is there. ---------- */
  var scene = $('.scene'), stage = $('#stage'), city = $('#city'), room = $('#room'), heroIn = $('#hero-in'), hint = $('#hint');
  var gl = $('#gl'), skyLine = $('#sky-line'), dip = $('#dip');
  var heroShown = false, onHeroShow = [];
  var showHero = function () { if (heroShown) return; heroShown = true; heroIn.classList.add('show'); onHeroShow.forEach(function (fn) { fn(); }); };
  if (scene && gl) (function () {
    var portrait = function () { return innerWidth / innerHeight < .8; };
    var p = 0, pS = 0, inView = true, sillY = 0, refl = $('#refl'), scrim = $('.scrim', stage), flight = null, src = gl;
    var set = function (el, o, tf) {
      if (!el) return;
      el.style.opacity = o.toFixed(3);
      if (tf !== undefined) el.style.transform = tf;
      el.style.visibility = o < .002 ? 'hidden' : '';
    };
    var aim = function () {                   // where the floor line of the drawn room is on screen
      var svg = $(portrait() ? '.room-p' : '.room-l', room), sl = svg && $('.sill', svg); if (!sl) return;
      var t = room.style.transform; room.style.transform = 'none';
      sillY = sl.getBoundingClientRect().top - stage.getBoundingClientRect().top;
      room.style.transform = t;
    };
    var drawRefl = function () {             // the polished floor mirrors the view through the glass
      if (!refl || !sillY || !src.width) return;
      var W = stage.clientWidth, H = stage.clientHeight;
      if (refl.width !== src.width || refl.height !== src.height) { refl.width = src.width; refl.height = src.height; }
      var x = refl.getContext('2d'), k = src.width / W;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, refl.width, refl.height);
      x.setTransform(k, 0, 0, k, 0, 0);
      x.save(); x.beginPath(); x.rect(0, sillY, W, H - sillY); x.clip();
      x.translate(0, 2 * sillY); x.scale(1, -1); x.drawImage(src, 0, 0, W, H); x.restore();
      x.globalCompositeOperation = 'destination-out';
      var g = x.createLinearGradient(0, sillY, 0, H); g.addColorStop(0, 'rgba(0,0,0,.15)'); g.addColorStop(.55, 'rgba(0,0,0,.85)'); g.addColorStop(1, '#000');
      x.fillStyle = g; x.fillRect(0, sillY, W, H - sillY);
    };
    /* the end state: inside, the drawn office frames the view and the headline is up */
    var IN = .86;                             // the scroll point where the camera passes through the glass
    var frame = function (q) {
      var r = q >= IN ? smooth(IN, IN + .05, q) : 0;
      set(dip, q < IN ? smooth(IN - .05, IN - .004, q) : 1 - smooth(IN + .005, IN + .06, q));
      set(room, r, 'scale(' + (1.03 - .03 * r).toFixed(4) + ')');
      if (scrim) scrim.style.opacity = r.toFixed(3);
      if (q >= IN) showHero(); else if (q < IN - .02 && heroShown) { heroShown = false; heroIn.classList.remove('show'); }
      var o = smooth(.03, .12, q);
      set(skyLine, 1 - o, 'translate3d(0,calc(-50% - ' + (60 * o).toFixed(1) + 'px),0)');
      if (hint) hint.style.opacity = (1 - smooth(0, .04, q)).toFixed(3);
    };
    /* if 3D is not available, fall back to a still photo of the city behind the drawn office */
    var fallback = function () {
      stage.classList.add('nogl'); src = city;
      var seq = new Seq('assets/scene/city-' + (portrait() ? 'm' : 'd') + '/', 1, function () { paint(city, seq, 0, { ax: .5, ay: .5 }); aim(); drawRefl(); });
      set(room, 1, 'none'); if (scrim) scrim.style.opacity = 1; set(skyLine, 0); if (hint) hint.style.opacity = 0; showHero();
    };
    var measure = function () {
      var r = scene.getBoundingClientRect(), span = scene.offsetHeight - innerHeight;
      p = clamp(-r.top / (span || 1), 0, 1);
      inView = r.bottom > 0;
    };
    aim();
    addEventListener('resize', function () { aim(); if (flight) { flight.resize(); if (!animate) { flight.inside(0); drawRefl(); } } });
    if (!animate) { set(room, 1, 'none'); if (scrim) scrim.style.opacity = 1; showHero(); }
    else { jobs.push(measure); frame(0); }
    import(new URL('assets/flight.js', document.baseURI).href).then(function (m) {
      flight = m.createFlight(gl, { small: portrait() || matchMedia('(pointer: coarse)').matches });
      stage.classList.add('gl-on');
      if (!animate) { flight.inside(0); drawRefl(); return; }
      measure(); pS = p;
      (function loop(now) {
        requestAnimationFrame(loop);
        if (!inView) return;
        pS += (p - pS) * .12; if (Math.abs(p - pS) < .0002) pS = p;   // the camera eases after your scroll
        if (pS < IN) flight.render(pS / IN, now); else { flight.inside(now); drawRefl(); }
        frame(pS);
      })(performance.now());
    }).catch(function (e) { if (window.console) console.warn('3D flight unavailable', e); fallback(); });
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
    frame();
    return;
  }

  try {
    var go = function () { root.classList.add('go'); };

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
        var lenis = new window.Lenis({ lerp: .11, autoRaf: true });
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
