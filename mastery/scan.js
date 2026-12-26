/* Client-side media import: video/screenshot frames, shimmer-based maxed hero detection, tree lattice sampling.
   Everything runs in the browser with <video> and <canvas>. No network requests are made. */
(function (root) {
  "use strict";
  var MS = root.MS || {};
  var MAXW = 960;

  function fitCanvas(src, sw, sh) {
    var sc = Math.min(1, MAXW / sw), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(sw * sc)); cv.height = Math.max(1, Math.round(sh * sc));
    cv.getContext("2d", { willReadFrequently: true }).drawImage(src, 0, 0, cv.width, cv.height);
    return cv;
  }

  /* resolves to an array of canvases: one for an image, up to `n` evenly spaced frames for a video */
  function readFrames(file, n) {
    var url = URL.createObjectURL(file);
    var done = function (v) { URL.revokeObjectURL(url); return v; };
    if (/^video\//.test(file.type)) {
      return new Promise(function (res, rej) {
        var v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
        var frames = [];
        v.onerror = function () { rej(new Error("This video could not be read by your browser.")); };
        v.onloadedmetadata = function () {
          var d = isFinite(v.duration) && v.duration > 0 ? v.duration : 0, k = 0;
          var times = [];
          for (var i = 0; i < n; i++) times.push(d ? d * (i + 0.5) / n : 0);
          if (!d) times = [0];
          var next = function () {
            if (k >= times.length) return res(frames);
            v.currentTime = times[k++];
          };
          v.onseeked = function () {
            try { frames.push(fitCanvas(v, v.videoWidth, v.videoHeight)); } catch (e) { /* skip frame */ }
            next();
          };
          next();
        };
      }).then(done, function (e) { done(); throw e; });
    }
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res([fitCanvas(im, im.naturalWidth, im.naturalHeight)]); };
      im.onerror = function () { rej(new Error("This image could not be read.")); };
      im.src = url;
    }).then(done, function (e) { done(); throw e; });
  }

  function hsv(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d + 6) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    }
    return [h * 60, mx ? d / mx : 0, mx / 255];
  }

  /* ================= pure pixel logic (works on {data,width,height}, no DOM) ================= */

  function grayOf(img) {
    var n = img.width * img.height, g = new Float32Array(n), d = img.data;
    for (var i = 0; i < n; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return g;
  }
  function smooth(a, r) {
    var out = new Float32Array(a.length);
    for (var i = 0; i < a.length; i++) {
      var s = 0, c = 0;
      for (var k = -r; k <= r; k++) { var j = i + k; if (j >= 0 && j < a.length) { s += a[j]; c++; } }
      out[i] = s / c;
    }
    return out;
  }
  function runsAbove(p, thr, minLen) {
    var out = [], st = -1, i;
    for (i = 0; i <= p.length; i++) {
      var on = i < p.length && p[i] >= thr;
      if (on && st < 0) st = i;
      if (!on && st >= 0) { if (i - st >= minLen) out.push([st, i - 1]); st = -1; }
    }
    return out;
  }
  function cv(a) {
    var m = 0, i; for (i = 0; i < a.length; i++) m += a[i]; m /= a.length || 1;
    var v = 0; for (i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m);
    return m ? Math.sqrt(v / a.length) / m : 1;
  }

  /* "card-ness" per pixel: brightness plus local edge energy. Dark flat gutters score low. */
  function activityMap(img, gray) {
    var W = img.width, H = img.height, A = new Float32Array(W * H), x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var i = y * W + x, gx = x + 1 < W ? Math.abs(gray[i + 1] - gray[i]) : 0, gy = y + 1 < H ? Math.abs(gray[i + W] - gray[i]) : 0;
      A[i] = gray[i] / 255 * 0.6 + Math.min(1, (gx + gy) / 80) * 0.4;
    }
    return A;
  }

  /* Find the 5 repeating card column spans separated by darker gutters. Returns [[x0,x1] x5] or null. */
  function detectColumns(A, W, H) {
    var prof = new Float32Array(W), x, y, y0 = Math.round(H * 0.1), y1 = Math.round(H * 0.9);
    for (x = 0; x < W; x++) { var s = 0; for (y = y0; y < y1; y++) s += A[y * W + x]; prof[x] = s / (y1 - y0); }
    prof = smooth(prof, Math.max(1, Math.round(W * 0.004)));
    var lo = Infinity, hi = -Infinity;
    for (x = 0; x < W; x++) { if (prof[x] < lo) lo = prof[x]; if (prof[x] > hi) hi = prof[x]; }
    if (hi - lo < 0.02) return null;
    var best = null, bestScore = Infinity;
    for (var q = 0.1; q <= 0.9; q += 0.025) {
      var runs = runsAbove(prof, lo + (hi - lo) * q, Math.round(W * 0.08));
      for (var s0 = 0; s0 + 5 <= runs.length; s0++) {
        var sel = runs.slice(s0, s0 + 5), ws = sel.map(function (r) { return r[1] - r[0] + 1; }), gs = [], k;
        for (k = 1; k < 5; k++) gs.push(sel[k][0] - sel[k - 1][1] - 1);
        var mw = ws.reduce(function (a, b) { return a + b; }, 0) / 5;
        if (mw < W * 0.08 || mw > W * 0.3) continue;
        if (Math.min.apply(null, gs) < 1) continue;
        var score = cv(ws) + cv(gs) * 0.5 + Math.abs(gs.reduce(function (a, b) { return a + b; }, 0) / 4 / mw) * 0.2;
        if (score < bestScore) { bestScore = score; best = sel; }
      }
    }
    return best && bestScore < 0.6 ? best : null;
  }

  /* Find full card rows inside the detected columns. Returns [[y0,y1]...] of cards with portrait aspect. */
  function detectRows(A, W, H, cols) {
    var prof = new Float32Array(H), x, y, n = 0;
    for (y = 0; y < H; y++) {
      var s = 0; n = 0;
      cols.forEach(function (c) { for (x = c[0]; x <= c[1]; x++) { s += A[y * W + x]; n++; } });
      prof[y] = s / n;
    }
    prof = smooth(prof, Math.max(1, Math.round(H * 0.003)));
    var colW = cols.reduce(function (a, c) { return a + c[1] - c[0] + 1; }, 0) / cols.length;
    var lo = Infinity, hi = -Infinity;
    for (y = 0; y < H; y++) { if (prof[y] < lo) lo = prof[y]; if (prof[y] > hi) hi = prof[y]; }
    if (hi - lo < 0.02) return [];
    var best = [], bestN = -1;
    for (var q = 0.1; q <= 0.9; q += 0.025) {
      var runs = runsAbove(prof, lo + (hi - lo) * q, Math.round(colW * 0.6)), ok = [];
      runs.forEach(function (r) {
        var h = r[1] - r[0] + 1, k = 1;
        if (colW / h < 0.62) k = Math.max(1, Math.round(h / (colW / 0.75 * 1.06)));
        for (var i = 0; i < k; i++) {
          var a = r[0] + Math.round(h * i / k), b = r[0] + Math.round(h * (i + 1) / k) - 1, ar = colW / (b - a + 1);
          if (ar >= 0.62 && ar <= 0.88) ok.push([a, b]);
        }
      });
      if (ok.length > bestN) { bestN = ok.length; best = ok; }
    }
    return best;
  }

  function detectGrid(img) {
    var gray = grayOf(img), A = activityMap(img, gray), cols = detectColumns(A, img.width, img.height);
    if (!cols) return null;
    var rows = detectRows(A, img.width, img.height, cols), cards = [];
    rows.forEach(function (r) { cols.forEach(function (c) { cards.push({ x: c[0], y: r[0], w: c[1] - c[0] + 1, h: r[1] - r[0] + 1 }); }); });
    return { cols: cols, rows: rows, cards: cards, gray: gray };
  }

  /* bright magenta/pink shimmer pixel, hue about 280 to 340 degrees */
  function isShimmer(r, g, b) {
    var q = hsv(r, g, b);
    return q[0] >= 280 && q[0] <= 340 && q[1] >= 0.25 && q[2] >= 0.65;
  }
  function nearShimmer(r, g, b) {
    var q = hsv(r, g, b);
    return q[0] >= 270 && q[0] <= 350 && q[1] >= 0.18 && q[2] >= 0.5;
  }
  /* the portrait part of a card: inside the border, above the star bar */
  function portraitRect(c) {
    var w = Math.round(c.w * 0.84), x = c.x + Math.round(c.w * 0.08);
    return { x: x, y: c.y + Math.round(c.h * 0.05), w: w, h: Math.min(w, Math.round(c.h * 0.68)) };
  }

  /* Warm glow pixel: bright golden-orange or pink/magenta, bright relative to the card's own luminance. */
  function isGlow(r, g, b, thr) {
    var lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < thr) return false;
    var q = hsv(r, g, b);
    return q[1] >= 0.2 && ((q[0] >= 10 && q[0] <= 65) || (q[0] >= 270 && q[0] <= 350));
  }

  /* Constant maxed signal: bright glowing top-right corner sparkle plus a bright glowing outer frame.
     Everything is relative to the card rect (c.x, c.y, c.w, c.h) and to the card's own mean luminance,
     so it does not depend on resolution or aspect ratio. Unmaxed cards have a dull flat frame (lum below thr). */
  function glowScore(img, gray, c) {
    var W = img.width, H = img.height, d = img.data, x, y, i;
    var pr = portraitRect(c), sum = 0, n = 0;
    for (y = Math.max(0, pr.y); y < Math.min(H, pr.y + pr.h); y += 2) for (x = Math.max(0, pr.x); x < Math.min(W, pr.x + pr.w); x += 2) { sum += gray[y * W + x]; n++; }
    var mean = n ? sum / n : 0, thr = Math.max(185, mean * 1.35);
    /* top-right corner sparkle */
    var cx0 = Math.max(0, c.x + Math.round(0.82 * c.w)), cx1 = Math.min(W, c.x + Math.round(1.02 * c.w));
    var cy0 = Math.max(0, c.y - Math.round(0.02 * c.h)), cy1 = Math.min(H, c.y + Math.round(0.14 * c.h));
    var ct = 0, cg = 0, peak = 0;
    for (y = cy0; y < cy1; y++) for (x = cx0; x < cx1; x++) {
      i = y * W + x; ct++;
      if (isGlow(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], thr)) cg++;
      if (gray[i] > peak) peak = gray[i];
    }
    /* outer frame band straddling the detected card edge (detection can be a few px off), width relative to the card */
    var t = Math.max(2, Math.round(0.06 * c.w)), ft = 0, fg = 0;
    var fx0 = Math.max(0, c.x - t), fx1 = Math.min(W, c.x + c.w + t), fy0 = Math.max(0, c.y - t), fy1 = Math.min(H, c.y + c.h + t);
    for (y = fy0; y < fy1; y++) for (x = fx0; x < fx1; x++) {
      if (x >= c.x + t && x < c.x + c.w - t && y >= c.y + t && y < c.y + c.h - t) continue;
      i = y * W + x; ft++;
      if (isGlow(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], thr)) fg++;
    }
    var corner = ct ? cg / ct : 0, frame = ft ? fg / ft : 0;
    return { ok: corner >= 0.12 && frame >= 0.15 && peak >= thr, corner: corner, frame: frame, thr: thr };
  }

  /* Maxed score. A card is maxed when it shows EITHER the animated pink diamond wave (magenta presence AND
     diagonal +/-45 degree lattice edges near it; plain purple hair and dark stripes both fail) OR the constant
     glowing corner sparkle plus glowing frame. `mag` is the pink shimmer fraction (lower means a cleaner portrait). */
  function shimmerScore(img, gray, c) {
    var W = img.width, d = img.data, r = portraitRect(c), x, y, mag = 0, tot = 0, lat = 0, pos = 0, neg = 0, spark = 0;
    for (y = r.y + 1; y < r.y + r.h - 1; y++) for (x = r.x + 1; x < r.x + r.w - 1; x++) {
      var i = y * W + x; tot++;
      if (isShimmer(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) mag++;
      var gx = -gray[i - W - 1] + gray[i - W + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + W - 1] + gray[i + W + 1];
      var gy = -gray[i - W - 1] - 2 * gray[i - W] - gray[i - W + 1] + gray[i + W - 1] + 2 * gray[i + W] + gray[i + W + 1];
      var ax = Math.abs(gx), ay = Math.abs(gy);
      if (ax + ay < 90) continue;
      var ratio = ay / (ax || 1e-6);
      if (ratio < 0.27 || ratio > 3.73) continue;
      var near = false;
      for (var dy = -2; dy <= 2 && !near; dy++) for (var dx = -2; dx <= 2; dx++) {
        var j = (y + dy) * W + x + dx;
        if (j >= 0 && j < gray.length && nearShimmer(d[j * 4], d[j * 4 + 1], d[j * 4 + 2])) { near = true; break; }
      }
      if (!near) continue;
      lat++; if (gx * gy > 0) pos++; else neg++;
      if (gray[i] > 235) spark++;
    }
    var magFrac = tot ? mag / tot : 0, latDen = tot ? lat / tot : 0, bal = lat ? Math.min(pos, neg) / lat : 0;
    var wave = magFrac >= 0.04 && latDen >= 0.05 && bal >= 0.25;
    var glow = glowScore(img, gray, c);
    var ok = wave || glow.ok;
    return { ok: ok, wave: wave, glow: glow.ok, glowInfo: glow, mag: magFrac, lattice: latDen, balance: bal, sparkles: spark, score: ok ? magFrac + latDen + (glow.ok ? glow.corner : 0) : 0 };
  }

  /* ---------- portrait matching: normalized gray + Sobel structure correlation ---------- */
  var N = 20, ICON_MARGIN = 6;

  /* box-resample a rect of RGBA into N x N gray cells; also reports shimmer-masked cells */
  function sampleGrid(img, rx, ry, rw, rh, maskShimmer) {
    var W = img.width, H = img.height, d = img.data, g = new Float32Array(N * N), m = new Uint8Array(N * N);
    for (var cy = 0; cy < N; cy++) for (var cx = 0; cx < N; cx++) {
      var x0 = Math.max(0, Math.floor(rx + rw * cx / N)), x1 = Math.min(W, Math.max(x0 + 1, Math.floor(rx + rw * (cx + 1) / N)));
      var y0 = Math.max(0, Math.floor(ry + rh * cy / N)), y1 = Math.min(H, Math.max(y0 + 1, Math.floor(ry + rh * (cy + 1) / N)));
      var s = 0, c = 0, sh = 0;
      for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) {
        var i = (y * W + x) * 4;
        s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; c++;
        if (maskShimmer && nearShimmer(d[i], d[i + 1], d[i + 2])) sh++;
      }
      g[cy * N + cx] = c ? s / c : 0;
      m[cy * N + cx] = maskShimmer && c && sh / c > 0.25 ? 1 : 0;
    }
    return { g: g, masked: m };
  }
  function sobelMag(g) {
    var out = new Float32Array(N * N);
    for (var y = 1; y < N - 1; y++) for (var x = 1; x < N - 1; x++) {
      var i = y * N + x;
      var gx = -g[i - N - 1] + g[i - N + 1] - 2 * g[i - 1] + 2 * g[i + 1] - g[i + N - 1] + g[i + N + 1];
      var gy = -g[i - N - 1] - 2 * g[i - N] - g[i - N + 1] + g[i + N - 1] + 2 * g[i + N] + g[i + N + 1];
      out[i] = Math.sqrt(gx * gx + gy * gy);
    }
    return out;
  }
  /* correlation over cells where use[i] is 1 */
  function corr(a, b, use) {
    var n = 0, ma = 0, mb = 0, i;
    for (i = 0; i < a.length; i++) if (use[i]) { ma += a[i]; mb += b[i]; n++; }
    if (n < 16) return 0;
    ma /= n; mb /= n;
    var sab = 0, saa = 0, sbb = 0;
    for (i = 0; i < a.length; i++) if (use[i]) { var da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
    return saa > 1e-6 && sbb > 1e-6 ? sab / Math.sqrt(saa * sbb) : 0;
  }
  function makeTemplate(gridG) { return { g: gridG, e: sobelMag(gridG) }; }
  /* higher is better, -1..1. mask is the card's shimmer mask; edge cells next to masked cells are dropped too */
  function matchScore(card, tpl) {
    var use = new Uint8Array(N * N), i, x, y;
    for (i = 0; i < use.length; i++) use[i] = 1;
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (card.masked[y * N + x]) {
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var yy = y + dy, xx = x + dx; if (yy >= 0 && yy < N && xx >= 0 && xx < N) use[yy * N + xx] = 0;
      }
    }
    var ce = sobelMag(card.g), edgeUse = new Uint8Array(use);
    for (x = 0; x < N; x++) { edgeUse[x] = 0; edgeUse[(N - 1) * N + x] = 0; edgeUse[x * N] = 0; edgeUse[x * N + N - 1] = 0; }
    return 0.5 * corr(card.g, tpl.g, use) + 0.5 * corr(ce, tpl.e, edgeUse);
  }
  function rankMatches(card, templates, ids) {
    var res = [];
    templates.forEach(function (t, i) { if (t) res.push({ id: ids[i], s: matchScore(card, t) }); });
    res.sort(function (a, b) { return b.s - a.s; });
    return res.slice(0, 3);
  }

  /* scan one RGBA image: returns [{id, s, shimmer, pink, g, masked, rect}] for cards that look maxed (wave or glow) */
  function scanImageData(img, templates, ids) {
    var grid = detectGrid(img), out = [];
    if (!grid) return out;
    grid.cards.forEach(function (c) {
      var sh = shimmerScore(img, grid.gray, c);
      if (!sh.ok) return;
      var r = portraitRect(c), card = sampleGrid(img, r.x, r.y, r.w, r.h, true), top = rankMatches(card, templates, ids);
      if (top.length) out.push({ id: top[0].id, s: top[0].s, alts: top, shimmer: sh.score, pink: sh.mag, g: card.g, masked: card.masked, rect: r });
    });
    return out;
  }


  /* ---------- cross-frame grouping (videos) ----------
     The same hero card seen in several frames is grouped by portrait similarity. The group keeps the sighting with the
     lowest pink shimmer (cleanest portrait), because the hero ID is taken from that sighting. */
  var SAME = 0.85;
  function sameCard(a, b) {
    var use = new Uint8Array(N * N), i;
    for (i = 0; i < use.length; i++) use[i] = a.masked[i] || b.masked[i] ? 0 : 1;
    return corr(a.g, b.g, use) >= SAME;
  }
  function betterSighting(a, b) {
    if (Math.abs(a.pink - b.pink) > 0.01) return a.pink < b.pink;
    return a.s > b.s;
  }
  /* adds sighting f to clusters; returns true when f became the representative of its cluster */
  function addSighting(clusters, f) {
    for (var k = 0; k < clusters.length; k++) {
      if (sameCard(clusters[k].rep, f)) {
        clusters[k].n++;
        if (betterSighting(f, clusters[k].rep)) { clusters[k].rep = f; return true; }
        return false;
      }
    }
    clusters.push({ rep: f, n: 1 });
    return true;
  }
  /* one entry per hero id: the best representative across clusters */
  function resolveClusters(clusters) {
    var best = {};
    clusters.forEach(function (c) { var r = c.rep; if (!best[r.id] || r.s > best[r.id].s) best[r.id] = r; });
    return Object.keys(best).map(function (id) { return best[id]; }).sort(function (a, b) { return b.s - a.s; });
  }

  /* ================= browser glue ================= */

  var tpls = null;
  function loadTemplates() {
    if (tpls) return Promise.resolve(tpls);
    return Promise.all(MS.IDS.map(function (id) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          try {
            var c = document.createElement("canvas"), w = im.naturalWidth, h = im.naturalHeight, m = Math.min(ICON_MARGIN, Math.floor(Math.min(w, h) / 4));
            c.width = w; c.height = h;
            var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0);
            var data = x.getImageData(0, 0, w, h);
            res(makeTemplate(sampleGrid(data, m, m, w - 2 * m, h - 2 * m, false).g));
          } catch (e) { res(null); }
        };
        im.onerror = function () { res(null); };
        im.src = "../tierlist/icons/" + id + ".webp";
      });
    })).then(function (a) { tpls = a; return a; });
  }
  function thumbOf(cvs, r) {
    var c = document.createElement("canvas"); c.width = 96; c.height = 96;
    c.getContext("2d").drawImage(cvs, r.x, r.y, r.w, r.h, 0, 0, 96, 96);
    return c;
  }
  function sharpness(gray, W, H) {
    var s = 0, n = 0;
    for (var y = 0; y < H; y += 2) for (var x = 0; x < W - 1; x += 2) { s += Math.abs(gray[y * W + x + 1] - gray[y * W + x]); n++; }
    return n ? s / n : 0;
  }

  /* calls onFrame(canvas) for the image, or for a frame about every `step` seconds of a video */
  function eachFrame(file, step, onFrame) {
    var url = URL.createObjectURL(file), fin = function () { URL.revokeObjectURL(url); };
    if (!/^video\//.test(file.type)) {
      return new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () { try { onFrame(fitCanvas(im, im.naturalWidth, im.naturalHeight)); res(); } catch (e) { rej(e); } };
        im.onerror = function () { rej(new Error("This image could not be read.")); };
        im.src = url;
      }).then(function (v) { fin(); return v; }, function (e) { fin(); throw e; });
    }
    return new Promise(function (res, rej) {
      var v = document.createElement("video"), t = 0, timer = 0;
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
      v.onerror = function () { rej(new Error("This video could not be read by your browser.")); };
      function next() {
        clearTimeout(timer);
        var d = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
        if (!d || t > d || t / step > 400) return res();
        var at = Math.min(t, Math.max(0, d - 0.05)); t += step;
        timer = setTimeout(next, 4000);
        v.currentTime = at;
      }
      v.onloadedmetadata = function () {
        if (!(isFinite(v.duration) && v.duration > 0)) { try { onFrame(fitCanvas(v, v.videoWidth, v.videoHeight)); } catch (e) { /* skip */ } return res(); }
        next();
      };
      v.onseeked = function () {
        try { onFrame(fitCanvas(v, v.videoWidth, v.videoHeight)); } catch (e) { /* skip frame */ }
        next();
      };
    }).then(function (x) { fin(); return x; }, function (e) { fin(); throw e; });
  }

  /* files -> [{id, s, thumb, alts}] of maxed heroes across every file and frame, one entry per hero */
  function scanRosters(files, onProgress) {
    files = Array.prototype.slice.call(files);
    return loadTemplates().then(function (tp) {
      var clusters = [], k = 0;
      function frame(cvs, sharpRef) {
        var ctx = cvs.getContext("2d", { willReadFrequently: true }), img = ctx.getImageData(0, 0, cvs.width, cvs.height);
        if (sharpRef) {
          var sp = sharpness(grayOf(img), cvs.width, cvs.height);
          if (sp < sharpRef.max * 0.6) return;
          if (sp > sharpRef.max) sharpRef.max = sp;
        }
        scanImageData(img, tp, MS.IDS).forEach(function (f) {
          if (addSighting(clusters, f)) f.thumb = thumbOf(cvs, f.rect);
        });
      }
      return files.reduce(function (p, file) {
        return p.then(function () {
          var isVid = /^video\//.test(file.type), ref = isVid ? { max: 0 } : null;
          return eachFrame(file, 0.6, function (c) { frame(c, ref); }).then(function () { k++; if (onProgress) onProgress(k, files.length); });
        });
      }, Promise.resolve()).then(function () {
        return resolveClusters(clusters).map(function (r) { return { id: r.id, s: r.s, alts: r.alts, thumb: r.thumb }; });
      });
    });
  }

  /* ---------- tree lattice ---------- */
  function lattice(region, flip) {
    var pts = [];
    for (var t = 0; t < 6; t++) {
      var row = flip ? 5 - t : t;
      var y = region.t + (row + 0.5) / 6 * (region.b - region.t);
      for (var i = 0; i < MS.TIERS[t]; i++) {
        pts.push({ slot: MS.slotOf(t, i), x: region.l + (i + 0.5) / MS.TIERS[t] * (region.r - region.l), y: y });
      }
    }
    return pts;
  }
  /* region in 0..1 fractions; returns [{slot,x,y,score,on}] */
  function sampleTree(cv, region, flip) {
    var c = cv.getContext("2d", { willReadFrequently: true });
    var rad = Math.max(3, Math.round(0.035 * Math.min(cv.width * (region.r - region.l), cv.height * (region.b - region.t))));
    return lattice(region, flip).map(function (p) {
      var cx = Math.round(p.x * cv.width), cy = Math.round(p.y * cv.height);
      var x0 = Math.max(0, cx - rad), y0 = Math.max(0, cy - rad);
      var w = Math.min(cv.width - x0, rad * 2), h = Math.min(cv.height - y0, rad * 2);
      var hit = 0, tot = 0;
      if (w > 0 && h > 0) {
        var d = c.getImageData(x0, y0, w, h).data;
        for (var i = 0; i < d.length; i += 4) {
          var q = hsv(d[i], d[i + 1], d[i + 2]);
          var gold = q[0] >= 30 && q[0] <= 60 && q[1] > 0.35 && q[2] > 0.6;
          if (gold || q[2] > 0.82) hit++;
          tot++;
        }
      }
      var score = tot ? hit / tot : 0;
      return { slot: p.slot, x: p.x, y: p.y, score: score, on: score > 0.35 };
    });
  }

  root.MSscan = { readFrames: readFrames, scanRosters: scanRosters, sampleTree: sampleTree, lattice: lattice };
  root.MSscanCore = { detectGrid: detectGrid, shimmerScore: shimmerScore, sampleGrid: sampleGrid, makeTemplate: makeTemplate, matchScore: matchScore, addSighting: addSighting, resolveClusters: resolveClusters, scanImageData: scanImageData, N: N };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MSscanCore;
})(typeof window !== "undefined" ? window : globalThis);
