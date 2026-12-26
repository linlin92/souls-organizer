/* Client-side media import: video/screenshot frames, rainbow tile detection, tree lattice sampling.
   Everything runs in the browser with <video> and <canvas>. No network requests are made. */
(function (root) {
  "use strict";
  var MS = root.MS;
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

  /* returns [{x,y,w,h,hues}] for square-ish tiles whose border is a multi-hue, high saturation ring */
  function findMaxedTiles(cv) {
    var W = cv.width, H = cv.height;
    var px = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    var vivid = new Uint8Array(W * H), hue = new Uint8Array(W * H), i;
    for (i = 0; i < W * H; i++) {
      var q = hsv(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
      if (q[1] > 0.5 && q[2] > 0.55) { vivid[i] = 1; hue[i] = Math.floor(q[0] / 30) % 12; }
    }
    var seen = new Uint8Array(W * H), out = [], stack = [];
    for (var s = 0; s < W * H; s++) {
      if (!vivid[s] || seen[s]) continue;
      var x0 = W, y0 = H, x1 = 0, y1 = 0, cnt = 0;
      stack.length = 0; stack.push(s); seen[s] = 1;
      while (stack.length) {
        var p = stack.pop(), x = p % W, y = (p / W) | 0;
        cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var np = ny * W + nx;
          if (vivid[np] && !seen[np]) { seen[np] = 1; stack.push(np); }
        }
      }
      var w = x1 - x0 + 1, h = y1 - y0 + 1;
      if (cnt < 40 || w < 24 || h < 24 || w > W * 0.4 || h > H * 0.5) continue;
      var ar = w / h; if (ar < 0.6 || ar > 1.4) continue;
      var band = Math.max(2, Math.round(Math.min(w, h) * 0.08));
      var sides = [0, 0, 0, 0], hist = new Array(12).fill(0), tot = 0, a, b;
      for (a = 0; a < w; a++) for (b = 0; b < band; b++) {
        var top = vivid[(y0 + b) * W + x0 + a], bot = vivid[(y1 - b) * W + x0 + a];
        sides[0] += top; sides[1] += bot;
        if (top) { hist[hue[(y0 + b) * W + x0 + a]]++; tot++; }
        if (bot) { hist[hue[(y1 - b) * W + x0 + a]]++; tot++; }
      }
      for (a = 0; a < h; a++) for (b = 0; b < band; b++) {
        var lf = vivid[(y0 + a) * W + x0 + b], rt = vivid[(y0 + a) * W + x1 - b];
        sides[2] += lf; sides[3] += rt;
        if (lf) { hist[hue[(y0 + a) * W + x0 + b]]++; tot++; }
        if (rt) { hist[hue[(y0 + a) * W + x1 - b]]++; tot++; }
      }
      var fr = [sides[0] / (w * band), sides[1] / (w * band), sides[2] / (h * band), sides[3] / (h * band)];
      if (Math.min.apply(null, fr) < 0.5) continue;
      var bins = hist.filter(function (n) { return tot && n / tot >= 0.05; }).length;
      if (bins < 4) continue;
      out.push({ x: x0, y: y0, w: w, h: h, band: band, hues: bins });
    }
    return out;
  }

  /* ---------- portrait matching ---------- */
  var sigs = null;
  function signature(src, sx, sy, sw, sh) {
    var N = 6, cv = document.createElement("canvas"); cv.width = N; cv.height = N;
    var c = cv.getContext("2d", { willReadFrequently: true });
    c.drawImage(src, sx, sy, sw, sh, 0, 0, N, N);
    var d = c.getImageData(0, 0, N, N).data, v = [], sum = 0, i;
    for (i = 0; i < N * N; i++) { v.push(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); sum += d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]; }
    var m = sum / v.length || 1;
    return v.map(function (n) { return n / m; });
  }
  function loadSigs() {
    if (sigs) return Promise.resolve(sigs);
    return Promise.all(MS.IDS.map(function (id) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { try { res(signature(im, 0, im.height * 0.05, im.width, im.width)); } catch (e) { res(null); } };
        im.onerror = function () { res(null); };
        im.src = "../tierlist/icons/" + id + ".webp";
      });
    })).then(function (a) { sigs = a; return a; });
  }
  function inner(t) {
    var ins = t.band * 2, w = t.w - ins * 2;
    return [t.x + ins, t.y + ins, w, Math.min(w, t.h - ins * 2)];
  }
  function matchTile(cv, t) {
    var r = inner(t);
    if (r[2] < 4 || r[3] < 4) return [];
    var s = signature(cv, r[0], r[1], r[2], r[3]);
    var res = [];
    sigs.forEach(function (g, i) {
      if (!g) return;
      var d = 0; for (var k = 0; k < s.length; k++) { var e = s[k] - g[k]; d += e * e; }
      res.push({ id: MS.IDS[i], d: d });
    });
    res.sort(function (a, b) { return a.d - b.d; });
    return res.slice(0, 3);
  }
  function cropCanvas(cv, t) {
    var r = inner(t), c = document.createElement("canvas"); c.width = 52; c.height = 52;
    if (r[2] > 0 && r[3] > 0) c.getContext("2d").drawImage(cv, r[0], r[1], r[2], r[3], 0, 0, 52, 52);
    return c;
  }

  /* file -> [{id, thumb}] of heroes that look maxed (one entry per hero, best match kept) */
  function scanRoster(file) {
    return Promise.all([readFrames(file, 14), loadSigs()]).then(function (r) {
      var frames = r[0], best = {};
      frames.forEach(function (cv) {
        findMaxedTiles(cv).slice(0, 80).forEach(function (t) {
          var m = matchTile(cv, t)[0];
          if (!m) return;
          if (!best[m.id] || m.d < best[m.id].d) best[m.id] = { id: m.id, d: m.d, thumb: cropCanvas(cv, t) };
        });
      });
      return Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 40);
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

  root.MSscan = { readFrames: readFrames, findMaxedTiles: findMaxedTiles, scanRoster: scanRoster, sampleTree: sampleTree, lattice: lattice };
})(window);
