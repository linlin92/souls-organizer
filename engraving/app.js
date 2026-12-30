/* Heroes Engraving and EE tracker: roster, editor with cost calculator, share, backup. */
(function () {
  "use strict";
  var EE = window.EE;
  var KEY = "souls_engraving_ee_v1";

  function h(tag, props, kids) {
    var e = document.createElement(tag);
    for (var k in (props || {})) {
      var v = props[k];
      if (v === false || v == null) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  var $ = function (id) { return document.getElementById(id); };
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  var toastTimer = 0;
  function toast(msg) {
    var old = document.querySelector(".toast"); if (old) old.remove();
    var t = h("div", { class: "toast", role: "status", text: msg }); document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.remove(); }, 3600);
  }
  function fmt(n) { return n.toLocaleString("en-US"); }

  /* ---------- state ---------- */
  var state = { heroes: {} };
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) state.heroes = EE.sanitizeState(JSON.parse(raw));
  } catch (e) { state.heroes = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ heroes: state.heroes })); } catch (e) { /* storage blocked */ } }

  /* Hero Mastery overlay: toggle remembered in localStorage, data read from the Hero Mastery app's saved roster. */
  var MKEY = "souls-mastery-v1", TKEY = KEY + "_showmastery";
  var showMastery = false;
  try { showMastery = localStorage.getItem(TKEY) === "1"; } catch (e) { showMastery = false; }
  function readMastery() { try { return EE.parseMasteryMap(localStorage.getItem(MKEY)); } catch (e) { return {}; } }
  /* Shared links carry their own mastery data. Otherwise the user's saved data, only while the toggle is on. */
  function activeMastery() { return ro() ? (view.shared.mastery || {}) : showMastery ? readMastery() : {}; }
  var mmap = {};
  function masteryLv(id) { return mmap[id] || 0; }

  var view = { status: [], race: [], q: "", shared: null, editId: null, target: "e40ee" };
  function ro() { return !!view.shared; }
  function src() { return view.shared ? view.shared.heroes : state.heroes; }
  function getHero(id) { return src()[id] || EE.blankHero(); }
  function heroName(id) { return EE.HEROES[EE.INDEX[id]][1]; }
  function heroRace(id) { return EE.HEROES[EE.INDEX[id]][2]; }
  function iconUrl(id) { return "../tierlist/icons/" + id + ".webp"; }
  function edit(id, fn) {
    if (ro()) return;
    var cur = Object.assign({}, getHero(id));
    fn(cur);
    cur = EE.sanitizeHero(cur);
    if (EE.isBlank(cur)) delete state.heroes[id]; else state.heroes[id] = cur;
    save(); render();
  }

  /* ---------- portrait pieces ---------- */
  function frameEl(eng, race) {
    return h("span", { class: "fr", "data-e": String(eng), "aria-hidden": "true" }, [
      h("img", { class: "f", src: "icons/eng-" + eng + ".png", alt: "" }),
      h("span", { class: "rc" }, [h("img", { class: "r", src: "../icons/race/" + race + ".png", alt: "" })])
    ]);
  }
  function crestEl(ee) {
    var d = [];
    for (var k = 0; k < 3; k++) d.push(h("i", { class: k < EE.crestLit(ee) ? "on" : null }));
    return h("span", { class: "crest", "aria-hidden": "true" }, d);
  }
  function badgeEl(eng) { return eng > 0 ? h("span", { class: "eb", "aria-hidden": "true", text: "+" + eng }) : null; }
  function heroDesc(id, hero) {
    var lv = masteryLv(id);
    return heroName(id) + ", engraving +" + hero.eng + ", EE " + (hero.ee === null ? "none" : "level " + hero.ee) + (lv ? ", mastery " + lv + " of 6" : "") + (hero.goal ? ", in goals" : "");
  }
  function masteryBadgeEl(lv) { return lv >= 1 && lv <= 5 ? h("span", { class: "mb", "aria-hidden": "true", text: lv + "/6" }) : null; }
  function fillPortrait(box, id, hero, goalMark) {
    box.appendChild(h("img", { class: "hp", src: iconUrl(id), alt: "", loading: "lazy", width: "76", height: "76" }));
    box.appendChild(frameEl(hero.eng, heroRace(id)));
    if (hero.ee !== null) box.appendChild(crestEl(hero.ee));
    var b = badgeEl(hero.eng); if (b) box.appendChild(b);
    var mb = masteryBadgeEl(masteryLv(id)); if (mb) box.appendChild(mb);
    if (goalMark && hero.goal) box.appendChild(h("span", { class: "goalmark", "aria-hidden": "true", text: "★" }));
  }

  /* ---------- modal ---------- */
  var modal = null;
  function closeModal() {
    if (!modal) return;
    document.removeEventListener("keydown", modal.key);
    modal.el.remove();
    var back = modal.back; modal = null;
    if (back && back.focus) try { back.focus(); } catch (e) { /* gone */ }
  }
  function openModal(title, body, wide) {
    closeModal();
    var back = document.activeElement;
    var box = h("div", { class: "box" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title }, [h("h2", { class: "cin", text: title }), body]);
    var el = h("div", { class: "modal", onclick: function (ev) { if (ev.target === el) closeModal(); } }, [box]);
    var key = function (ev) { if (ev.key === "Escape") { ev.stopPropagation(); closeModal(); } };
    document.addEventListener("keydown", key);
    document.body.appendChild(el);
    modal = { el: el, key: key, back: back };
    var f = box.querySelector("button,select,input"); if (f) f.focus();
    return box;
  }

  /* ---------- roster ---------- */
  var STATUS = [["all", "All"], ["engraved", "Engraved"], ["max", "+40"], ["ee", "Has EE"], ["none", "No Engraving"], ["goal", "Goal"]];
  var RACES = [["all", "All"]].concat(window.ROSTER_RACES);

  var RF = window.ROSTER_FILTER;
  var STATUS_IDS = STATUS.map(function (s) { return s[0]; }).filter(function (v) { return v !== "all"; });
  var RACE_IDS = window.ROSTER_RACES.map(function (r) { return r[0]; });
  /* The ordered goal list shows only when Goal is the sole selected status chip. */
  function goalMode() { return !ro() && view.status.length === 1 && view.status[0] === "goal"; }

  function buildFilters() {
    var sp = $("statusPills"), rp = $("racePills");
    STATUS.forEach(function (s) { sp.appendChild(h("button", { type: "button", "data-v": s[0], text: s[1], onclick: function () { view.status = RF.toggle(view.status, s[0], STATUS_IDS); render(); } })); });
    RACES.forEach(function (r) {
      var all = r[0] === "all";
      rp.appendChild(h("button", {
        type: "button", "data-v": r[0], class: all ? "race-all" : "race-ic", text: all ? r[1] : null,
        "aria-label": all ? "All races" : r[1], title: all ? "All races" : r[1], onclick: function () { view.race = RF.toggle(view.race, r[0], RACE_IDS); render(); }
      }, all ? [] : [h("img", { src: "../icons/race/" + r[0] + ".png", alt: "", width: "24", height: "24" })]));
    });
    var tp = $("toolPills");
    tp.appendChild(h("button", { type: "button", class: "toggle", id: "masteryToggle", "aria-pressed": "false", text: "Show Mastery", onclick: toggleMastery }));
    $("search").addEventListener("input", function (e) { view.q = e.target.value.trim().toLowerCase(); renderGrid(); });
  }
  function toggleMastery() {
    if (ro()) return;
    showMastery = !showMastery;
    try { localStorage.setItem(TKEY, showMastery ? "1" : "0"); } catch (e) { /* storage blocked */ }
    if (showMastery && !Object.keys(readMastery()).length) toast("No Hero Mastery data saved in this browser yet.");
    render();
  }
  function passes(hero, status) {
    switch (status) {
      case "engraved": return hero.eng > 0;
      case "max": return hero.eng === 40;
      case "ee": return hero.ee !== null;
      case "none": return hero.eng === 0;
      case "goal": return hero.goal;
      default: return true;
    }
  }
  function heroCard(i) {
    var hh = EE.HEROES[i], id = hh[0], hero = getHero(id);
    var cls = "hc" + (masteryLv(id) === 6 ? " mm" : "") + (hero.eng === 0 && hero.ee === null ? " idle" : "");
    var pt = h("span", { class: "pt" });
    fillPortrait(pt, id, hero, true);
    return h("button", { type: "button", class: cls, "aria-label": heroDesc(id, hero), onclick: function () { onHero(id); } }, [pt, h("span", { class: "nm", text: hh[1] })]);
  }
  function goalRow(id, k, total, list) {
    var hero = getHero(id);
    var sub = "Engraving +" + hero.eng + ", " + (hero.ee === null ? "No EE" : EE.EE_LABEL[hero.ee + 1]);
    return h("div", { class: "grow" }, [
      h("span", { class: "rank", text: "#" + (k + 1) }),
      h("button", { type: "button", class: "gpick", "aria-label": heroDesc(id, hero) + ", open", onclick: function () { openEditor(id); } }, [
        h("img", { src: iconUrl(id), alt: "" }),
        h("span", { class: "gn" }, [h("strong", { text: heroName(id) }), h("span", { text: sub })])
      ]),
      h("button", { type: "button", class: "btn sm", text: "Up", disabled: k === 0, "aria-label": "Move " + heroName(id) + " up", onclick: function () { moveGoal(id, -1); } }),
      h("button", { type: "button", class: "btn sm", text: "Down", disabled: k === total - 1, "aria-label": "Move " + heroName(id) + " down", onclick: function () { moveGoal(id, 1); } }),
      h("button", { type: "button", class: "btn sm", text: "Remove", "aria-label": "Remove " + heroName(id) + " from goals", onclick: function () { edit(id, function (x) { x.goal = false; }); } })
    ]);
  }
  /* Goal order follows the display order of the roster, moves swap the goal flags' position via a stored order. */
  var goalOrder = [];
  try { var go = JSON.parse(localStorage.getItem(KEY + "_goalorder") || "[]"); if (Array.isArray(go)) goalOrder = go.filter(function (x) { return typeof x === "string" && EE.INDEX[x] != null; }); } catch (e) { goalOrder = []; }
  function goalList() {
    var ids = EE.IDS.filter(function (id) { return getHero(id).goal; });
    var ord = goalOrder.filter(function (id) { return ids.indexOf(id) >= 0; });
    ids.forEach(function (id) { if (ord.indexOf(id) < 0) ord.push(id); });
    return ord;
  }
  function moveGoal(id, d) {
    var list = goalList(), i = list.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= list.length) return;
    list[i] = list[j]; list[j] = id; goalOrder = list;
    try { localStorage.setItem(KEY + "_goalorder", JSON.stringify(goalOrder)); } catch (e) { /* blocked */ }
    render();
  }

  function renderGrid() {
    var g = clear($("grid")), n = 0;
    g.classList.toggle("goalmode", goalMode());
    if (goalMode()) {
      var gl = goalList();
      if (!gl.length) { g.appendChild(h("p", { class: "empty", text: "No goals yet. Open a hero and turn on Goal List." })); return; }
      var list = h("div", { class: "glist" });
      gl.forEach(function (id, k) { list.appendChild(goalRow(id, k, gl.length)); });
      g.appendChild(list);
      return;
    }
    EE.ORDER.forEach(function (i) {
      var hh = EE.HEROES[i], hero = getHero(hh[0]);
      if (!RF.matchHero(view, function (v) { return passes(hero, v); }, hh[2], hh[1])) return;
      g.appendChild(heroCard(i)); n++;
    });
    if (!n) g.appendChild(h("p", { class: "empty", text: "No heroes match these filters." }));
  }
  function renderRoster() {
    var st = EE.stats(src());
    var s = clear($("stats"));
    [[st.engraved, "Engraved"], [st.max, "+40 Max"], [st.ee, "EE Unlocked"], [st.ee3, "EE3"], [st.goals, "Goals"]].forEach(function (x) {
      s.appendChild(h("div", { class: "stat" }, [h("strong", { text: String(x[0]) }), h("span", { text: x[1] })]));
    });
    if (ro()) view.status = view.status.filter(function (v) { return v !== "goal"; });
    Array.prototype.forEach.call($("statusPills").children, function (b) {
      var v = b.getAttribute("data-v");
      if (v === "goal") b.hidden = false;
      b.setAttribute("aria-pressed", String(RF.isActive(view.status, v)));
    });
    var mt = $("masteryToggle"); mt.hidden = ro(); mt.setAttribute("aria-pressed", String(showMastery));
    Array.prototype.forEach.call($("racePills").children, function (b) { b.setAttribute("aria-pressed", String(RF.isActive(view.race, b.getAttribute("data-v")))); });
    renderGrid();
  }

  /* ---------- editor and calculator ---------- */
  function onHero(id) {
    if (ro()) { toast(heroName(id) + ": engraving +" + getHero(id).eng + ", " + (getHero(id).ee === null ? "No EE" : EE.EE_LABEL[getHero(id).ee + 1]) + ". Shared rosters are read-only."); return; }
    openEditor(id);
  }
  function openEditor(id) { view.editId = id; renderEditor(); var f = $("editor").querySelector("button"); if (f) f.focus(); }
  function closeEditor() { view.editId = null; renderEditor(); }

  function matCell(icon, label, n) {
    return h("div", { class: "mat" }, [h("img", { src: "icons/" + icon + ".png", alt: "" }), h("b", { text: fmt(n) }), h("span", { text: label })]);
  }
  function costRows(steps, nameFn) {
    return steps.map(function (s) {
      return h("tr", {}, [h("td", { text: nameFn(s) }), h("td", { text: fmt(s.marks) }), h("td", { text: fmt(s.apples) }), h("td", { text: fmt(s.eggs) })]);
    });
  }
  function totalRow(label, t) { return h("tr", { class: "tot" }, [h("td", { text: label }), h("td", { text: fmt(t.marks) }), h("td", { text: fmt(t.apples) }), h("td", { text: fmt(t.eggs) })]); }
  function costHead(first) { return h("thead", {}, [h("tr", {}, [h("th", { text: first }), h("th", { text: "Marks" }), h("th", { text: "Apples" }), h("th", { text: "Eggs" })])]); }
  function openCostTable() {
    var eeName = function (s) { return (s.from === null ? "None" : "EE" + s.from) + " to EE" + s.to + (s.label ? " (" + s.label + ")" : ""); };
    var body = h("div", {}, [
      h("h3", { class: "chead", text: "Engraving" }),
      h("table", { class: "ct" }, [costHead("Step"), h("tbody", {}, costRows(EE.ENG_STEPS, function (s) { return "+" + s.from + " to +" + s.to; }).concat([totalRow("Total +0 to +40", EE.totalEngraving())]))]),
      h("h3", { class: "chead", text: "Exclusive Equipment" }),
      h("table", { class: "ct" }, [costHead("Step"), h("tbody", {}, costRows(EE.EE_STEPS, eeName).concat([totalRow("Total None to EE3", EE.totalEE())]))]),
      h("div", { class: "row" }, [h("button", { type: "button", class: "btn", text: "Close", onclick: closeModal })])
    ]);
    openModal("Total Cost of Engraving and Exclusive Equipment", body, true);
  }

  function renderEditor() {
    var el = clear($("editor")), id = view.editId;
    el.hidden = !id;
    if (!id) return;
    var hero = getHero(id);
    var pv = h("span", { class: "pv" + (masteryLv(id) === 6 ? " mm" : ""), "aria-hidden": "true" });
    fillPortrait(pv, id, hero, false);
    el.appendChild(h("div", { class: "ehead" }, [
      pv, h("h2", { class: "cin", text: heroName(id) }),
      h("button", { type: "button", class: "btn sm", text: "Close", onclick: closeEditor })
    ]));

    var eng = h("div", { class: "opts five", role: "group", "aria-label": "Engraving" }, EE.ENG_TIERS.map(function (t) {
      return h("button", { type: "button", class: "opt", "aria-pressed": String(hero.eng === t), "aria-label": "Engraving +" + t, onclick: function () { edit(id, function (x) { x.eng = t; }); } },
        [h("img", { src: "icons/eng-" + t + ".png", alt: "" }), h("span", { text: "+" + t })]);
    }));
    el.appendChild(h("section", { class: "esec" }, [h("h3", { class: "cin", text: "Engraving" }), eng]));

    var ee = h("div", { class: "opts five", role: "group", "aria-label": "Exclusive Equipment" }, EE.EE_LEVELS.map(function (lv, k) {
      return h("button", { type: "button", class: "opt", "aria-pressed": String(hero.ee === lv), onclick: function () { edit(id, function (x) { x.ee = lv; }); }, text: EE.EE_LABEL[k] });
    }));
    el.appendChild(h("section", { class: "esec" }, [h("h3", { class: "cin", text: "Exclusive Equipment (EE)" }), ee]));

    el.appendChild(h("section", { class: "esec" }, [h("button", {
      type: "button", class: "btn goalbtn", "aria-pressed": String(hero.goal), text: hero.goal ? "In Goal List" : "Add to Goal List",
      onclick: function () { edit(id, function (x) { x.goal = !x.goal; }); }
    })]));

    /* calculator */
    var sel = h("select", { class: "sel", id: "targetSel", "aria-label": "Upgrade target", onchange: function (e) { view.target = e.target.value; renderEditor(); var s = $("targetSel"); if (s) s.focus(); } },
      EE.TARGETS.map(function (t) { return h("option", { value: t.id, text: t.label, selected: t.id === view.target }); }));
    var need = EE.remaining(hero, view.target) || { marks: 0, apples: 0, eggs: 0 };
    var calc = h("div", { class: "calc" }, [sel]);
    if (!need.marks && !need.apples && !need.eggs) calc.appendChild(h("p", { class: "done", text: "Target reached. Nothing more needed." }));
    else calc.appendChild(h("div", { class: "mats", "aria-live": "polite" }, [matCell("mark", "Marks", need.marks), matCell("apple", "Apples", need.apples), matCell("egg", "Eggs", need.eggs)]));
    el.appendChild(h("section", { class: "esec" }, [
      h("h3", { class: "cin" }, ["Upgrade Cost Calculator",
        h("button", { type: "button", class: "info", text: "i", title: "Total Cost of Engraving and Exclusive Equipment", "aria-label": "Total Cost of Engraving and Exclusive Equipment", onclick: openCostTable })]),
      calc
    ]));
  }

  /* ---------- share ---------- */
  function base() { return location.href.split("#")[0]; }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { toast("Link copied."); }, function () { toast("Copy failed. Select the link and copy it manually."); });
    toast("Select the link and copy it manually."); return null;
  }
  function download(blob, name) {
    var a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function shareRoster() {
    var url = base() + "#" + EE.encodeCompact(src(), mmap);
    var input = h("input", { class: "urlbox", type: "text", readonly: true, value: url, "aria-label": "Share link", onfocus: function (e) { e.target.select(); } });
    openModal("Share Roster", h("div", {}, [
      h("p", { class: "note", text: "Anyone with this link sees a clean read-only view, with an option to import it to their roster." }), input,
      h("div", { class: "row" }, [
        h("button", { type: "button", class: "btn gold", text: "Copy Link", onclick: function () { copy(url); } }),
        h("button", { type: "button", class: "btn", text: "Download Discord PNG", onclick: function () { EE.rosterCard(src(), mmap).then(function (b) { download(b, "engraving-ee-roster.png"); }, function () { toast("The PNG could not be created in this browser."); }); } }),
        h("button", { type: "button", class: "btn", text: "Close", onclick: closeModal })
      ])
    ]));
  }
  function exportJson() {
    download(new Blob([JSON.stringify({ app: "souls-engraving-ee", v: 1, heroes: state.heroes })], { type: "application/json" }), "engraving-ee-backup.json");
  }
  function importJson(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(String(fr.result));
        if (!d || typeof d !== "object" || !d.heroes) throw new Error("bad");
        var s = EE.sanitizeState(d);
        if (!confirm("Replace your current roster with this backup (" + Object.keys(s).length + " heroes)?")) return;
        state.heroes = s; save(); render(); toast("Backup imported.");
      } catch (e) { toast("That file is not a valid Engraving and EE backup."); }
    };
    fr.onerror = function () { toast("The file could not be read."); };
    fr.readAsText(file);
  }
  function applyHash() {
    var d = EE.decodeShare(location.hash);
    view.shared = d ? { heroes: d.heroes, mastery: d.mastery } : null;
    if (d) view.editId = null;
    render();
  }
  function leaveShared() { history.replaceState(null, "", location.pathname + location.search); view.shared = null; render(); }
  function importShared() {
    if (!view.shared) return;
    var ids = Object.keys(view.shared.heroes);
    if (!confirm("Import " + ids.length + (ids.length === 1 ? " hero" : " heroes") + " to your roster? Matching heroes will be replaced.")) return;
    ids.forEach(function (id) { state.heroes[id] = EE.sanitizeHero(view.shared.heroes[id]); });
    save(); leaveShared(); toast("Imported to your roster.");
  }
  function renderBanner() {
    var b = clear($("banner"));
    b.hidden = !view.shared;
    if (!view.shared) return;
    b.appendChild(h("p", { text: "You are viewing a roster shared with you. It is read-only." }));
    b.appendChild(h("button", { type: "button", class: "btn gold", text: "Import to My Roster", onclick: importShared }));
    b.appendChild(h("button", { type: "button", class: "btn", text: "Open My Roster", onclick: leaveShared }));
  }

  function render() {
    mmap = activeMastery();
    renderBanner();
    $("importBtn").hidden = ro();
    renderRoster();
    renderEditor();
  }

  buildFilters();
  $("shareRoster").addEventListener("click", shareRoster);
  $("exportBtn").addEventListener("click", exportJson);
  $("importBtn").addEventListener("click", function () { $("jsonFile").click(); });
  $("jsonFile").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) importJson(f); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !modal && view.editId) closeEditor(); });
  window.addEventListener("hashchange", applyHash);
  applyHash();
})();
