/* Data model, hash codec and PNG card rendering. No innerHTML anywhere. */
(function (root) {
  "use strict";
  var HEROES = root.ROSTER_HEROES;
  var IDS = HEROES.map(function (h) { return h[0]; });
  var INDEX = {};
  IDS.forEach(function (id, i) { INDEX[id] = i; });
  /* Display order: grouped by race, original order within a race. Indexes in HEROES (used by share links) never change. */
  var RACE_ORDER = (root.ROSTER_RACES || []).map(function (r) { return r[0]; });
  var ORDER = IDS.map(function (_, i) { return i; }).sort(function (a, b) {
    return RACE_ORDER.indexOf(HEROES[a][2]) - RACE_ORDER.indexOf(HEROES[b][2]) || a - b;
  });
  /* Legacy r1 links were made when the roster had exactly 76 heroes; the heroes added later are unset. */
  var R1_LEN = 76;
  /* Skill Board: every branch has its own 22 node board (rows of 2-4-4-4-4-4). Row caps are shared by all branches: 2-3-2-3-2-1 = 13 points. */
  var CAPS = [2, 3, 2, 3, 2, 1];
  var COLS = [2, 4, 4, 4, 4, 4];
  var OFFSET = [0, 2, 6, 10, 14, 18];
  var PER = 22;
  var BRANCHES = ["beast", "overlord", "ancient"];
  var SLOTS = PER * BRANCHES.length;
  var TOTAL = 13;
  var BNAME = { beast: "Beast", overlord: "Overlord", ancient: "Ancient" };
  var BCOL = { beast: "#b4524a", overlord: "#4f7fb3", ancient: "#5f9a68" };
  var LEGACY_SLOTS = 13, LEGACY_OFFSET = [0, 2, 5, 7, 10, 12], LEGACY_ROW = [2, 3, 2, 3, 2, 1];

  /* nodes: flat array of 66 flags, branch b (0 based) owns nodes[b * 22 ... b * 22 + 21]; within a branch: row offset + column. */
  function slotOf(t, i) { return OFFSET[t] + i; }
  function rowOf(k) { for (var t = 5; t >= 0; t--) if (k >= OFFSET[t]) return t; return 0; }
  function posName(t, i) { return "Row " + (t + 1) + " Col " + (i + 1); }
  function slotName(k) { var t = rowOf(k); return posName(t, k - OFFSET[t]); }
  function nodeAt(nodes, b, t, i) { return nodes[b * PER + OFFSET[t] + i] ? 1 : 0; }

  function blankHero() { return { lv: 0, nodes: zeros(SLOTS), path: zeros(6) }; }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  function int(v, lo, hi) { v = Math.floor(Number(v)); if (!isFinite(v) || v < lo) return lo; return v > hi ? hi : v; }

  /* Older data: 13 values (0 none, 1 beast, 2 overlord, 3 ancient), one branch per position. Moves every point to the same row and column of its branch board. */
  function migrateNodes(a) {
    var out = zeros(SLOTS);
    for (var t = 0; t < 6; t++) for (var i = 0; i < LEGACY_ROW[t]; i++) {
      var v = int(a[LEGACY_OFFSET[t] + i], 0, 3);
      if (v > 0) out[(v - 1) * PER + OFFSET[t] + i] = 1;
    }
    return out;
  }
  /* At most 2 branches (the smallest one is dropped), then every row is limited to its shared cap. */
  function sanitizeNodes(a) {
    var out = zeros(SLOTS), cnt = [0, 0, 0], i, b, t;
    if (Array.isArray(a) && a.length === LEGACY_SLOTS) a = migrateNodes(a);
    for (i = 0; i < SLOTS; i++) { var v = Array.isArray(a) && a[i] ? 1 : 0; out[i] = v; if (v) cnt[Math.floor(i / PER)]++; }
    var used = [0, 1, 2].filter(function (x) { return cnt[x] > 0; });
    if (used.length > 2) {
      used.sort(function (x, y) { return cnt[y] - cnt[x] || x - y; });
      for (i = 0; i < PER; i++) out[used[2] * PER + i] = 0;
    }
    for (t = 0; t < 6; t++) {
      var n = 0;
      for (b = 0; b < 3; b++) for (i = 0; i < COLS[t]; i++) {
        var k = b * PER + OFFSET[t] + i;
        if (out[k]) { if (n >= CAPS[t]) out[k] = 0; else n++; }
      }
    }
    return out;
  }
  /* path: per row, 0 none or column plus 1, only where some branch has that node. */
  function sanitizePath(p, nodes) {
    var out = zeros(6);
    for (var t = 0; t < 6; t++) {
      var v = Array.isArray(p) ? int(p[t], 0, COLS[t]) : 0;
      if (v > 0 && rowHas(nodes, t, v - 1)) out[t] = v;
    }
    return out;
  }
  function rowHas(nodes, t, i) { return nodeAt(nodes, 0, t, i) + nodeAt(nodes, 1, t, i) + nodeAt(nodes, 2, t, i) > 0; }
  function sanitizeHero(h) {
    h = h && typeof h === "object" ? h : {};
    var nodes = sanitizeNodes(h.nodes);
    return { lv: int(h.lv, 0, 6), nodes: nodes, path: sanitizePath(h.path, nodes) };
  }
  function activeBranches(nodes) {
    return BRANCHES.filter(function (_, b) { return countBranch(nodes, b + 1) > 0; });
  }
  /* b is 1 based (1 beast, 2 overlord, 3 ancient) */
  function countBranch(nodes, b) { var n = 0; for (var i = 0; i < PER; i++) if (nodes[(b - 1) * PER + i]) n++; return n; }
  /* points used in a row, shared by all branches */
  function tierCount(nodes, t) { var n = 0; for (var b = 0; b < 3; b++) for (var i = 0; i < COLS[t]; i++) n += nodeAt(nodes, b, t, i); return n; }
  function total(nodes) { var n = 0; for (var i = 0; i < SLOTS; i++) if (nodes[i]) n++; return n; }
  function mapped(h) { return h.nodes.some(function (v) { return v > 0; }); }

  function sanitizeState(raw) {
    var out = {};
    var src = raw && typeof raw === "object" && raw.heroes && typeof raw.heroes === "object" ? raw.heroes : {};
    IDS.forEach(function (id) {
      if (Object.prototype.hasOwnProperty.call(src, id)) {
        var h = sanitizeHero(src[id]);
        if (h.lv > 0 || mapped(h)) out[id] = h;
      }
    });
    return out;
  }

  /* ---------- hash codec ---------- */
  function digits(a) { return a.join(""); }
  /* Legacy r1, r2 and b1 links are decode-only: their 13 value node lists are migrated onto the branch boards. */
  /* m3 compact: "m3" + base64url chars, each char holds two heroes (3 bits each, low bits = even index), trailing "A" (zero) chars trimmed.
     Mapped boards follow after "~" as comma list of "idx36.<b><mask36>[.<b><mask36>].path": one 22 bit mask per active branch
     (b is o, b or a; bit k is board node k), path is 6 digits. Older 13 digit entries "idx36.nodes.path" still decode (levels stay in the packed part). */
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var BKEY = "boa";
  function masks(nodes) {
    var out = [];
    for (var b = 0; b < 3; b++) {
      var m = 0;
      for (var i = 0; i < PER; i++) if (nodes[b * PER + i]) m += Math.pow(2, i);
      if (m) out.push(BKEY.charAt(b) + m.toString(36));
    }
    return out;
  }
  /* returns a flat 66 node array, or null when invalid */
  function parseMasks(list) {
    var nodes = zeros(SLOTS), seen = {};
    if (!list.length || list.length > 2) return null;
    for (var q = 0; q < list.length; q++) {
      var m = /^([boa])([0-9a-z]{1,5})$/.exec(list[q]);
      if (!m || seen[m[1]]) return null;
      seen[m[1]] = 1;
      var v = parseInt(m[2], 36), b = BKEY.indexOf(m[1]);
      if (!(v > 0 && v < Math.pow(2, PER))) return null;
      for (var i = 0; i < PER; i++) if (Math.floor(v / Math.pow(2, i)) % 2) nodes[b * PER + i] = 1;
    }
    return nodes;
  }
  function parseEntry(f) {
    if (f.length < 3 || f.length > 4 || !/^[0-9a-z]{1,2}$/.test(f[0])) return null;
    var pt = digitsToArr(f[f.length - 1], 6, 4), nd;
    if (!pt) return null;
    if (f.length === 3 && /^[0-3]{13}$/.test(f[1])) nd = digitsToArr(f[1], LEGACY_SLOTS, 3);
    else nd = parseMasks(f.slice(1, -1));
    var idx = parseInt(f[0], 36);
    if (!nd || !(idx >= 0 && idx < IDS.length)) return null;
    return { idx: idx, nodes: nd, path: pt };
  }
  function encodeCompact(heroes) {
    var lv = IDS.map(function (id) { var h = heroes[id]; return h ? int(h.lv, 0, 6) : 0; });
    var str = "", k;
    for (k = 0; k * 2 < lv.length; k++) str += B64.charAt(lv[2 * k] | ((lv[2 * k + 1] || 0) << 3));
    str = str.replace(/A+$/, "");
    var ent = [];
    IDS.forEach(function (id, i) {
      var h = heroes[id];
      if (h && mapped(h)) ent.push(i.toString(36) + "." + masks(h.nodes).join(".") + "." + digits(h.path));
    });
    return "m3" + str + (ent.length ? "~" + ent.join(",") : "");
  }
  function decodeCompact(body) {
    var sp = body.split("~");
    if (sp.length > 2 || !/^[A-Za-z0-9_-]*$/.test(sp[0]) || sp[0].length > Math.ceil(IDS.length / 2)) return null;
    var heroes = {}, k, c, j;
    for (k = 0; k < sp[0].length; k++) {
      c = B64.indexOf(sp[0].charAt(k));
      for (j = 0; j < 2; j++) {
        var lv = (c >> (3 * j)) & 7, ix = 2 * k + j;
        if (lv > 6) return null;
        if (ix >= IDS.length) { if (lv) return null; continue; }
        if (lv > 0) heroes[IDS[ix]] = { lv: lv, nodes: zeros(SLOTS), path: zeros(6) };
      }
    }
    if (sp.length === 2) {
      var ents = sp[1].split(",");
      if (!sp[1] || ents.length > IDS.length) return null;
      for (k = 0; k < ents.length; k++) {
        var en = parseEntry(ents[k].split("."));
        if (!en) return null;
        var base = heroes[IDS[en.idx]] || { lv: 0 };
        var hh = sanitizeHero({ lv: base.lv, nodes: en.nodes, path: en.path });
        if (hh.lv > 0 || mapped(hh)) heroes[IDS[en.idx]] = hh;
      }
    }
    return { type: "roster", heroes: heroes };
  }
  /* b2 single build: "b2" + idx36 + "." + lv + "." + masks + "." + path */
  function encodeBuild(id, h) {
    var m = masks(h.nodes);
    return "b2" + INDEX[id].toString(36) + "." + h.lv + "." + (m.length ? m.join(".") + "." : "") + digits(h.path);
  }
  function digitsToArr(s, n, max) {
    if (s.length !== n) return null;
    var a = [];
    for (var i = 0; i < n; i++) { var c = s.charCodeAt(i) - 48; if (c < 0 || c > max) return null; a.push(c); }
    return a;
  }
  /* returns null when invalid; otherwise a sanitized object */
  function decodeShare(hash) {
    try {
      var s = String(hash || "").replace(/^#/, "");
      if (s.length > 4000) return null;
      if (s.indexOf("m3") === 0) return decodeCompact(s.slice(2));
      if (s.indexOf("r2") === 0) {
        var r2 = {}, body = s.slice(2);
        var es = body ? body.split(",") : [];
        if (es.length > IDS.length) return null;
        for (var q = 0; q < es.length; q++) {
          var p = es[q].split(".");
          if ((p.length !== 2 && p.length !== 4) || !/^[0-9a-z]{1,2}$/.test(p[0]) || !/^[0-6]$/.test(p[1])) return null;
          var ix = parseInt(p[0], 36);
          if (!(ix >= 0 && ix < IDS.length) || Object.prototype.hasOwnProperty.call(r2, IDS[ix])) return null;
          var nd = zeros(LEGACY_SLOTS), pt = zeros(6);
          if (p.length === 4) { nd = digitsToArr(p[2], LEGACY_SLOTS, 3); pt = digitsToArr(p[3], 6, 3); if (!nd || !pt) return null; }
          var rh = sanitizeHero({ lv: +p[1], nodes: nd, path: pt });
          if (rh.lv > 0 || mapped(rh)) r2[IDS[ix]] = rh;
        }
        return { type: "roster", heroes: r2 };
      }
      if (s.indexOf("r1") === 0) {
        var parts = s.slice(2).split("~");
        if (parts.length !== 2 || !/^[0-6]+$/.test(parts[0]) || parts[0].length !== R1_LEN) return null;
        var heroes = {};
        IDS.forEach(function (id, i) {
          var lv = parts[0].charCodeAt(i) - 48;
          if (lv > 0) heroes[id] = { lv: lv, nodes: zeros(SLOTS), path: zeros(6) };
        });
        if (parts[1]) {
          var ents = parts[1].split(",");
          if (ents.length > IDS.length) return null;
          for (var k = 0; k < ents.length; k++) {
            var f = ents[k].split(".");
            if (f.length !== 3 || !/^[0-9a-z]{1,2}$/.test(f[0])) return null;
            var idx = parseInt(f[0], 36);
            var nodes = digitsToArr(f[1], LEGACY_SLOTS, 3), path = digitsToArr(f[2], 6, 3);
            if (!(idx >= 0 && idx < IDS.length) || !nodes || !path) return null;
            var id = IDS[idx];
            var base = heroes[id] || { lv: 0 };
            var hh = sanitizeHero({ lv: base.lv, nodes: nodes, path: path });
            if (hh.lv > 0 || mapped(hh)) heroes[id] = hh;
          }
        }
        return { type: "roster", heroes: heroes };
      }
      if (s.indexOf("b2") === 0) {
        var w = s.slice(2).split(".");
        if (w.length < 3 || w.length > 5 || !/^[0-9a-z]{1,2}$/.test(w[0]) || !/^[0-6]$/.test(w[1])) return null;
        var i3 = parseInt(w[0], 36), p3 = digitsToArr(w[w.length - 1], 6, 4);
        var mk = w.slice(2, -1), n3 = mk.length ? parseMasks(mk) : zeros(SLOTS);
        if (!(i3 >= 0 && i3 < IDS.length) || !n3 || !p3) return null;
        return { type: "build", id: IDS[i3], hero: sanitizeHero({ lv: +w[1], nodes: n3, path: p3 }) };
      }
      if (s.indexOf("b1") === 0) {
        var g = s.slice(2).split(".");
        if (g.length !== 4 || !/^[0-9a-z]{1,2}$/.test(g[0]) || !/^[0-6]$/.test(g[1])) return null;
        var i2 = parseInt(g[0], 36);
        var n2 = digitsToArr(g[2], LEGACY_SLOTS, 3), p2 = digitsToArr(g[3], 6, 3);
        if (!(i2 >= 0 && i2 < IDS.length) || !n2 || !p2) return null;
        return { type: "build", id: IDS[i2], hero: sanitizeHero({ lv: +g[1], nodes: n2, path: p2 }) };
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  /* ---------- PNG cards (canvas) ---------- */
  function loadImg(src) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = src;
    });
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function canvasBlob(cv) {
    return new Promise(function (res, rej) {
      try { cv.toBlob(function (b) { b ? res(b) : rej(new Error("no blob")); }, "image/png"); } catch (e) { rej(e); }
    });
  }
  function bg(c, W, H) {
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#2a1d10"); g.addColorStop(1, "#14100b");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = "#5a4a2e"; c.lineWidth = 3; rr(c, 6, 6, W - 12, H - 12, 18); c.stroke();
  }
  var FONT = '"Cinzel","Palatino Linotype",Georgia,serif';
  var SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

  function stats(heroes) {
    var s = { max: 0, part: 0, none: 0, trees: 0 };
    IDS.forEach(function (id) {
      var h = heroes[id], lv = h ? h.lv : 0;
      if (lv === 6) s.max++; else if (lv > 0) s.part++; else s.none++;
      if (h && mapped(h)) s.trees++;
    });
    return s;
  }

  var BICON = {
    beast: ["M5 3L9 21", "M11 2L13 21", "M18 3L16 21"],
    overlord: ["M3 18L5 7L9 12L12 5L15 12L19 7L21 18Z"],
    ancient: ["M5 19C5 9 11 4 20 4C20 13 15 19 5 19Z", "M5 19L14 10"]
  };
  var BTXT = { beast: "#e9a39b", overlord: "#9dc0e6", ancient: "#a4d4ab" };
  /* Branch icon + count pills, side by side along the bottom inside edge of a portrait. */
  function branchPills(c, hero, x, y, cell) {
    var list = BRANCHES.map(function (b, k) { return { b: b, n: countBranch(hero.nodes, k + 1) }; })
      .filter(function (p) { return p.n > 0; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 2);
    if (!list.length) return;
    var ph = 22, ic = 13, pad = 6, gp = 3, g = 4;
    c.font = "700 14px " + SANS;
    var ws = list.map(function (p) { return pad * 2 + ic + gp + c.measureText(String(p.n)).width; });
    var total = ws.reduce(function (a, b) { return a + b; }, 0) + g * (list.length - 1);
    var px = x + (cell - total) / 2, py = y + cell - 5 - ph;
    list.forEach(function (p, k) {
      c.fillStyle = "rgba(12,10,8,.82)"; rr(c, px, py, ws[k], ph, 11); c.fill();
      c.strokeStyle = BCOL[p.b]; c.lineWidth = 1.5; rr(c, px, py, ws[k], ph, 11); c.stroke();
      c.save(); c.translate(px + pad, py + (ph - ic) / 2); c.scale(ic / 24, ic / 24);
      c.strokeStyle = BTXT[p.b]; c.lineWidth = 2.4; c.lineCap = "round"; c.lineJoin = "round";
      BICON[p.b].forEach(function (d) { c.stroke(new Path2D(d)); });
      c.restore();
      c.fillStyle = BTXT[p.b]; c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText(String(p.n), px + pad + ic + gp, py + ph / 2 + 1);
      c.textBaseline = "alphabetic";
      px += ws[k] + g;
    });
  }

  function rosterCard(heroes) {
    var cols = 10, cell = 96, gap = 12, pad = 36;
    var rows = Math.ceil(IDS.length / cols);
    var W = pad * 2 + cols * cell + (cols - 1) * gap;
    var top = 150, H = top + rows * (cell + 28 + gap) + 56;
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var c = cv.getContext("2d");
    bg(c, W, H);
    c.fillStyle = "#e3b95b"; c.font = "700 40px " + FONT; c.textBaseline = "alphabetic";
    c.fillText("HERO MASTERY", pad, 66);
    var st = stats(heroes);
    c.fillStyle = "#f0e6d2"; c.font = "22px " + SANS;
    c.fillText("Maxed " + st.max + "   Partial " + st.part + "   No Mastery " + st.none + "   Trees mapped " + st.trees, pad, 108);
    return Promise.all(ORDER.map(function (k) { return loadImg("../tierlist/icons/" + IDS[k] + ".webp"); })).then(function (imgs) {
      ORDER.forEach(function (k, i) {
        var id = IDS[k];
        var h = heroes[id], lv = h ? h.lv : 0;
        var x = pad + (i % cols) * (cell + gap), y = top + Math.floor(i / cols) * (cell + 28 + gap);
        c.save(); rr(c, x, y, cell, cell, 10); c.clip();
        c.fillStyle = "#120e0a"; c.fillRect(x, y, cell, cell);
        if (imgs[i]) {
          if (lv === 0) c.globalAlpha = 0.45;
          var iw = imgs[i].width, ih = imgs[i].height, sd = Math.min(iw, ih) / 1.14;
          c.drawImage(imgs[i], (iw - sd) / 2, (ih - sd) * 0.35, sd, sd, x, y, cell, cell);
        }
        c.restore();
        c.lineWidth = lv === 6 ? 5 : 3;
        if (lv === 6) {
          var gr = c.createLinearGradient(x, y, x + cell, y + cell);
          ["#e25a5a", "#e6b04a", "#6fc46f", "#4fb3d9", "#8a6be0"].forEach(function (col, k) { gr.addColorStop(k / 4, col); });
          c.strokeStyle = gr;
        } else c.strokeStyle = lv > 0 ? "#d99a3a" : "#4d3f27";
        rr(c, x, y, cell, cell, 10); c.stroke();
        if (lv > 0 && lv < 6) {
          c.fillStyle = "rgba(20,16,11,.92)"; rr(c, x + cell - 36, y + 4, 32, 20, 10); c.fill();
          c.fillStyle = "#f3d98f"; c.font = "700 14px " + SANS; c.textAlign = "center";
          c.fillText(lv + "/6", x + cell - 20, y + 19); c.textAlign = "left";
        }
        if (h) branchPills(c, h, x, y, cell);
        c.fillStyle = lv ? "#f0e6d2" : "#a89a7c"; c.font = "15px " + SANS; c.textAlign = "center";
        c.fillText(HEROES[k][1], x + cell / 2, y + cell + 20, cell); c.textAlign = "left";
      });
      c.fillStyle = "#a89a7c"; c.font = "16px " + SANS;
      c.fillText("Unofficial fan-made tool, not affiliated with SOULS or Habby. Souls Organizer, Hero Mastery.", pad, H - 24);
      return canvasBlob(cv);
    });
  }

  function treeCard(id, h) {
    var W = 760, H = 900;
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var c = cv.getContext("2d");
    bg(c, W, H);
    var name = HEROES[IDS.indexOf(id)][1];
    c.fillStyle = "#e3b95b"; c.font = "700 36px " + FONT;
    c.fillText(name.toUpperCase(), 190, 78);
    c.fillStyle = "#f0e6d2"; c.font = "22px " + SANS;
    c.fillText("Mastery level " + h.lv + "/6", 190, 114);
    var act = activeBranches(h.nodes);
    c.fillStyle = "#a89a7c"; c.font = "18px " + SANS;
    c.fillText(act.length ? "Branches: " + act.map(function (b) { return BNAME[b] + " " + countBranch(h.nodes, BRANCHES.indexOf(b) + 1); }).join(", ") : "No branches mapped", 190, 144);
    return loadImg("../tierlist/icons/" + id + ".webp").then(function (im) {
      c.save(); rr(c, 40, 40, 120, 120, 14); c.clip(); c.fillStyle = "#120e0a"; c.fillRect(40, 40, 120, 120);
      if (im) c.drawImage(im, 0, 0, im.width, im.height, 40, 40, 120, 120);
      c.restore(); c.strokeStyle = "#c99a3b"; c.lineWidth = 3; rr(c, 40, 40, 120, 120, 14); c.stroke();
      var y0 = 220, step = 120, pts = [];
      for (var t = 0; t < 6; t++) {
        var y = y0 + t * step;
        c.strokeStyle = "#c99a3b"; c.lineWidth = 2; c.fillStyle = "#1a140e";
        c.save(); c.translate(90, y); c.rotate(Math.PI / 4); c.fillRect(-24, -24, 48, 48); c.strokeRect(-24, -24, 48, 48); c.restore();
        c.fillStyle = "#e3b95b"; c.font = "700 15px " + FONT; c.textAlign = "center";
        c.fillText("Lv " + (t + 1), 90, y - 2);
        c.fillStyle = "#f0e6d2"; c.font = "14px " + SANS; c.fillText(tierCount(h.nodes, t) + "/" + CAPS[t], 90, y + 16);
        c.textAlign = "left";
        var n = COLS[t], cap = CAPS[t];
        for (var i = 0; i < n; i++) {
          var x = 190 + (i + 0.5) * (540 / n), r = n === 2 ? 28 : 30;
          if (n === 2) x = 190 + (i + 1.5) * (540 / 4);
          var on = [0, 1, 2].filter(function (b) { return nodeAt(h.nodes, b, t, i); });
          c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
          c.fillStyle = on.length ? "#2a1f12" : "#17110a"; c.fill();
          c.lineWidth = on.length ? 4 : 2; c.strokeStyle = on.length ? BCOL[BRANCHES[on[0]]] : "#4d3f27";
          if (!on.length) c.setLineDash([6, 6]);
          c.stroke(); c.setLineDash([]);
          on.forEach(function (b, q) {
            var bx = x + 24 - q * 26;
            c.fillStyle = BCOL[BRANCHES[b]]; c.beginPath(); c.arc(bx, y - 24, 11, 0, Math.PI * 2); c.fill();
            c.fillStyle = "#fff"; c.font = "700 13px " + SANS; c.textAlign = "center";
            c.fillText(BNAME[BRANCHES[b]].charAt(0), bx, y - 19); c.textAlign = "left";
          });
          if (h.path[t] === i + 1) pts.push([x, y]);
        }
      }
      if (pts.length > 1) {
        c.strokeStyle = "#f3d98f"; c.lineWidth = 5; c.shadowColor = "rgba(243,217,143,.8)"; c.shadowBlur = 12;
        c.beginPath(); pts.forEach(function (p, k) { k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.stroke(); c.shadowBlur = 0;
      }
      c.fillStyle = "#a89a7c"; c.font = "15px " + SANS;
      c.fillText("Gold line is the active path. B Beast, O Overlord, A Ancient. Unofficial fan-made tool.", 40, H - 26);
      return canvasBlob(cv);
    });
  }

  root.MS = {
    IDS: IDS, ORDER: ORDER, HEROES: HEROES, INDEX: INDEX, CAPS: CAPS, COLS: COLS, PER: PER, OFFSET: OFFSET, SLOTS: SLOTS, TOTAL: TOTAL, BRANCHES: BRANCHES, BNAME: BNAME, BCOL: BCOL,
    slotOf: slotOf, rowOf: rowOf, nodeAt: nodeAt, rowHas: rowHas, total: total, posName: posName, slotName: slotName, blankHero: blankHero,
    sanitizeNodes: sanitizeNodes, sanitizePath: sanitizePath, sanitizeHero: sanitizeHero, sanitizeState: sanitizeState,
    activeBranches: activeBranches, countBranch: countBranch, tierCount: tierCount, mapped: mapped, stats: stats,
    encodeCompact: encodeCompact, encodeBuild: encodeBuild, decodeShare: decodeShare, rosterCard: rosterCard, treeCard: treeCard
  };
})(typeof window !== "undefined" ? window : globalThis);
