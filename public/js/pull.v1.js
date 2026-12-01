/* pull.v1.js — "the pull".
   The next best thing to press reaches for your cursor, and the closer you
   get the stronger the connection. Three versions, so it changes down the page:
     arc   electricity held inside frosted glass: a tapered glass filament grows
           from the button to the cursor, with a thread of light running through it
           and a glass bead where it touches. A second filament joins when close.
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
    ['heat', '.hz-chip, .pq__opt, .pq__next, .pricing-card .btn, .activate__card .btn, .compare__cta-cell .btn, .dzg__act--primary'],
    ['arc', '.btn--primary, .nav__cta, .ss__key--lit']
  ];
  var ALL = '[data-pull],' + KINDS.map(function (k) { return k[1]; }).join(',');
  var REACH = { arc: 230, heat: 200 };

  var px = -9999, py = -9999, lastMove = 0, running = false, dirty = true, lastScan = -1e9;
  var targets = [], heated = [], cur = null, fired = {};
  var canvas = null, ctx = null, buf = null, bctx = null, glass = null, glassOn = false, glassTheme = null, W = 0, H = 0, dpr = 1;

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
    /* the frosted layer: clipped to the shape of the arc each frame, so the page blurs through it */
    glass = document.createElement('div');
    glass.setAttribute('aria-hidden', 'true');
    glass.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;display:none;pointer-events:none;z-index:1002;will-change:transform,clip-path';
    document.body.appendChild(glass);
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:1003';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    buf = document.createElement('canvas'); bctx = buf.getContext('2d');
    size();
  }
  function size() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = buf.width = Math.round(W * dpr); canvas.height = buf.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

  /* ---------- drawing: electricity held inside frosted glass ----------
     The arc is a tapered filament of real frosted glass (a clipped layer with
     backdrop blur, so the page shows through it softly), ending in a small glass
     bead at the cursor. The canvas on top adds what makes glass read as glass:
     a soft shadow underneath, a bright rim where light catches the top-left edge,
     a shaded rim opposite, and a thread of light running through the middle. */
  function nearest(r, x, y) { return [clamp(x, r.l, r.r), clamp(y, r.t, r.b)]; }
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

  /* every outline is wound the same way, so overlapping pieces join instead of cutting holes */
  function wind(p) {
    var a = 0, i, j;
    for (i = 0; i < p.length; i++) { j = (i + 1) % p.length; a += p[i][0] * p[j][1] - p[j][0] * p[i][1]; }
    if (a < 0) p.reverse();
    return p;
  }
  function disc(x, y, r) {
    var p = [];
    for (var i = 0; i < 22; i++) p.push([x + Math.cos(i / 22 * 6.2832) * r, y + Math.sin(i / 22 * 6.2832) * r]);
    return wind(p);
  }
  /* one filament: a slow, smooth curve that is thick where it leaves the button and fine at the tip */
  function tendril(x0, y0, x1, y1, seed, time, w0, w1) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len;
    var n = Math.max(10, Math.round(len / 7)), amp = Math.min(13, len * 0.09), mid = [], wd = [], L = [], R = [], i, t;
    for (i = 0; i <= n; i++) {
      t = i / n;
      var off = Math.sin(Math.PI * t) * amp * (0.62 * Math.sin(t * 4 + time * 1.4 + seed) + 0.3 * Math.sin(t * 9 - time * 2 + seed * 2.3));
      mid.push([x0 + dx * t + nx * off, y0 + dy * t + ny * off]);
      wd.push(w1 + (w0 - w1) * Math.pow(1 - t, 1.4) + w0 * 0.6 * Math.exp(-Math.pow(t / 0.1, 2)));   /* flares where it meets the button */
    }
    for (i = 0; i <= n; i++) {
      var a = mid[Math.max(0, i - 1)], b = mid[Math.min(n, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.sqrt(tx * tx + ty * ty) || 1, h = wd[i] / 2;
      L.push([mid[i][0] - ty / tl * h, mid[i][1] + tx / tl * h]); R.push([mid[i][0] + ty / tl * h, mid[i][1] - tx / tl * h]);
    }
    return { mid: mid, wd: wd, poly: wind(L.concat(R.reverse())) };
  }
  function trace(c, polys) {
    c.beginPath();
    for (var k = 0; k < polys.length; k++) {
      var p = polys[k];
      c.moveTo(p[0][0], p[0][1]);
      for (var i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
      c.closePath();
    }
  }
  function hideGlass() { if (glass && glassOn) { glass.style.display = 'none'; glassOn = false; } }
  function placeGlass(polys, bb, light, a) {
    var d = '', k, i, p;
    for (k = 0; k < polys.length; k++) {
      p = polys[k];
      d += 'M' + (p[0][0] - bb.x).toFixed(1) + ' ' + (p[0][1] - bb.y).toFixed(1);
      for (i = 1; i < p.length; i++) d += 'L' + (p[i][0] - bb.x).toFixed(1) + ' ' + (p[i][1] - bb.y).toFixed(1);
      d += 'Z';
    }
    if (glassTheme !== light) {
      glassTheme = light;
      var bf = light ? 'blur(9px) saturate(185%) brightness(1.05)' : 'blur(9px) saturate(170%) brightness(1.3)';
      glass.style.background = light ? 'linear-gradient(135deg, rgba(255,255,255,0.5), rgba(214,240,246,0.24))' : 'linear-gradient(135deg, rgba(222,238,246,0.2), rgba(222,238,246,0.07))';
      glass.style.webkitBackdropFilter = bf; glass.style.backdropFilter = bf;
    }
    glass.style.transform = 'translate3d(' + bb.x.toFixed(1) + 'px,' + bb.y.toFixed(1) + 'px,0)';
    glass.style.width = Math.ceil(bb.w) + 'px'; glass.style.height = Math.ceil(bb.h) + 'px';
    glass.style.clipPath = "path('" + d + "')";
    glass.style.opacity = a.toFixed(2);
    if (!glassOn) { glass.style.display = 'block'; glassOn = true; }
  }
  /* the sliver of the shape that a light from one side would catch: the shape, minus itself moved over */
  function rim(polys, bb, ox, oy, style) {
    bctx.clearRect(bb.x - 2, bb.y - 2, bb.w + 4, bb.h + 4);
    bctx.globalCompositeOperation = 'source-over'; bctx.fillStyle = style; trace(bctx, polys); bctx.fill();
    bctx.globalCompositeOperation = 'destination-out'; bctx.fillStyle = '#000';
    bctx.save(); bctx.translate(ox, oy); trace(bctx, polys); bctx.fill(); bctx.restore();
    ctx.drawImage(buf, (bb.x - 2) * dpr, (bb.y - 2) * dpr, (bb.w + 4) * dpr, (bb.h + 4) * dpr, bb.x - 2, bb.y - 2, bb.w + 4, bb.h + 4);
  }
  function thread(part, time, seed, a, light, k) {
    var n = part.mid.length - 1, pts = [], i;
    for (i = 0; i <= n; i++) {
      var t = i / n, p0 = part.mid[Math.max(0, i - 1)], p1 = part.mid[Math.min(n, i + 1)], tx = p1[0] - p0[0], ty = p1[1] - p0[1], tl = Math.sqrt(tx * tx + ty * ty) || 1;
      var off = part.wd[i] * 0.24 * Math.sin(t * 15 - time * 4.5 + seed) * Math.sin(Math.PI * t);   /* a slow wave running out toward the cursor */
      pts.push([part.mid[i][0] - ty / tl * off, part.mid[i][1] + tx / tl * off]);
    }
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i <= n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.shadowColor = 'rgba(' + (light ? '30,150,205' : '120,220,255') + ',' + a + ')'; ctx.shadowBlur = 9 * dpr;
    ctx.strokeStyle = 'rgba(' + (light ? '46,168,214' : '170,235,255') + ',' + (0.85 * a) + ')'; ctx.lineWidth = 1.7 * k; ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * a) + ')'; ctx.lineWidth = 0.8 * k; ctx.stroke();
    /* two points of light travelling along it */
    for (i = 0; i < 2; i++) {
      var tt = frac(time * 0.42 + i * 0.5 + seed), q = pts[Math.round(tt * n)], al = a * Math.sin(Math.PI * tt), g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 7 * k);
      g.addColorStop(0, 'rgba(255,255,255,' + al + ')'); g.addColorStop(0.35, 'rgba(' + (light ? '70,190,225' : '150,230,255') + ',' + (0.55 * al) + ')'); g.addColorStop(1, 'rgba(78,216,194,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], 7 * k, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  function drawArc(c, now) {
    var r = c.t.r, light = isLight(c.t.el), p = c.t.p, f = c.f, time = now / 1000, a = clamp(f * 1.8, 0, 1), k, i;
    if (c.t.d === 0) { hideGlass(); return; }   /* on the button: its own glow is enough */
    var edge = ringPts(r, c.rad, 0, 5), ei = edge.length > 8 ? nearIdx(edge, px, py) : -1, o = ei < 0 ? nearest(r, px, py) : ringAt(edge, ei);
    if (c.seed == null) { c.seed = Math.random() * 100; c.rb = 3; }
    var ex = o[0] + (px - o[0]) * f, ey = o[1] + (py - o[1]) * f;
    if (f < 0.97) { ex += (1 - f) * 9 * Math.sin(time * 1.7 + c.seed); ey += (1 - f) * 9 * Math.cos(time * 1.4 + c.seed); }   /* still reaching: the tip searches */
    if (Math.sqrt((ex - o[0]) * (ex - o[0]) + (ey - o[1]) * (ey - o[1])) < 10) { hideGlass(); return; }
    c.rb += ((f > 0.9 ? 9 + 5 * p : 5.5) - c.rb) * 0.15;
    var parts = [tendril(o[0], o[1], ex, ey, c.seed, time, 12 + 7 * p, 4.6)];
    var k2 = ei < 0 ? 0 : smooth((p - 0.55) / 0.2);   /* close in, a second filament joins */
    if (k2 > 0.06) { var o2 = ringAt(edge, ei + (c.seed > 50 ? 8 : -8)); parts.push(tendril(o2[0], o2[1], ex, ey, c.seed + 31, time, (7 + 5 * p) * k2, 3.2 * k2)); }
    var polys = [];
    for (k = 0; k < parts.length; k++) polys.push(parts[k].poly);
    polys.push(disc(ex, ey, c.rb));
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (k = 0; k < polys.length; k++) for (i = 0; i < polys[k].length; i++) {
      var q = polys[k][i];
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
    }
    var bb = { x: Math.floor(x0) - 1, y: Math.floor(y0) - 1, w: Math.ceil(x1 - x0) + 3, h: Math.ceil(y1 - y0) + 3 };
    placeGlass(polys, bb, light, a);

    /* a soft shadow under the glass, with the glass itself cut back out of it */
    ctx.save();
    ctx.shadowColor = light ? 'rgba(20,52,84,' + (0.3 * a) + ')' : 'rgba(0,0,0,' + (0.6 * a) + ')';
    ctx.shadowBlur = 16 * dpr; ctx.shadowOffsetY = 7 * dpr; ctx.fillStyle = '#000';
    trace(ctx, polys); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; trace(ctx, polys); ctx.fill(); ctx.restore();

    /* a sheen across the body: bright where the light lands, a breath of mint at the far side */
    ctx.save();
    trace(ctx, polys); ctx.clip();
    var g = ctx.createLinearGradient(bb.x, bb.y, bb.x + bb.w * 0.6, bb.y + bb.h);
    g.addColorStop(0, 'rgba(255,255,255,' + ((light ? 0.42 : 0.2) * a) + ')');
    g.addColorStop(0.5, 'rgba(255,255,255,' + ((light ? 0.08 : 0.03) * a) + ')');
    g.addColorStop(1, 'rgba(78,216,194,' + ((light ? 0.18 : 0.14) * a) + ')');
    ctx.fillStyle = g; ctx.fillRect(bb.x, bb.y, bb.w, bb.h);
    ctx.restore();

    /* the light inside */
    thread(parts[0], time, c.seed, a * (0.55 + 0.45 * p), light, 1);
    if (parts[1]) thread(parts[1], time, c.seed + 4.2, a * 0.7 * k2, light, 0.75);

    /* rims: light catches the top-left edge, the opposite edge falls into shade */
    rim(polys, bb, 1.1, 1.4, 'rgba(255,255,255,' + ((light ? 0.98 : 0.78) * a) + ')');
    rim(polys, bb, -1, -1.3, light ? 'rgba(22,84,128,' + (0.3 * a) + ')' : 'rgba(0,8,18,' + (0.5 * a) + ')');

    /* the bead at the cursor: a point of light in it and a catch-light on it */
    if (f > 0.85) {
      var bg = ctx.createRadialGradient(ex, ey, 0, ex, ey, c.rb * 1.9);
      bg.addColorStop(0, 'rgba(255,255,255,' + (0.7 * a * p) + ')'); bg.addColorStop(0.4, 'rgba(' + (light ? '70,190,225' : '150,230,255') + ',' + (0.4 * a * p) + ')'); bg.addColorStop(1, 'rgba(78,216,194,0)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(ex, ey, c.rb * 1.9, 0, 6.2832); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * a) + ')';
    ctx.beginPath(); ctx.ellipse(ex - c.rb * 0.34, ey - c.rb * 0.4, c.rb * 0.26, c.rb * 0.17, -0.6, 0, 6.2832); ctx.fill();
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
      cur = { t: best, f: 0, seed: null, rb: 3, rad: parseFloat(getComputedStyle(best.el).borderTopLeftRadius) || 0 };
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
    if (!(cur && cur.f > 0.02)) hideGlass();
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
