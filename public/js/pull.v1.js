/* pull.v1.js — "the pull".
   The next best thing to press reaches for your cursor, and the closer you
   get the stronger the connection. Three versions, so it changes down the page:
     arc   plasma arcs that jump from the button to the cursor (like a plasma ball
           finding a fingertip). Inside the button the charge crawls round its edge.
     web   dark, glossy strands that stretch out, stick to the cursor and pull.
     heat  no strands: the button warms up, from cool mist to mint to white-hot.
   A button picks its version from the KINDS list below, or from data-pull="arc|web|heat|off".
   Only one arc or web connection at a time (the nearest), so the page never looks busy.
   Mouse only: off on touch screens and when the visitor asks for reduced motion.
   One canvas, drawn only while the cursor is in range. No library. */
(function () {
  'use strict';
  if (window.__dzPull) return; window.__dzPull = true;
  var mm = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  if (!mm('(hover: hover) and (pointer: fine)') || mm('(prefers-reduced-motion: reduce)')) return;

  /* first match wins */
  var KINDS = [
    ['web', '.ss__key--lit, .ss__cta .btn--primary, .cta .btn--primary, .sv-cta__box .btn--primary, .ind-cta__box .btn--primary, .blog-cta .btn--primary, .pricing-cta .btn--primary'],
    ['heat', '.hz-chip, .pq__opt, .pq__next, .pricing-card .btn, .activate__card .btn, .compare__cta-cell .btn, .dzg__act--primary'],
    ['arc', '.btn--primary, .nav__cta']
  ];
  var ALL = '[data-pull],' + KINDS.map(function (k) { return k[1]; }).join(',');
  var REACH = { arc: 250, web: 270, heat: 190 };

  var px = -9999, py = -9999, lastMove = 0, running = false, dirty = true, lastScan = -1e9;
  var targets = [], heated = [], cur = null, fired = {};
  var canvas = null, ctx = null, W = 0, H = 0, dpr = 1;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }
  function isLight(el) { return document.documentElement.getAttribute('data-theme') === 'light' && !(el && el.closest && el.closest('.footer')); }
  function kindOf(el) {
    var d = el.getAttribute('data-pull');
    if (d) return d;
    for (var i = 0; i < KINDS.length; i++) if (el.matches(KINDS[i][1])) return KINDS[i][0];
    return '';
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:1002';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    size();
  }
  function size() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---------- what can pull, and where it is ---------- */
  function scan(now) {
    lastScan = now;
    var list = document.querySelectorAll(ALL), chipPicked = !!document.querySelector('.hz-chip[aria-pressed="true"]');
    targets = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      var kind = kindOf(el);
      if (!REACH[kind]) continue;
      if (chipPicked && el.classList.contains('hz-chip')) continue;   /* they have chosen: the chips stop calling */
      targets.push({ el: el, kind: kind, r: null, ok: false, p: 0, d: 1e9 });
    }
    measure();
  }
  function measure() {
    dirty = false;
    var vw = window.innerWidth, vh = window.innerHeight;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i], b = t.el.getBoundingClientRect(), ox = t.el._plx || 0, oy = t.el._ply || 0;
      t.ok = false;
      if (b.width < 8 || b.height < 8 || b.bottom < 0 || b.top > vh || b.right < 0 || b.left > vw) continue;
      t.r = { l: b.left - ox, t: b.top - oy, r: b.right - ox, b: b.bottom - oy, w: b.width, h: b.height };
      if (t.el.checkVisibility && !t.el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      var hit = document.elementFromPoint(clamp((t.r.l + t.r.r) / 2, 1, vw - 1), clamp((t.r.t + t.r.b) / 2, 1, vh - 1));
      t.ok = !!hit && (hit === t.el || t.el.contains(hit));   /* nothing sitting on top of it */
    }
  }
  function find(el) { for (var i = 0; i < targets.length; i++) if (targets[i].el === el) return targets[i]; return null; }

  /* ---------- heat: the button itself warms up ---------- */
  function heatRGB(v, light) {
    var a = [106, 170, 207], b = light ? [40, 196, 176] : [78, 216, 194], c = light ? [14, 150, 158] : [255, 255, 255];
    var k = v < 0.55 ? v / 0.55 : (v - 0.55) / 0.45, from = v < 0.55 ? a : b, to = v < 0.55 ? b : c;
    return Math.round(from[0] + (to[0] - from[0]) * k) + ',' + Math.round(from[1] + (to[1] - from[1]) * k) + ',' + Math.round(from[2] + (to[2] - from[2]) * k);
  }
  function setHeat(el, v) {
    v = Math.round(clamp(v, 0, 1) * 40) / 40;
    if (el._heat === v) return;
    el._heat = v;
    if (v <= 0) { el.removeAttribute('data-pull-live'); el.style.removeProperty('--heat'); el.style.removeProperty('--heat-rgb'); return; }
    el.setAttribute('data-pull-live', '');
    el.style.setProperty('--heat', String(v));
    el.style.setProperty('--heat-rgb', heatRGB(v, isLight(el)));
  }
  function nudge(el, x, y) {   /* the button leans a few pixels toward the cursor */
    el._plx = (el._plx || 0) + (x - (el._plx || 0)) * 0.2;
    el._ply = (el._ply || 0) + (y - (el._ply || 0)) * 0.2;
    if (Math.abs(el._plx) < 0.05 && Math.abs(el._ply) < 0.05) { el._plx = el._ply = 0; el.style.translate = ''; }
    else el.style.translate = el._plx.toFixed(2) + 'px ' + el._ply.toFixed(2) + 'px';
  }
  function letGo(c) { c.t.el._plx = c.t.el._ply = 0; c.t.el.style.translate = ''; }

  /* ---------- drawing ---------- */
  function nearest(r, x, y) { return [clamp(x, r.l, r.r), clamp(y, r.t, r.b)]; }

  function boltPath(x0, y0, x1, y1, seed, time, amp) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len;
    var n = Math.max(4, Math.round(len / 13)), pts = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, env = Math.sin(Math.PI * t);
      var hold = Math.floor(time * 16);   /* the kinks hold for a moment, then snap somewhere new */
      var off = env * amp * (0.5 * Math.sin(t * 6 + time * 7 + seed) + 0.22 * Math.sin(t * 15 - time * 11 + seed * 2.3) + 0.9 * (frac(Math.sin(seed * 13.7 + i * 78.233 + hold * 37.719) * 43758.5453) - 0.5));
      pts.push([x0 + dx * t + nx * off, y0 + dy * t + ny * off]);
    }
    return pts;
  }
  function strokePts(pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  function electric(pts, a, light, thin) {
    /* three passes: a wide soft glow, the body of the arc, a hot thread down the middle */
    var k = thin ? 0.6 : 1;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(' + (light ? '40,190,180' : '106,190,230') + ',' + a + ')'; ctx.shadowBlur = 20 * k;
    ctx.strokeStyle = 'rgba(' + (light ? '78,216,194' : '106,190,230') + ',' + ((light ? 0.62 : 0.5) * a) + ')'; ctx.lineWidth = 5.5 * k;
    strokePts(pts);
    ctx.shadowBlur = 6 * k;
    ctx.strokeStyle = 'rgba(' + (light ? '24,104,188' : '196,238,250') + ',' + (0.95 * a) + ')'; ctx.lineWidth = (light ? 2 : 2.1) * k;
    strokePts(pts);
    ctx.shadowBlur = 0;
    if (!light) { ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'; ctx.lineWidth = 0.8 * k; strokePts(pts); }
  }
  function glowDot(x, y, rad, a, light) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.95 * a) + ')');
    g.addColorStop(0.3, 'rgba(' + (light ? '60,180,210' : '160,224,244') + ',' + (0.6 * a) + ')');
    g.addColorStop(1, 'rgba(78,216,194,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.2832); ctx.fill();
  }
  /* points round a rounded rectangle, each with its outward normal */
  function ringPts(r, rad, pad, step) {
    var pts = [], l = r.l - pad, t = r.t - pad, rr = r.r + pad, b = r.b + pad, R = Math.min(rad + pad, (rr - l) / 2, (b - t) / 2), v, a, da = R > 1 ? step / R : 9;
    for (v = l + R; v < rr - R; v += step) pts.push([v, t, 0, -1]);
    for (a = -1.5708; a < 0; a += da) pts.push([rr - R + Math.cos(a) * R, t + R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    for (v = t + R; v < b - R; v += step) pts.push([rr, v, 1, 0]);
    for (a = 0; a < 1.5708; a += da) pts.push([rr - R + Math.cos(a) * R, b - R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    for (v = rr - R; v > l + R; v -= step) pts.push([v, b, 0, 1]);
    for (a = 1.5708; a < 3.1416; a += da) pts.push([l + R + Math.cos(a) * R, b - R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    for (v = b - R; v > t + R; v -= step) pts.push([l, v, -1, 0]);
    for (a = 3.1416; a < 4.7124; a += da) pts.push([l + R + Math.cos(a) * R, t + R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    return pts;
  }

  function nearIdx(ring, x, y) {
    var best = 0, bd = 1e12;
    for (var i = 0; i < ring.length; i++) { var d = (ring[i][0] - x) * (ring[i][0] - x) + (ring[i][1] - y) * (ring[i][1] - y); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function ringAt(ring, i) { var m = ring.length; return ring[((i % m) + m) % m]; }

  function drawArc(c, now) {
    var r = c.t.r, light = isLight(c.t.el), p = c.t.p, f = c.f, a = clamp(f * 1.6, 0, 1) * (0.5 + 0.5 * p), time = now / 1000, k, i;
    if (c.t.d === 0) {   /* touching: the charge runs round the edge of the button */
      var ring = ringPts(r, c.rad, 4, 7), m = ring.length;
      if (m < 8) return;
      for (k = 0; k < 3; k++) {
        var s = c.sparks[k] || (c.sparks[k] = { at: 0, until: 0 });
        if (now > s.until) { s.at = Math.floor(Math.random() * m); s.until = now + 90 + Math.random() * 150; }
        var span = Math.round(m * 0.2), pts = [];
        for (i = 0; i <= span; i++) {
          var q = ring[(s.at + i) % m], env = Math.sin(Math.PI * i / span), j = Math.random() * 3.5 * env + (Math.random() < 0.1 ? Math.random() * 10 * env : 0);
          pts.push([q[0] + q[2] * j, q[1] + q[3] * j]);
        }
        electric(pts, a * 0.9, light, true);
      }
      return;
    }
    var o = nearest(r, px, py), dx = px - o[0], dy = py - o[1], len = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / len, uy = dy / len, vx = -uy, vy = ux;
    var n = 2 + Math.round(p * 3), edge = ringPts(r, c.rad, 0, 5), ei = edge.length > 8 ? nearIdx(edge, px, py) : -1;
    for (k = 0; k < n; k++) {
      var b = c.bolts[k] || (c.bolts[k] = { seed: Math.random() * 100, until: 0 });
      if (now > b.until) { b.seed = Math.random() * 100; b.until = now + 80 + Math.random() * 160; }
      var off = (k - (n - 1) / 2) * 20, st = ei < 0 ? nearest(r, o[0] + vx * off, o[1] + vy * off) : ringAt(edge, ei + Math.round(off / 5));
      var ex = st[0] + (px - st[0]) * f, ey = st[1] + (py - st[1]) * f;
      if (f < 0.97) { ex += (1 - f) * 16 * Math.sin(time * 5 + k * 2.1 + b.seed); ey += (1 - f) * 16 * Math.cos(time * 4.3 + k + b.seed); }
      var bl = Math.sqrt((ex - st[0]) * (ex - st[0]) + (ey - st[1]) * (ey - st[1]));
      if (bl < 6) continue;
      var path = boltPath(st[0], st[1], ex, ey, b.seed, time, Math.min(26, bl * 0.2));
      electric(path, a * (k === Math.floor((n - 1) / 2) ? 1 : 0.7), light, false);
      if (frac(b.seed * 7.31) > 0.3 && bl > 50) {   /* a fork that reaches for nothing and dies */
        var at = path[Math.round(path.length * (0.35 + 0.3 * frac(b.seed * 3.17)))], ang = (frac(b.seed * 1.93) > 0.5 ? 1 : -1) * (0.5 + 0.4 * frac(b.seed * 5.7));
        var fl = bl * (0.22 + 0.26 * frac(b.seed * 2.41)), ca = Math.cos(ang), sa = Math.sin(ang);
        electric(boltPath(at[0], at[1], at[0] + (ux * ca - uy * sa) * fl, at[1] + (ux * sa + uy * ca) * fl, b.seed + 9, time, 5), a * 0.6, light, true);
      }
      glowDot(st[0], st[1], 9, a * 0.8, light);
    }
    if (f > 0.9) glowDot(px, py, 14 + p * 12, a, light);
  }

  function quad(a, b, c, t) { var u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; }
  function drawWeb(c, now) {
    var r = c.t.r, light = isLight(c.t.el), p = c.t.p, f = c.f, a = clamp(f * 1.8, 0, 1), k, i;
    var o = nearest(r, px, py), dx = px - o[0], dy = py - o[1], len = Math.sqrt(dx * dx + dy * dy);
    /* the tip lags behind the cursor, so the strands feel thick and sticky */
    var gx = o[0] + dx * f, gy = o[1] + dy * f;
    if (c.tx == null) { c.tx = o[0]; c.ty = o[1]; }
    c.tx += (gx - c.tx) * 0.22; c.ty += (gy - c.ty) * 0.22;
    if (c.t.d === 0 || len < 4) return;
    var ux = dx / len, uy = dy / len, vx = -uy, vy = ux;
    var n = 3 + Math.round(p * 2), edge = ringPts(r, c.rad, -1, 5), m = edge.length;
    if (m < 10) return;
    var ei = nearIdx(edge, px, py), steps = Math.min(Math.round(m * 0.3), 26);
    var body = light ? '13,32,56' : '226,240,247', sheen = light ? '130,200,228' : '255,255,255';
    var strands = [];
    for (k = 0; k < n; k++) {
      var s = k / (n - 1) - 0.5, q = ringAt(edge, ei + Math.round(s * steps)), base = [q[0], q[1]], tip = [c.tx + vx * s * 5, c.ty + vy * s * 5];
      var sl = Math.sqrt((tip[0] - base[0]) * (tip[0] - base[0]) + (tip[1] - base[1]) * (tip[1] - base[1]));
      var bow = s * 34 + Math.sin(now / 620 + k * 1.7) * 7 * (1 - f * 0.5);
      /* it leaves the button square to the surface, then bends toward the cursor */
      strands.push({ a: base, b: [((base[0] + tip[0]) / 2 + vx * bow + base[0] + q[2] * sl * 0.45) / 2, ((base[1] + tip[1]) / 2 + vy * bow + sl * 0.06 + base[1] + q[3] * sl * 0.45) / 2], c: tip, len: sl });
    }
    var w0 = 5 + 5 * p, w1 = 1;
    ctx.shadowColor = 'rgba(78,216,194,' + (0.55 * a * p) + ')'; ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(' + body + ',' + (0.92 * a) + ')';
    /* the membrane where neighbouring strands are still one mass */
    for (k = 0; k < n - 1; k++) {
      var s1 = strands[k], s2 = strands[k + 1];
      if (s1.len < 24 || s2.len < 24) continue;
      var j1 = quad(s1.a, s1.b, s1.c, 0.3), j2 = quad(s2.a, s2.b, s2.c, 0.3), c1 = quad(s1.a, s1.b, s1.c, 0.15), c2 = quad(s2.a, s2.b, s2.c, 0.15);
      ctx.beginPath(); ctx.moveTo(s1.a[0], s1.a[1]); ctx.quadraticCurveTo(c1[0], c1[1], j1[0], j1[1]);
      ctx.quadraticCurveTo((s1.a[0] + s2.a[0]) / 2 + (j1[0] + j2[0] - s1.a[0] - s2.a[0]) * 0.16, (s1.a[1] + s2.a[1]) / 2 + (j1[1] + j2[1] - s1.a[1] - s2.a[1]) * 0.16, j2[0], j2[1]);
      ctx.quadraticCurveTo(c2[0], c2[1], s2.a[0], s2.a[1]); ctx.closePath(); ctx.fill();
    }
    for (k = 0; k < n; k++) {
      var sd = strands[k], L = [], Rr = [], N = 18, bead = frac(now / 1100 + k * 0.37);
      if (sd.len < 5) continue;
      for (i = 0; i <= N; i++) {
        var t = i / N, pt = quad(sd.a, sd.b, sd.c, t), q2 = quad(sd.a, sd.b, sd.c, Math.min(1, t + 0.02)), q0 = quad(sd.a, sd.b, sd.c, Math.max(0, t - 0.02));
        var tx = q2[0] - q0[0], ty = q2[1] - q0[1], tl = Math.sqrt(tx * tx + ty * ty) || 1;
        /* a drop of the stuff travels out along each strand */
        var w = (w1 + (w0 - w1) * Math.pow(1 - t, 1.5) + 2.6 * p * Math.exp(-Math.pow((t - bead) / 0.07, 2)) * Math.sin(Math.PI * t)) / 2;
        L.push([pt[0] - ty / tl * w, pt[1] + tx / tl * w]); Rr.push([pt[0] + ty / tl * w, pt[1] - tx / tl * w]);
      }
      ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
      for (i = 1; i <= N; i++) ctx.lineTo(L[i][0], L[i][1]);
      for (i = N; i >= 0; i--) ctx.lineTo(Rr[i][0], Rr[i][1]);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(sd.a[0], sd.a[1], w0 * 0.72, 0, 6.2832); ctx.fill();   /* where it leaves the button */
    }
    ctx.shadowBlur = 0;
    /* fine threads strung between the strands */
    ctx.strokeStyle = 'rgba(' + body + ',' + (0.55 * a) + ')'; ctx.lineWidth = 1;
    for (k = 0; k < n - 1; k++) {
      if (strands[k].len < 30) continue;
      for (i = 0; i < 2; i++) {
        var tt = i ? 0.7 : 0.42, m1 = quad(strands[k].a, strands[k].b, strands[k].c, tt), m2 = quad(strands[k + 1].a, strands[k + 1].b, strands[k + 1].c, tt);
        ctx.beginPath(); ctx.moveTo(m1[0], m1[1]);
        ctx.quadraticCurveTo((m1[0] + m2[0]) / 2 - ux * 7, (m1[1] + m2[1]) / 2 - uy * 7, m2[0], m2[1]); ctx.stroke();
      }
    }
    /* a wet highlight down each strand */
    ctx.strokeStyle = 'rgba(' + sheen + ',' + (0.5 * a) + ')'; ctx.lineWidth = 0.8;
    for (k = 0; k < n; k++) {
      if (strands[k].len < 12) continue;
      var h0 = quad(strands[k].a, strands[k].b, strands[k].c, 0.06), h1 = quad(strands[k].a, strands[k].b, strands[k].c, 0.55);
      ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.quadraticCurveTo(strands[k].b[0], strands[k].b[1], h1[0], h1[1]); ctx.stroke();
    }
    if (f > 0.88) {   /* stuck on */
      ctx.fillStyle = 'rgba(' + body + ',' + (0.92 * a) + ')';
      ctx.beginPath(); ctx.arc(c.tx, c.ty, 2.4 + 2.6 * p, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(78,216,194,' + (0.55 * a * p) + ')'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(c.tx, c.ty, 9 + 3 * Math.sin(now / 260), 0, 6.2832); ctx.stroke();
    }
  }

  /* ---------- the loop: runs only while something is in range ---------- */
  function frame(now) {
    running = false;
    if (now - lastScan > 700) scan(now); else if (dirty) measure();
    var blocked = !!document.querySelector('dialog[open]');
    var idle = blocked ? 0 : clamp(1 - (now - lastMove - 5000) / 1500, 0, 1);   /* cursor parked: let it rest */
    var best = null, bestP = 0, hot = [], i, t;
    for (i = 0; i < targets.length; i++) {
      t = targets[i]; t.p = 0;
      if (!t.ok) continue;
      var dx = px < t.r.l ? t.r.l - px : px > t.r.r ? px - t.r.r : 0, dy = py < t.r.t ? t.r.t - py : py > t.r.b ? py - t.r.b : 0;
      t.d = Math.sqrt(dx * dx + dy * dy);
      t.p = clamp(1 - t.d / REACH[t.kind], 0, 1) * idle;
      if (t.p <= 0) continue;
      if (t.kind === 'heat') hot.push(t); else if (t.p > bestP) { bestP = t.p; best = t; }
    }

    /* one connection at a time; the old one lets go before a new one starts */
    if (cur) {
      var fresh = find(cur.t.el);
      if (fresh && fresh.ok) cur.t = fresh;
      var mine = best && best.el === cur.t.el && fresh && fresh.ok;
      var goal = mine ? smooth(cur.t.p / (cur.t.kind === 'web' ? 0.6 : 0.5)) : 0;
      cur.f += (goal - cur.f) * (goal > cur.f ? 0.13 : 0.24);
      if (!mine && cur.f < 0.03) { letGo(cur); cur = null; }
    }
    if (!cur && best) {
      cur = { t: best, f: 0, tx: null, ty: null, bolts: [], sparks: [], rad: parseFloat(getComputedStyle(best.el).borderTopLeftRadius) || 0 };
    }

    for (i = 0; i < heated.length; i++) heated[i]._keep = false;
    var next = [];
    for (i = 0; i < hot.length; i++) { setHeat(hot[i].el, smooth(hot[i].p)); hot[i].el._keep = true; next.push(hot[i].el); }
    if (cur && cur.f > 0.03) { setHeat(cur.t.el, cur.f * 0.55 + smooth(cur.t.p) * 0.45); cur.t.el._keep = true; next.push(cur.t.el); }
    for (i = 0; i < heated.length; i++) if (!heated[i]._keep) setHeat(heated[i], 0);
    heated = next;

    if (cur || canvas) {
      ensureCanvas();
      ctx.clearRect(0, 0, W, H);
    }
    if (cur && cur.f > 0.02) {
      if (cur.t.kind === 'web') drawWeb(cur, now); else drawArc(cur, now);
      var pull = cur.t.d > 0 ? 5 * smooth(cur.t.p) * Math.min(1, cur.t.d / 26) * cur.f : 0, o = nearest(cur.t.r, px, py), l = Math.sqrt((px - o[0]) * (px - o[0]) + (py - o[1]) * (py - o[1])) || 1;
      nudge(cur.t.el, (px - o[0]) / l * pull, (py - o[1]) / l * pull);
      if (cur.f > 0.97 && !fired[cur.t.kind]) {
        fired[cur.t.kind] = 1;
        try { if (window.dusaTrack) window.dusaTrack('pull_connect', { kind: cur.t.kind, label: (cur.t.el.textContent || '').trim().slice(0, 40) }); } catch (e) {}
      }
    }
    if (cur || heated.length) go();
  }
  function go() { if (!running) { running = true; requestAnimationFrame(frame); } }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    px = e.clientX; py = e.clientY; lastMove = performance.now(); go();
  }, { passive: true });
  window.addEventListener('scroll', function () { dirty = true; go(); }, { passive: true });
  window.addEventListener('resize', function () { dirty = true; size(); go(); });
  document.documentElement.addEventListener('mouseleave', function () { px = py = -9999; go(); });
  document.addEventListener('click', function () { lastScan = -1e9; go(); }, true);   /* a choice may change what should pull next */
})();
