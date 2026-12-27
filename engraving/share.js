/* Heroes Engraving and EE: data model, costs, compact share codec and PNG roster card. No innerHTML anywhere. */
(function (root) {
  "use strict";
  var HEROES = root.ROSTER_HEROES;
  var IDS = HEROES.map(function (h) { return h[0]; });
  var INDEX = {};
  IDS.forEach(function (id, i) { INDEX[id] = i; });
  var RACE_ORDER = (root.ROSTER_RACES || []).map(function (r) { return r[0]; });
  /* Display order: grouped by race, roster order within a race. Share links use roster indexes. */
  var ORDER = IDS.map(function (_, i) { return i; }).sort(function (a, b) {
    return RACE_ORDER.indexOf(HEROES[a][2]) - RACE_ORDER.indexOf(HEROES[b][2]) || a - b;
  });

  var ENG_TIERS = [0, 10, 20, 30, 40];
  var EE_LEVELS = [null, 0, 1, 2, 3];
  /* Race icon fit inside each frame hex cavity: center x, center y, width, as fractions of the frame image. Mirrored in style.css. */
  var FRAME_FIT = {
    0: [0.48, 0.38, 0.68, [[.473,.097],[.747,.235],[.747,.49],[.452,.617],[.171,.49],[.171,.235]]],
    10: [0.45, 0.36, 0.66, [[.473,.097],[.747,.235],[.747,.49],[.452,.617],[.171,.49],[.171,.235]]],
    20: [0.46, 0.37, 0.66, [[.459,.121],[.747,.238],[.747,.471],[.466,.573],[.171,.471],[.171,.238]]],
    30: [0.42, 0.37, 0.60, [[.419,.121],[.681,.238],[.681,.471],[.425,.573],[.156,.471],[.156,.238]]],
    40: [0.42, 0.365, 0.58, [[.416,.153],[.657,.255],[.657,.468],[.421,.56],[.185,.468],[.185,.255]]]
  };
  var EE_LABEL = ["None", "EE0", "EE1", "EE2", "EE3"];
  /* Costs per step. */
  var ENG_STEPS = [
    { from: 0, to: 10, marks: 0, apples: 162, eggs: 0 },
    { from: 10, to: 20, marks: 0, apples: 370, eggs: 10 },
    { from: 20, to: 30, marks: 0, apples: 570, eggs: 30 },
    { from: 30, to: 40, marks: 0, apples: 770, eggs: 60 }
  ];
  /* from and to are EE levels, null means None. */
  var EE_STEPS = [
    { from: null, to: 0, label: "Initial unlock", marks: 1000, apples: 0, eggs: 0 },
    { from: 0, to: 1, marks: 1500, apples: 100, eggs: 0 },
    { from: 1, to: 2, marks: 2000, apples: 100, eggs: 5 },
    { from: 2, to: 3, marks: 2500, apples: 100, eggs: 10 }
  ];
  var TARGETS = [
    { id: "e10", label: "+10", eng: 10, ee: undefined },
    { id: "e20", label: "+20", eng: 20, ee: undefined },
    { id: "e30", label: "+30", eng: 30, ee: undefined },
    { id: "e40", label: "+40", eng: 40, ee: undefined },
    { id: "e40ee", label: "e40 + EE", eng: 40, ee: 3 }
  ];

  function int(v, lo, hi) { v = Math.floor(Number(v)); if (!isFinite(v) || v < lo) return lo; return v > hi ? hi : v; }
  function blankHero() { return { eng: 0, ee: null, goal: false }; }
  function sanitizeHero(h) {
    h = h && typeof h === "object" ? h : {};
    var eng = ENG_TIERS.indexOf(h.eng) >= 0 ? h.eng : 0;
    var ee = h.ee === null || h.ee === undefined ? null : (typeof h.ee === "number" && h.ee >= 0 && h.ee <= 3 && Math.floor(h.ee) === h.ee ? h.ee : null);
    return { eng: eng, ee: ee, goal: h.goal === true };
  }
  function isBlank(h) { return h.eng === 0 && h.ee === null && !h.goal; }
  function sanitizeState(raw) {
    var out = {};
    var src = raw && typeof raw === "object" && raw.heroes && typeof raw.heroes === "object" ? raw.heroes : {};
    IDS.forEach(function (id) {
      if (Object.prototype.hasOwnProperty.call(src, id)) {
        var h = sanitizeHero(src[id]);
        if (!isBlank(h)) out[id] = h;
      }
    });
    return out;
  }

  function sum(steps) {
    var t = { marks: 0, apples: 0, eggs: 0 };
    steps.forEach(function (s) { t.marks += s.marks; t.apples += s.apples; t.eggs += s.eggs; });
    return t;
  }
  function eeIdx(ee) { return ee === null || ee === undefined ? -1 : ee; }
  function targetById(id) { for (var i = 0; i < TARGETS.length; i++) if (TARGETS[i].id === id) return TARGETS[i]; return null; }
  /* Remaining materials from the hero's current state to a target (id or target object). Unknown target gives null. */
  function remaining(hero, target) {
    var t = typeof target === "string" ? targetById(target) : target;
    if (!t) return null;
    var h = sanitizeHero(hero);
    var engSteps = ENG_STEPS.filter(function (s) { return s.from >= h.eng && s.to <= t.eng; });
    var eeSteps = t.ee === undefined ? [] : EE_STEPS.filter(function (s) { return eeIdx(s.to) > eeIdx(h.ee) && s.to <= t.ee; });
    return sum(engSteps.concat(eeSteps));
  }
  function totalEngraving() { return sum(ENG_STEPS); }
  function totalEE() { return sum(EE_STEPS); }

  function stats(heroes) {
    var s = { engraved: 0, max: 0, ee: 0, ee3: 0, goals: 0 };
    IDS.forEach(function (id) {
      var h = heroes[id]; if (!h) return;
      if (h.eng > 0) s.engraved++;
      if (h.eng === 40) s.max++;
      if (h.ee !== null) s.ee++;
      if (h.ee === 3) s.ee3++;
      if (h.goal) s.goals++;
    });
    return s;
  }

  /* ---------- compact share codec ----------
     "e1" + one base64url char per hero in roster order. Char value = (engIndex * 5 + eeCode) + 25 * goal,
     engIndex 0..4, eeCode 0 for None or ee + 1 (so 0..4), giving 0..49. Trailing "A" (zero) chars are trimmed. */
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  /* ---------- Hero Mastery overlay ----------
     Map of id -> lv 1..6 (unmapped or 0 means none). Parsed from the Hero Mastery app's saved data. */
  function parseMasteryMap(raw) {
    var out = {};
    try {
      var d = typeof raw === "string" ? JSON.parse(raw) : raw;
      var src = d && typeof d === "object" && d.heroes && typeof d.heroes === "object" ? d.heroes : null;
      if (!src) return out;
      IDS.forEach(function (id) {
        if (!Object.prototype.hasOwnProperty.call(src, id)) return;
        var e = src[id], lv = e && typeof e === "object" ? e.lv : NaN;
        if (typeof lv !== "number" || !isFinite(lv)) return;
        lv = Math.floor(lv);
        if (lv >= 1) out[id] = lv > 6 ? 6 : lv;
      });
    } catch (e) { /* missing or corrupt */ }
    return out;
  }
  /* One digit 0..6 per hero in roster order, trailing zeros trimmed. */
  function encodeMastery(map) {
    var s = "";
    IDS.forEach(function (id) { var v = map && map[id]; s += typeof v === "number" && v >= 1 ? Math.min(6, Math.floor(v)) : 0; });
    return s.replace(/0+$/, "");
  }
  /* Returns a map, or null when the text is malformed. */
  function decodeMastery(txt) {
    if (txt.length > IDS.length || /[^0-6]/.test(txt)) return null;
    var out = {};
    for (var i = 0; i < txt.length; i++) { var v = +txt.charAt(i); if (v) out[IDS[i]] = v; }
    return out;
  }

  /* Optional mastery map adds "." + digits, only when at least one hero has mastery. */
  function encodeCompact(heroes, mastery) {
    var s = "";
    IDS.forEach(function (id) {
      var h = heroes[id] ? sanitizeHero(heroes[id]) : blankHero();
      s += B64.charAt(ENG_TIERS.indexOf(h.eng) * 5 + (h.ee === null ? 0 : h.ee + 1) + (h.goal ? 25 : 0));
    });
    var m = mastery ? encodeMastery(mastery) : "";
    return "e1" + s.replace(/A+$/, "") + (m ? "." + m : "");
  }
  /* Returns { type: "roster", heroes, mastery } (mastery is {} for plain links) or null when invalid. */
  function decodeShare(hash) {
    try {
      var s = String(hash || "").replace(/^#/, "");
      if (s.indexOf("e1") !== 0) return null;
      var body = s.slice(2), mastery = {}, dot = body.indexOf(".");
      if (dot >= 0) {
        mastery = decodeMastery(body.slice(dot + 1));
        if (!mastery) return null;
        body = body.slice(0, dot);
      }
      if (body.length > IDS.length) return null;
      var heroes = {};
      for (var i = 0; i < body.length; i++) {
        var v = B64.indexOf(body.charAt(i));
        if (v < 0 || v > 49) return null;
        var goal = v >= 25; if (goal) v -= 25;
        var h = { eng: ENG_TIERS[Math.floor(v / 5)], ee: v % 5 === 0 ? null : v % 5 - 1, goal: goal };
        if (!isBlank(h)) heroes[IDS[i]] = h;
      }
      return { type: "roster", heroes: heroes, mastery: mastery };
    } catch (e) { return null; }
  }

  /* ---------- canvas drawing ---------- */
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
  /* Lit diamonds on the EE crest: None = no crest (0), EE0 = 0, EE1 = 1, EE2 = 2, EE3 = 3. */
  function crestLit(ee) { return ee === null || ee === undefined ? 0 : Math.max(0, Math.min(3, ee)); }
  /* EE crest: dark trapezoid with 3 diamonds, n of them lit. Centered on cx, top at y, width w. */
  function drawCrest(c, cx, y, w, n) {
    var h = w * 0.42, x = cx - w / 2, inset = w * 0.1;
    c.save();
    c.beginPath(); c.moveTo(x + inset, y); c.lineTo(x + w - inset, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath();
    c.fillStyle = "rgba(12,14,22,.94)"; c.fill(); c.lineWidth = Math.max(1, w * 0.02); c.strokeStyle = "rgba(150,190,240,.7)"; c.stroke();
    var d = w * 0.2, gap = w * 0.27;
    for (var k = 0; k < 3; k++) {
      var dx = cx + (k - 1) * gap, dy = y + h / 2, lit = k < n;
      c.beginPath(); c.moveTo(dx, dy - d / 2); c.lineTo(dx + d / 2, dy); c.lineTo(dx, dy + d / 2); c.lineTo(dx - d / 2, dy); c.closePath();
      if (lit) {
        c.shadowColor = "rgba(150,210,255,.95)"; c.shadowBlur = w * 0.12;
        var g = c.createLinearGradient(dx, dy - d / 2, dx, dy + d / 2);
        g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#7fb8ff"); c.fillStyle = g;
      } else { c.shadowBlur = 0; c.fillStyle = "#26303f"; }
      c.fill(); c.shadowBlur = 0;
    }
    c.restore();
  }
  function rainbow(c, x, y, w, h, r, lw) {
    var gr = c.createLinearGradient(x, y, x + w, y + h);
    ["#e25a5a", "#e6b04a", "#6fc46f", "#4fb3d9", "#8a6be0"].forEach(function (col, k) { gr.addColorStop(k / 4, col); });
    c.save(); c.lineWidth = lw; c.strokeStyle = gr; rr(c, x + lw / 2, y + lw / 2, w - lw, h - lw, r); c.stroke(); c.restore();
  }
  function drawHero(c, cell, x, y, hero, id, race, imgs, lv) {
    var r = cell * 0.14;
    c.save(); rr(c, x, y, cell, cell, r); c.clip();
    c.fillStyle = "#1c150d"; c.fillRect(x, y, cell, cell);
    if (imgs.portrait) c.drawImage(imgs.portrait, x, y, cell, cell);
    c.restore();
    if (lv === 6) rainbow(c, x, y, cell, cell, r, Math.max(2, cell * 0.04));
    else { c.save(); c.lineWidth = 2; c.strokeStyle = "#4d3f27"; rr(c, x + 1, y + 1, cell - 2, cell - 2, r); c.stroke(); c.restore(); }
    var fw = cell * 0.4;
    if (imgs.frame) {
      var fh = fw * imgs.frame.height / imgs.frame.width;
      if (imgs.race) {
        var ft = FRAME_FIT[hero.eng] || FRAME_FIT[0], rs = fw * ft[2], rx = x + 2 + fw * ft[0] - rs / 2, ry = y + 2 + fh * ft[1] - rs / 2;
        var fx = x + 2, fy = y + 2, pg = ft[3];
        c.save(); c.beginPath();
        for (var pi = 0; pi < pg.length; pi++) { if (pi) c.lineTo(fx + fw * pg[pi][0], fy + fh * pg[pi][1]); else c.moveTo(fx + fw * pg[pi][0], fy + fh * pg[pi][1]); }
        c.closePath(); c.clip();
        c.fillStyle = "#191b22"; c.fillRect(fx, fy, fw, fh);
        c.drawImage(imgs.race, rx, ry, rs, rs);
        c.restore();
      }
      c.drawImage(imgs.frame, x + 2, y + 2, fw, fh);
    }
    if (hero.ee !== null) drawCrest(c, x + cell / 2, y + 2, cell * 0.36, crestLit(hero.ee));
    if (hero.eng > 0) {
      var txt = "+" + hero.eng, fs = Math.round(cell * 0.17);
      c.font = "700 " + fs + "px system-ui,sans-serif";
      var tw = c.measureText(txt).width + cell * 0.1, bh = fs * 1.35;
      c.fillStyle = "rgba(12,10,8,.88)"; rr(c, x + 3, y + cell - bh - 3, tw, bh, bh / 2); c.fill();
      c.fillStyle = "#f3d98f"; c.textBaseline = "middle"; c.textAlign = "left"; c.fillText(txt, x + 3 + cell * 0.05, y + cell - bh / 2 - 3);
    }
    if (lv >= 1 && lv <= 5) {
      var mt = lv + "/6", mf = Math.round(cell * 0.15);
      c.font = "700 " + mf + "px system-ui,sans-serif";
      var mw = c.measureText(mt).width + cell * 0.1, mh = mf * 1.35;
      c.fillStyle = "rgba(12,10,8,.88)"; rr(c, x + cell - mw - 3, y + cell - mh - 3, mw, mh, mh / 2); c.fill();
      c.strokeStyle = "#c99a3b"; c.lineWidth = 1; c.stroke();
      c.fillStyle = "#f3d98f"; c.textBaseline = "middle"; c.textAlign = "center"; c.fillText(mt, x + cell - mw / 2 - 3, y + cell - mh / 2 - 3);
      c.textAlign = "left";
    }
  }
  /* Discord roster card: every hero in display order. */
  function rosterCard(heroes, mastery) {
    mastery = mastery || {};
    var cols = 10, cell = 96, gap = 12, padX = 28, top = 150, nameH = 22;
    var n = ORDER.length, rows = Math.ceil(n / cols);
    var W = padX * 2 + cols * cell + (cols - 1) * gap, H = top + rows * (cell + nameH + gap) + 56;
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var c = cv.getContext("2d");
    var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#2a1d10"); g.addColorStop(1, "#14100b");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.textBaseline = "alphabetic"; c.textAlign = "left";
    c.fillStyle = "#e3b95b"; c.font = "700 34px Georgia,serif"; c.fillText("HEROES ENGRAVING AND EE", padX, 54);
    var st = stats(heroes);
    var items = [[st.engraved, "Engraved"], [st.max, "+40 Max"], [st.ee, "EE Unlocked"], [st.ee3, "EE3"], [st.goals, "Goals"]];
    var bw = 150, bx = padX;
    items.forEach(function (it) {
      c.fillStyle = "rgba(32,25,18,.9)"; rr(c, bx, 78, bw, 52, 10); c.fill();
      c.strokeStyle = "#4d3f27"; c.lineWidth = 1; rr(c, bx, 78, bw, 52, 10); c.stroke();
      c.fillStyle = "#e3b95b"; c.font = "700 22px Georgia,serif"; c.fillText(String(it[0]), bx + 12, 102);
      c.fillStyle = "#a89a7c"; c.font = "13px system-ui,sans-serif"; c.fillText(it[1], bx + 12, 121);
      bx += bw + 12;
    });
    var jobs = ORDER.map(function (k) {
      var h = HEROES[k], hero = heroes[h[0]] || blankHero();
      return Promise.all([loadImg("../tierlist/icons/" + h[0] + ".webp"), loadImg("icons/eng-" + hero.eng + ".png"), loadImg("../icons/race/" + h[2] + ".png")]);
    });
    return Promise.all(jobs).then(function (all) {
      ORDER.forEach(function (k, i) {
        var h = HEROES[k], hero = heroes[h[0]] || blankHero();
        var x = padX + (i % cols) * (cell + gap), y = top + Math.floor(i / cols) * (cell + nameH + gap);
        drawHero(c, cell, x, y, hero, h[0], h[2], { portrait: all[i][0], frame: all[i][1], race: all[i][2] }, mastery[h[0]] || 0);
        c.fillStyle = hero.eng || hero.ee !== null ? "#f0e6d2" : "#a89a7c"; c.font = "13px system-ui,sans-serif"; c.textAlign = "center";
        c.fillText(h[1], x + cell / 2, y + cell + 16, cell); c.textAlign = "left";
      });
      c.fillStyle = "#a89a7c"; c.font = "13px system-ui,sans-serif";
      c.fillText("Souls Organizer, Heroes Engraving and EE tracker. Unofficial fan-made tool.", padX, H - 24);
      return canvasBlob(cv);
    });
  }

  var api = {
    crestLit: crestLit, drawCrest: drawCrest,
    IDS: IDS, INDEX: INDEX, ORDER: ORDER, HEROES: HEROES, ENG_TIERS: ENG_TIERS, EE_LEVELS: EE_LEVELS, EE_LABEL: EE_LABEL, FRAME_FIT: FRAME_FIT,
    ENG_STEPS: ENG_STEPS, EE_STEPS: EE_STEPS, TARGETS: TARGETS,
    blankHero: blankHero, sanitizeHero: sanitizeHero, sanitizeState: sanitizeState, isBlank: isBlank, stats: stats,
    remaining: remaining, targetById: targetById, totalEngraving: totalEngraving, totalEE: totalEE,
    parseMasteryMap: parseMasteryMap, encodeMastery: encodeMastery,
    encodeCompact: encodeCompact, decodeShare: decodeShare, rosterCard: rosterCard
  };
  root.EE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
