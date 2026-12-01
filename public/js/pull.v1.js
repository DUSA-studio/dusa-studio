/* pull.v1.js — "the pull".
   The next best thing to press reaches for your cursor, and the closer you
   get the stronger the connection. Three versions, so it changes down the page:
     arc   one or two soft filaments of electricity that drift from the button
           to the cursor (like a plasma ball finding a fingertip). Kept calm:
           slow, thin, no forks, no flicker.
     heat  no strands: the button warms up, from cool mist to mint to white-hot.
   A button picks its version from the KINDS list below, or from data-pull="arc|heat|off".
   Only one arc at a time (the nearest), so the page never looks busy.
   Mouse only: off on touch screens and when the visitor asks for reduced motion.
   One canvas, drawn only while the cursor is in range. No library. */
(function () {
  'use strict';
  if (window.__dzPull) return; window.__dzPull = true;
  var mm = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  if (!mm('(hover: hover) and (pointer: fine)') || mm('(prefers-reduced-motion: reduce)')) return;

  /* first match wins */
  var KINDS = [
    ['heat', '.hz-chip, .pq__opt, .pq__next, .pricing-card .btn, .activate__card .btn, .compare__cta-cell .btn, .dzg__act--primary, .ss__key--lit, .ss__cta .btn--primary, .cta .btn--primary, .sv-cta__box .btn--primary, .ind-cta__box .btn--primary, .blog-cta .btn--primary, .pricing-cta .btn--primary'],
    ['arc', '.btn--primary, .nav__cta']
  ];
  var ALL = '[data-pull],' + KINDS.map(function (k) { return k[1]; }).join(',');
  var REACH = { arc: 190, heat: 200 };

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
    var n = Math.max(6, Math.round(len / 9)), pts = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, env = Math.sin(Math.PI * t);
      var hold = Math.floor(time * 5);   /* the kinks hold for a moment, then snap somewhere new */
      var off = env * amp * (0.6 * Math.sin(t * 5 + time * 2.6 + seed) + 0.25 * Math.sin(t * 11 - time * 3.4 + seed * 2.3) + 0.22 * (frac(Math.sin(seed * 13.7 + i * 78.233 + hold * 37.719) * 43758.5453) - 0.5));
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
    ctx.shadowColor = 'rgba(' + (light ? '40,190,180' : '106,190,230') + ',' + a + ')'; ctx.shadowBlur = 14 * k;
    ctx.strokeStyle = 'rgba(' + (light ? '78,216,194' : '106,190,230') + ',' + ((light ? 0.4 : 0.3) * a) + ')'; ctx.lineWidth = 4 * k;
    strokePts(pts);
    ctx.shadowBlur = 6 * k;
    ctx.strokeStyle = 'rgba(' + (light ? '24,104,188' : '196,238,250') + ',' + (0.95 * a) + ')'; ctx.lineWidth = (light ? 1.5 : 1.4) * k;
    strokePts(pts);
    ctx.shadowBlur = 0;
    if (!light) { ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'; ctx.lineWidth = 0.6 * k; strokePts(pts); }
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
    var r = c.t.r, light = isLight(c.t.el), p = c.t.p, f = c.f, a = clamp(f * 1.6, 0, 1) * (0.35 + 0.4 * p), time = now / 1000, k, i;
    if (c.t.d === 0) return;   /* on the button: its own glow is enough */
    var o = nearest(r, px, py), dx = px - o[0], dy = py - o[1], len = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / len, uy = dy / len, vx = -uy, vy = ux;
    var n = p > 0.55 ? 2 : 1, edge = ringPts(r, c.rad, 0, 5), ei = edge.length > 8 ? nearIdx(edge, px, py) : -1;
    for (k = 0; k < n; k++) {
      var b = c.bolts[k] || (c.bolts[k] = { seed: Math.random() * 100, until: 0 });
      if (now > b.until) { b.seed = Math.random() * 100; b.until = now + 900 + Math.random() * 900; }
      var off = (k - (n - 1) / 2) * 20, st = ei < 0 ? nearest(r, o[0] + vx * off, o[1] + vy * off) : ringAt(edge, ei + Math.round(off / 5));
      var ex = st[0] + (px - st[0]) * f, ey = st[1] + (py - st[1]) * f;
      if (f < 0.97) { ex += (1 - f) * 10 * Math.sin(time * 1.8 + k * 2.1 + b.seed); ey += (1 - f) * 10 * Math.cos(time * 1.5 + k + b.seed); }
      var bl = Math.sqrt((ex - st[0]) * (ex - st[0]) + (ey - st[1]) * (ey - st[1]));
      if (bl < 6) continue;
      var path = boltPath(st[0], st[1], ex, ey, b.seed, time, Math.min(12, bl * 0.11));
      electric(path, a * (k === Math.floor((n - 1) / 2) ? 1 : 0.7), light, false);
      glowDot(st[0], st[1], 6, a * 0.7, light);
    }
    if (f > 0.9) glowDot(px, py, 9 + p * 5, a * 0.8, light);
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
      var goal = mine ? smooth(cur.t.p / 0.5) : 0;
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
      drawArc(cur, now);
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
