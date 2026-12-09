/* ============================================================
   اسراء — app shell
   ------------------------------------------------------------
   Adding a page:
     1. add <section class="screen" data-screen="NAME"> in index.html
     2. add { id, screen, label, icon } to NAV below
   Nothing else needs to change. The router, the tab bar and the
   back control pick it up automatically.
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------ nav ------------------------------ */

  var ICONS = {
    heart: '<path d="M16 28.2S3.4 20.4 3.4 11.9C3.4 7.4 6.9 4.2 11 4.2c2.3 0 4.1 1.1 5 2.6.9-1.5 2.7-2.6 5-2.6 4.1 0 7.6 3.2 7.6 7.7 0 8.5-12.6 16.3-12.6 16.3z"/>',
    dot: '<circle cx="16" cy="16" r="8.5"/>'
  };

  var NAV = [
    { id: 'love', screen: 'love', label: '', icon: 'heart' }
  ];

  var tabbar = document.getElementById('tabbar');
  var backBtn = document.getElementById('back');
  var views = document.getElementById('views');

  NAV.forEach(function (item) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'nav-item';
    b.dataset.id = item.id;
    b.dataset.screen = item.screen;
    b.setAttribute('aria-label', item.label || item.id);
    b.innerHTML =
      (item.icon === 'heart' ? '<span class="halo"></span>' : '') +
      '<span class="ico"><svg viewBox="0 0 32 32" aria-hidden="true">' + ICONS[item.icon] + '</svg></span>' +
      (item.label ? '<span class="label">' + item.label + '</span>' : '');
    b.addEventListener('click', function () { navigate(item.screen); });
    tabbar.appendChild(b);
  });

  /* ----------------------------- router ---------------------------- */

  var screens = {};
  Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) {
    screens[s.dataset.screen] = s;
  });

  var current = null;

  var hooks = {
    love: { enter: startLove, leave: stopLove }
  };

  function navigate(route) {
    var hash = '#/' + route;
    if (location.hash === hash) { render(route); return; }
    location.hash = hash;
  }

  function routeFromHash() {
    var r = (location.hash || '').replace(/^#\/?/, '').trim();
    return screens[r] ? r : 'home';
  }

  function render(route) {
    if (route === current) return;
    if (current && hooks[current] && hooks[current].leave) hooks[current].leave();
    Object.keys(screens).forEach(function (k) {
      var on = k === route;
      screens[k].classList.toggle('is-on', on);
      screens[k].setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    Array.prototype.forEach.call(tabbar.children, function (b) {
      b.classList.toggle('is-active', b.dataset.screen === route);
    });
    tabbar.classList.toggle('is-hidden', route !== 'home');
    backBtn.classList.toggle('is-on', route !== 'home');
    current = route;
    if (hooks[route] && hooks[route].enter) hooks[route].enter();
  }

  window.addEventListener('hashchange', function () { render(routeFromHash()); });

  backBtn.addEventListener('click', function () {
    if (history.length > 1) history.back();
    else navigate('home');
  });

  /* ------------------------ canvas helpers ------------------------- */

  var skyCanvas = document.getElementById('sky');
  var fxCanvas = document.getElementById('fx');
  var sctx = skyCanvas.getContext('2d');
  var fctx = fxCanvas.getContext('2d');
  var DPR = Math.min(window.devicePixelRatio || 1, 2);

  var W = 0, H = 0, cx = 0, cy = 0, hw = 0, hh = 0;

  var heartPts = [];
  var rim = [];
  var stars = [];
  var twinkles = [];
  var fg = [];
  var skyBaked = null;
  var glowCv = null;
  var rimCv = null;
  var landedCv = null;
  var landedCtx = null;
  var petalSprites = [];
  var fgSprites = [];
  var photoImg = new Image();
  var photoCv = null;
  var photoReady = false;

  var mode = 'home';
  var loveStart = 0;
  var timers = [];
  var lastT = 0;

  var PARAMS = new URLSearchParams(location.search);
  var JUMP = parseFloat(PARAMS.get('t') || '0') || 0;

  function smoothstep(a, b, x) {
    var t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* ----------------------------- layout ---------------------------- */

  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    hw = Math.min(W * 0.78, H * 0.46);
    hh = hw * 0.86;
    cx = W / 2;
    cy = H * 0.47;

    var root = document.documentElement.style;
    root.setProperty('--heart-w', hw + 'px');
    root.setProperty('--heart-h', hh + 'px');
    root.setProperty('--heart-cy', cy + 'px');
    root.setProperty('--photo-w', (hw * 0.50) + 'px');
    root.setProperty('--photo-h', (hh * 0.80) + 'px');
  }

  /* -------------------------- heart geometry ----------------------- */

  function buildHeartPts(n) {
    var raw = [], i, t, x, y;
    for (i = 0; i < n; i++) {
      t = i / n * Math.PI * 2;
      x = 16 * Math.pow(Math.sin(t), 3);
      y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      raw.push([x, y]);
    }
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    raw.forEach(function (p) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    });
    return raw.map(function (p) {
      return [
        cx + (p[0] - minX) / (maxX - minX) * hw - hw / 2,
        cy + (p[1] - minY) / (maxY - minY) * hh - hh / 2
      ];
    });
  }

  function sampleEven(pts, n) {
    var segs = [], total = 0, i, a, b, d;
    for (i = 0; i < pts.length; i++) {
      a = pts[i]; b = pts[(i + 1) % pts.length];
      d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push(d); total += d;
    }
    var step = total / n, out = [], target = 0, acc = 0;
    for (i = 0; i < pts.length && out.length < n; i++) {
      a = pts[i]; b = pts[(i + 1) % pts.length];
      while (target <= acc + segs[i] && out.length < n) {
        var k = (target - acc) / (segs[i] || 1);
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
        target += step;
      }
      acc += segs[i];
    }
    return out;
  }

  function heartPath() {
    var p = new Path2D();
    heartPts.forEach(function (pt, i) {
      if (i === 0) p.moveTo(pt[0], pt[1]);
      else p.lineTo(pt[0], pt[1]);
    });
    p.closePath();
    return p;
  }

  /* ----------------------------- sprites --------------------------- */

  function makePetalSprite(hue, sat, light) {
    var size = 32;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,250,255,1)');
    grd.addColorStop(0.32, 'hsla(' + hue + ',' + sat + '%,' + light + '%,0.96)');
    grd.addColorStop(0.62, 'hsla(' + hue + ',' + sat + '%,' + (light - 12) + '%,0.55)');
    grd.addColorStop(1, 'hsla(' + hue + ',' + sat + '%,' + (light - 20) + '%,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(size / 2, size / 2, size / 2 - 1, (size / 2 - 1) * 0.62, 0, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function makeFgSprite(hue) {
    var size = 192;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    g.filter = 'blur(22px)';
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'hsla(' + hue + ',90%,72%,0.95)');
    grd.addColorStop(0.45, 'hsla(' + hue + ',85%,58%,0.55)');
    grd.addColorStop(1, 'hsla(' + hue + ',80%,45%,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(size / 2, size / 2, size / 2 - 6, (size / 2 - 6) * 0.66, 0, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function buildSprites() {
    petalSprites = [
      makePetalSprite(272, 100, 84),
      makePetalSprite(282, 100, 80),
      makePetalSprite(292, 96, 76),
      makePetalSprite(300, 90, 82),
      makePetalSprite(262, 100, 88),
      makePetalSprite(318, 88, 78),
      makePetalSprite(285, 40, 97)
    ];
    fgSprites = [
      makeFgSprite(288), makeFgSprite(302), makeFgSprite(276), makeFgSprite(318)
    ];
  }

  /* ------------------------------- sky ----------------------------- */

  function bakeSky() {
    skyBaked = document.createElement('canvas');
    skyBaked.width = Math.max(1, Math.round(W * DPR));
    skyBaked.height = Math.max(1, Math.round(H * DPR));
    var g = skyBaked.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    var grd = g.createRadialGradient(W * 0.5, H * 0.04, 0, W * 0.5, H * 0.04, H * 0.85);
    grd.addColorStop(0, 'rgba(52,14,94,0.24)');
    grd.addColorStop(0.4, 'rgba(20,5,38,0.15)');
    grd.addColorStop(1, 'rgba(5,0,11,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);

    grd = g.createRadialGradient(W * 0.5, H * 1.06, 0, W * 0.5, H * 1.06, H * 0.55);
    grd.addColorStop(0, 'rgba(38,8,70,0.18)');
    grd.addColorStop(1, 'rgba(5,0,11,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);

    stars = [];
    var count = Math.round(W * H / 3200);
    for (var i = 0; i < count; i++) {
      var s = {
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.35 + Math.random() * 1.15,
        a: 0.10 + Math.random() * 0.55
      };
      stars.push(s);
      g.globalAlpha = s.a;
      g.fillStyle = Math.random() < 0.18 ? '#e8d5ff' : '#ffffff';
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    twinkles = stars.filter(function () { return Math.random() < 0.13; }).slice(0, 34).map(function (s) {
      return { x: s.x, y: s.y, r: s.r + 0.35, ph: Math.random() * 6.28, sp: 0.7 + Math.random() * 1.6 };
    });
  }

  /* ---------------------------- foreground ------------------------- */

  function buildForeground() {
    fg = [];
    var n = 6;
    for (var i = 0; i < n; i++) {
      fg.push({
        x: Math.random() * W,
        y: Math.random() * H,
        s: 60 + Math.random() * 120,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.16,
        vy: -(6 + Math.random() * 20),
        vx: (Math.random() - 0.5) * 14,
        ph: Math.random() * 6.28,
        sp: 0.18 + Math.random() * 0.3,
        a: 0.07 + Math.random() * 0.12,
        sprite: fgSprites[i % fgSprites.length]
      });
    }
  }

  /* ------------------------------- rim ----------------------------- */

  function buildRim() {
    var pts = sampleEven(heartPts, 430);
    rim = pts.map(function (p) {
      var ang = Math.atan2(p[1] - cy, p[0] - cx);
      var startR = Math.max(W, H) * (0.62 + Math.random() * 0.6);
      var sa = ang + (Math.random() - 0.5) * 2.0;
      var sx = cx + Math.cos(sa) * startR;
      var sy = cy + Math.sin(sa) * startR;
      var dx = p[0] - sx, dy = p[1] - sy;
      var L = Math.max(1, Math.hypot(dx, dy));
      var bend = (Math.random() * 0.7 + 0.28) * (Math.random() < 0.5 ? -1 : 1);
      return {
        x: p[0] + (Math.random() - 0.5) * 3,
        y: p[1] + (Math.random() - 0.5) * 3,
        sx: sx, sy: sy,
        ctrlX: (sx + p[0]) / 2 + (-dy / L) * bend * L * 0.42,
        ctrlY: (sy + p[1]) / 2 + (dx / L) * bend * L * 0.42,
        size: 5.4 + Math.random() * 5.6,
        rot: Math.random() * Math.PI,
        sprite: petalSprites[(Math.random() * petalSprites.length) | 0],
        delay: 0.30 + Math.random() * 1.55,
        dur: 0.95 + Math.random() * 0.65,
        done: false
      };
    });
  }

  /* ------------------------------ photo ---------------------------- */

  function buildPhoto() {
    if (!photoImg.naturalWidth) return;
    var ph = Math.round(hh * 0.74);
    var pw = Math.round(ph * 0.62);
    var c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(pw * DPR));
    c.height = Math.max(2, Math.round(ph * DPR));
    var g = c.getContext('2d');

    var ir = photoImg.naturalWidth / photoImg.naturalHeight;
    var br = pw / ph;
    var sw, sh, sx, sy;
    if (ir > br) { sh = photoImg.naturalHeight; sw = sh * br; sx = (photoImg.naturalWidth - sw) / 2; sy = 0; }
    else { sw = photoImg.naturalWidth; sh = sw / br; sx = 0; sy = (photoImg.naturalHeight - sh) * 0.12; }
    g.drawImage(photoImg, sx, sy, sw, sh, 0, 0, c.width, c.height);

    // feather all four edges into the violet: elliptical smoothstep alpha, so
    // no straight edge or corner shows anywhere
    var cw = c.width, ch = c.height;
    var id = g.getImageData(0, 0, cw, ch), px = id.data;
    var pcx = cw / 2, pcy = ch / 2, prx = cw / 2, pry = ch / 2;
    var R0 = 0.40, R1 = 0.99, span = R1 - R0;
    var ax = new Float32Array(cw);
    for (var xi = 0; xi < cw; xi++) {
      var dxn = (xi + 0.5 - pcx) / prx;
      ax[xi] = dxn * dxn;
    }
    for (var yi = 0; yi < ch; yi++) {
      var dyn = (yi + 0.5 - pcy) / pry, dyn2 = dyn * dyn, row = yi * cw * 4;
      for (var xj = 0; xj < cw; xj++) {
        var r = Math.sqrt(ax[xj] + dyn2);
        var a = 1;
        if (r >= R1) a = 0;
        else if (r > R0) { var t = (R1 - r) / span; a = t * t * (3 - 2 * t); }
        if (a !== 1) px[row + xj * 4 + 3] = px[row + xj * 4 + 3] * a;
      }
    }
    g.putImageData(id, 0, 0);

    c.pw = pw; c.ph = ph;
    photoCv = c;
  }

  photoImg.onload = function () { photoReady = true; try { buildPhoto(); } catch (e) { window.__err = 'buildPhoto: ' + e.message; } };
  photoImg.onerror = function () { window.__err = 'photo failed'; };
  photoImg.src = './photo.jpg';

  /* ------------------------------ glow ----------------------------- */

  function renderGlow() {
    glowCv = document.createElement('canvas');
    glowCv.width = Math.max(1, Math.round(W * DPR));
    glowCv.height = Math.max(1, Math.round(H * DPR));
    var g = glowCv.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    var path = heartPath();
    rimCv = document.createElement('canvas');
    rimCv.width = glowCv.width;
    rimCv.height = glowCv.height;

    // interior: dim violet that falls off toward the rim
    var inner = g.createRadialGradient(cx, cy - hh * 0.08, 0, cx, cy, hw * 0.62);
    inner.addColorStop(0, 'rgba(132,52,206,0.34)');
    inner.addColorStop(0.55, 'rgba(96,32,164,0.20)');
    inner.addColorStop(1, 'rgba(60,14,110,0.06)');
    g.fillStyle = inner;
    g.fill(path);

    // rim bloom lives on its own layer so it can sit above the photo
    var tmp = document.createElement('canvas');
    tmp.width = rimCv.width; tmp.height = rimCv.height;
    var t = tmp.getContext('2d');
    t.setTransform(DPR, 0, 0, DPR, 0, 0);
    t.globalCompositeOperation = 'lighter';
    t.lineJoin = 'round';
    t.lineCap = 'round';
    var layers = [
      [hw * 0.26, 0.05],
      [hw * 0.17, 0.06],
      [hw * 0.10, 0.08],
      [hw * 0.055, 0.12],
      [hw * 0.028, 0.2],
      [hw * 0.012, 0.4]
    ];
    layers.forEach(function (l) {
      t.strokeStyle = 'rgba(196,126,255,' + l[1] + ')';
      t.lineWidth = l[0];
      t.stroke(path);
    });

    var r = rimCv.getContext('2d');
    r.setTransform(DPR, 0, 0, DPR, 0, 0);
    r.filter = 'blur(' + Math.max(3, Math.round(hw * 0.022)) + 'px)';
    r.drawImage(tmp, 0, 0, W, H);
    r.filter = 'none';
    r.strokeStyle = 'rgba(232,196,255,0.5)';
    r.lineWidth = Math.max(1.2, hw * 0.007);
    r.lineJoin = 'round';
    r.stroke(path);
  }

  function resetLanded() {
    landedCv = document.createElement('canvas');
    landedCv.width = Math.max(1, Math.round(W * DPR));
    landedCv.height = Math.max(1, Math.round(H * DPR));
    landedCtx = landedCv.getContext('2d');
    landedCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    rim.forEach(function (d) { d.done = false; });
  }

  function stampLanded(d) {
    landedCtx.save();
    landedCtx.translate(d.x, d.y);
    landedCtx.rotate(d.rot);
    landedCtx.drawImage(d.sprite, -d.size / 2, -d.size / 2, d.size, d.size);
    landedCtx.restore();
  }

  /* ------------------------------ frame ---------------------------- */

  function bez(a, b, c, t) {
    var mt = 1 - t;
    return mt * mt * a + 2 * mt * t * b + t * t * c;
  }

  function drawSky(now) {
    sctx.clearRect(0, 0, W, H);
    if (skyBaked) sctx.drawImage(skyBaked, 0, 0, W, H);
    for (var i = 0; i < twinkles.length; i++) {
      var t = twinkles[i];
      var a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(now * 0.001 * t.sp + t.ph));
      sctx.globalAlpha = a;
      sctx.fillStyle = '#f4e6ff';
      sctx.beginPath();
      sctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
  }

  function drawLove(e) {
    // core glow while the petals are still flying in
    if (e < 4.0) {
      var a = smoothstep(0.15, 1.0, e) * (1 - smoothstep(2.3, 3.9, e));
      if (a > 0.002) {
        var r = hw * (0.52 + 0.05 * Math.sin(e * 5.2));
        var g = fctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(206,132,255,' + (0.55 * a).toFixed(3) + ')');
        g.addColorStop(0.34, 'rgba(156,62,244,' + (0.3 * a).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(110,24,190,0)');
        fctx.fillStyle = g;
        fctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }

    // heart interior, then the photo, then the rim bloom over both
    var ga = smoothstep(2.1, 3.3, e);
    var breathe = 1 + 0.012 * Math.sin(e * 1.5);
    if (ga > 0.002) {
      fctx.save();
      fctx.translate(cx, cy);
      fctx.scale(breathe, breathe);
      fctx.translate(-cx, -cy);
      fctx.globalAlpha = ga * (0.9 + 0.1 * Math.sin(e * 1.5 + 0.6));
      fctx.drawImage(glowCv, 0, 0, W, H);
      fctx.restore();
      fctx.globalAlpha = 1;
    }

    // the two of them, inside the heart
    var pa = smoothstep(3.3, 4.6, e);
    if (pa > 0.003 && photoCv) {
      var psc = 1 + (1 - pa) * 0.06;
      var pwd = photoCv.pw * psc, phd = photoCv.ph * psc;
      fctx.globalAlpha = pa;
      fctx.drawImage(photoCv, cx - pwd / 2, cy + hh * 0.01 - phd / 2, pwd, phd);
      fctx.globalAlpha = 1;
    }

    if (ga > 0.002 && rimCv) {
      fctx.save();
      fctx.translate(cx, cy);
      fctx.scale(breathe, breathe);
      fctx.translate(-cx, -cy);
      fctx.globalAlpha = ga * (0.92 + 0.08 * Math.sin(e * 1.5 + 0.6));
      fctx.drawImage(rimCv, 0, 0, W, H);
      fctx.restore();
      fctx.globalAlpha = 1;
    }

    // flying petals with trails, then the baked landed rim
    var landedAlpha = 1;
    for (var i = 0; i < rim.length; i++) {
      var d = rim[i];
      var p = (e - d.delay) / d.dur;
      if (p <= 0) continue;
      if (p >= 1) {
        if (!d.done) { d.done = true; stampLanded(d); }
        continue;
      }
      var k = 1 - Math.pow(1 - p, 2.3);
      var x = bez(d.sx, d.ctrlX, d.x, k);
      var y = bez(d.sy, d.ctrlY, d.y, k);

      for (var g2 = 3; g2 >= 1; g2--) {
        var kk = Math.max(0, k - g2 * 0.045);
        var gx = bez(d.sx, d.ctrlX, d.x, kk);
        var gy = bez(d.sy, d.ctrlY, d.y, kk);
        fctx.globalAlpha = 0.30 / g2;
        var gs = d.size * (1 - g2 * 0.12);
        fctx.save();
        fctx.translate(gx, gy);
        fctx.rotate(d.rot);
        fctx.drawImage(d.sprite, -gs / 2, -gs / 2, gs, gs);
        fctx.restore();
      }

      fctx.globalAlpha = 1;
      fctx.save();
      fctx.translate(x, y);
      fctx.rotate(d.rot);
      fctx.drawImage(d.sprite, -d.size / 2, -d.size / 2, d.size, d.size);
      fctx.restore();
    }
    fctx.globalAlpha = 1;

    if (landedAlpha > 0) {
      fctx.save();
      fctx.translate(cx, cy);
      fctx.scale(breathe, breathe);
      fctx.translate(-cx, -cy);
      fctx.drawImage(landedCv, 0, 0, W, H);
      fctx.restore();
    }
  }

  function drawForeground(dt, now) {
    for (var i = 0; i < fg.length; i++) {
      var f = fg[i];
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(now * 0.0005 + f.ph) * 8) * dt;
      f.rot += f.vr * dt;
      if (f.y < -f.s) { f.y = H + f.s; f.x = Math.random() * W; }
      if (f.x < -f.s) f.x = W + f.s;
      if (f.x > W + f.s) f.x = -f.s;

      var keep = 1;
      if (mode === 'love') {
        var nd = Math.hypot((f.x - cx) / (hw * 0.5), (f.y - cy) / (hh * 0.5));
        keep = nd < 1 ? smoothstep(0.62, 1.0, nd) : 1;
      }
      if (keep <= 0.01) continue;

      fctx.globalAlpha = f.a * keep;
      fctx.save();
      fctx.translate(f.x, f.y);
      fctx.rotate(f.rot);
      fctx.drawImage(f.sprite, -f.s / 2, -f.s / 2, f.s, f.s);
      fctx.restore();
    }
    fctx.globalAlpha = 1;
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;

    drawSky(now);

    fctx.clearRect(0, 0, W, H);

    if (mode === 'love') {
      var e = (now - loveStart) / 1000;
      if (e < 0) e = 0;
      drawLove(e);
    }
    drawForeground(dt, now);

    if (PARAMS.get('debug') === '1') {
      fctx.textAlign = 'left';
      fctx.font = 'bold 15px monospace';
      fctx.fillStyle = '#39ff6a';
      fctx.fillText('W' + W + ' H' + H + ' dpr' + DPR + ' hw' + Math.round(hw) + ' hh' + Math.round(hh) + ' cy' + Math.round(cy), 8, 22);
      fctx.fillText('canvas ' + fxCanvas.width + 'x' + fxCanvas.height, 8, 40);
    }

    requestAnimationFrame(frame);
  }

  /* --------------------------- love screen ------------------------- */

  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }

  function startLove() {
    mode = 'love';
    resetLanded();
    loveStart = performance.now() - JUMP * 1000;
    lastT = 0;

    var lines = document.querySelector('.lines');
    var beat = document.getElementById('beatWrap');

    lines.classList.remove('is-on');
    beat.classList.remove('is-on');

    // heartbeat path length drives the draw-in
    var path = document.getElementById('beatPath');
    try {
      beat.style.setProperty('--len', path.getTotalLength());
    } catch (err) { /* not measurable yet */ }

    if (JUMP > 0) {
      // test/screenshot mode: land on the settled state instead of replaying it
      document.documentElement.classList.add('test-still');
      lines.classList.add('is-on');
      beat.classList.add('is-on');
      beat.style.setProperty('--len', '0');
      backBtn.classList.remove('is-late');
      backBtn.classList.add('is-on');
      return;
    }

    backBtn.classList.add('is-late');

    later(1350, function () { lines.classList.add('is-on'); });
    later(2900, function () { beat.classList.add('is-on'); });
  }

  function stopLove() {
    timers.forEach(clearTimeout);
    timers = [];
    mode = 'home';
    backBtn.classList.remove('is-late');
    document.querySelector('.lines').classList.remove('is-on');
    document.getElementById('beatWrap').classList.remove('is-on');
    document.documentElement.classList.remove('test-still');
  }

  /* ----------------------------- boot ------------------------------ */

  function resizeAll() {
    W = window.innerWidth;
    H = window.innerHeight;
    [skyCanvas, fxCanvas].forEach(function (c) {
      c.width = Math.max(1, Math.round(W * DPR));
      c.height = Math.max(1, Math.round(H * DPR));
    });
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    layout();
    heartPts = buildHeartPts(720);
    buildSprites();
    bakeSky();
    buildRim();
    buildForeground();
    renderGlow();
    resetLanded();
    if (photoReady) buildPhoto();
  }

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var wasLove = mode === 'love';
      var e = wasLove ? (performance.now() - loveStart) / 1000 : 0;
      resizeAll();
      if (wasLove) { loveStart = performance.now() - e * 1000; }
    }, 180);
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) lastT = 0;
  });

  resizeAll();
  requestAnimationFrame(frame);
  render(routeFromHash());

  if (PARAMS.get('open') === '1') navigate('love');

  window.addEventListener('error', function (ev) { window.__err = String(ev.message); });

  if (PARAMS.get('debug') === '1') {
    setTimeout(function () {
      var cs = getComputedStyle(document.getElementById('beatWrap'));
      var small = document.querySelector('.line.small');
      var bp = document.getElementById('beatPath');
      var bcs = getComputedStyle(bp);
      var out = {
        vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
        hw: Math.round(hw), hh: Math.round(hh), cy: Math.round(cy),
        brand: (function () { var b = document.querySelector('.brand').getBoundingClientRect(); return Math.round(b.top) + ',' + Math.round(b.left) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height); })(),
        photo: photoCv ? photoCv.pw + 'x' + photoCv.ph : 'none',
        mask: (cs.maskImage || cs.webkitMaskImage || '').slice(0, 80),
        maskSize: cs.maskSize,
        photoOpacity: cs.opacity,
        smallOpacity: getComputedStyle(small).opacity,
        smallText: small.textContent,
        beatDash: bcs.strokeDasharray + ' off ' + bcs.strokeDashoffset,
        beatWrap: getComputedStyle(document.getElementById('beatWrap')).opacity,
        err: window.__err || null,
        hash: location.hash,
        loveClass: document.querySelector('[data-screen=love]').className,
        photoClass: photoReady ? 'ready' : 'not-ready',
        mode: mode,
        jump: JUMP,
        now: Math.round(performance.now()),
        loveElapsed: mode === 'love' ? Math.round((performance.now() - loveStart) / 100) / 10 : null
      };
      var pre = document.createElement('pre');
      pre.id = 'dbg';
      pre.textContent = 'DBG ' + JSON.stringify(out);
      pre.style.cssText = 'position:fixed;z-index:99;top:0;left:0;background:#000;color:#0f0;font-size:10px';
      document.body.appendChild(pre);
    }, 3000);
  }

  // service worker (installable app + offline shell)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
