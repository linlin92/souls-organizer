/* Hero Mastery: roster overview, branch mapper, guild share, media import. */
(function () {
  "use strict";
  var MS = window.MS, SC = window.MSscan;
  var KEY = "souls-mastery-v1";
  var B = MS.BRANCHES, BN = MS.BNAME;
  var NS = "http://www.w3.org/2000/svg";

  /* ---------- helpers ---------- */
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
  function svg(paths, fill) {
    var s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    s.setAttribute("fill", fill ? "currentColor" : "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    paths.forEach(function (d) { var p = document.createElementNS(NS, "path"); p.setAttribute("d", d); s.appendChild(p); });
    return s;
  }
  var ICON = {
    beast: function () { return svg(["M5 3L9 21", "M11 2L13 21", "M18 3L16 21"]); },
    overlord: function () { return svg(["M3 18L5 7L9 12L12 5L15 12L19 7L21 18Z"]); },
    ancient: function () { return svg(["M5 19C5 9 11 4 20 4C20 13 15 19 5 19Z", "M5 19L14 10"]); },
    lock: function () { return svg(["M6 11H18V21H6Z", "M8 11V7A4 4 0 0 1 16 7V11"]); }
  };
  var $ = function (id) { return document.getElementById(id); };
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }

  var toastTimer = 0;
  function toast(msg) {
    var old = document.querySelector(".toast"); if (old) old.remove();
    var t = h("div", { class: "toast", role: "status", text: msg }); document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.remove(); }, 3600);
  }

  /* ---------- state ---------- */
  var state = { heroes: {}, goals: [] };
  /* goals: ordered, unique, known hero ids that are not yet 6/6 */
  function cleanGoals(list, heroes) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) {
      if (typeof id !== "string" || seen[id] || MS.INDEX[id] == null) return;
      if (heroes[id] && heroes[id].lv === 6) return;
      seen[id] = 1; out.push(id);
    });
    return out;
  }
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) { var parsed = JSON.parse(raw); state.heroes = MS.sanitizeState(parsed); state.goals = cleanGoals(parsed && parsed.goals, state.heroes); }
  } catch (e) { state.heroes = {}; state.goals = []; }
  function save() {
    state.goals = cleanGoals(state.goals, state.heroes);
    try { localStorage.setItem(KEY, JSON.stringify({ heroes: state.heroes, goals: state.goals })); } catch (e) { /* storage blocked */ }
  }
  function inGoals(id) { return state.goals.indexOf(id) >= 0; }
  function toggleGoal(id) {
    var i = state.goals.indexOf(id);
    if (i >= 0) state.goals.splice(i, 1); else state.goals.push(id);
    save(); render();
  }
  function moveGoal(id, d) {
    var i = state.goals.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= state.goals.length) return;
    state.goals[i] = state.goals[j]; state.goals[j] = id;
    save(); render();
  }

  var view = { mode: "roster", id: null, tab: "combined", status: "all", race: "all", q: "", shared: null };
  function ro() { return !!view.shared; }
  function src() { return view.shared ? view.shared.heroes : state.heroes; }
  function getHero(id) { var x = src()[id]; return x ? x : MS.blankHero(); }
  function edit(id, fn) {
    if (ro()) return;
    var cur = state.heroes[id] ? JSON.parse(JSON.stringify(state.heroes[id])) : MS.blankHero();
    fn(cur);
    cur = MS.sanitizeHero(cur);
    if (cur.lv > 0 || MS.mapped(cur)) state.heroes[id] = cur; else delete state.heroes[id];
    save(); render();
  }
  function heroName(id) { return MS.HEROES[MS.INDEX[id]][1]; }
  function iconUrl(id) { return "../tierlist/icons/" + id + ".webp"; }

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
    var box = h("div", { class: "box" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title }, [
      h("h2", { class: "cin", text: title }), body
    ]);
    var el = h("div", { class: "modal", onclick: function (ev) { if (ev.target === el) closeModal(); } }, [box]);
    var key = function (ev) { if (ev.key === "Escape") closeModal(); };
    document.addEventListener("keydown", key);
    document.body.appendChild(el);
    modal = { el: el, key: key, back: back };
    var f = box.querySelector("button,select,input"); if (f) f.focus();
    return box;
  }

  /* ---------- roster ---------- */
  var STATUS = [["all", "All"], ["max", "Maxed"], ["part", "Partial"], ["none", "Unstarted"], ["goals", "Goals"]];
  var RACES = [["all", "All Races"]].concat(window.ROSTER_RACES);
  function statusOf(lv) { return lv === 6 ? "max" : lv > 0 ? "part" : "none"; }

  function buildFilters() {
    var sp = $("statusPills"), rp = $("racePills");
    STATUS.forEach(function (s) {
      sp.appendChild(h("button", { type: "button", "data-v": s[0], text: s[1], onclick: function () { view.status = s[0]; render(); } }));
    });
    RACES.forEach(function (r) {
      rp.appendChild(h("button", { type: "button", "data-v": r[0], text: r[1], onclick: function () { view.race = r[0]; render(); } }));
    });
    $("search").addEventListener("input", function (e) { view.q = e.target.value.trim().toLowerCase(); renderGrid(); });
  }

  function heroCard(i) {
    var hh = MS.HEROES[i], id = hh[0], hero = getHero(id), lv = hero.lv;
    var cls = "hc " + (lv === 6 ? "max" : lv > 0 ? "part" : "l0");
    var pills = B.map(function (b, k) { return { b: b, n: MS.countBranch(hero.nodes, k + 1) }; })
      .filter(function (p) { return p.n > 0; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 2);
    var bits = [h("span", { class: "frame" }, [h("img", { src: iconUrl(id), alt: "", loading: "lazy", width: "76", height: "76" })])];
    if (lv > 0 && lv < 6) bits.push(h("span", { class: "cnt", text: lv + "/6" }));
    var goal = !ro() && lv < 6 && inGoals(id);
    if (goal) bits.push(h("span", { class: "goal", "aria-hidden": "true", text: "\u2605" }));
    bits.push(h("span", { class: "nm", text: hh[1] }));
    bits.push(h("span", { class: "bp" }, pills.map(function (p) {
      return h("span", { class: "bpill " + p.b }, [ICON[p.b](), h("span", { text: BN[p.b] + " " + p.n })]);
    })));
    var label = hh[1] + ", mastery " + lv + " of 6" + (pills.length ? ", " + pills.map(function (p) { return BN[p.b] + " " + p.n; }).join(", ") : "") + (goal ? ", in goals" : "");
    return h("button", { type: "button", class: cls, "aria-label": label, onclick: function () { onHero(id); } }, bits);
  }

  function goalRow(id, k, total) {
    var lv = getHero(id).lv;
    return h("div", { class: "grow" }, [
      h("span", { class: "rank", text: "#" + (k + 1) }),
      h("button", { type: "button", class: "gpick", "aria-label": heroName(id) + ", mastery " + lv + " of 6, open", onclick: function () { openPicker(id); } }, [
        h("img", { src: iconUrl(id), alt: "" }),
        h("span", { class: "gn" }, [h("strong", { text: heroName(id) }), h("span", { text: "Mastery " + lv + "/6" })])
      ]),
      h("button", { type: "button", class: "btn sm", text: "Up", disabled: k === 0, "aria-label": "Move " + heroName(id) + " up", onclick: function () { moveGoal(id, -1); } }),
      h("button", { type: "button", class: "btn sm", text: "Down", disabled: k === total - 1, "aria-label": "Move " + heroName(id) + " down", onclick: function () { moveGoal(id, 1); } }),
      h("button", { type: "button", class: "btn sm", text: "Remove", "aria-label": "Remove " + heroName(id) + " from goals", onclick: function () { toggleGoal(id); } })
    ]);
  }

  function renderGrid() {
    var g = clear($("grid")), n = 0;
    g.classList.toggle("goalmode", view.status === "goals" && !ro());
    if (view.status === "goals" && !ro()) {
      if (!state.goals.length) { g.appendChild(h("p", { class: "empty", text: "No goals yet. Open a hero and tap Add to Goals." })); return; }
      var list = h("div", { class: "glist" });
      state.goals.forEach(function (id, k) { list.appendChild(goalRow(id, k, state.goals.length)); });
      g.appendChild(list);
      return;
    }
    MS.HEROES.forEach(function (hh, i) {
      var lv = getHero(hh[0]).lv;
      if (view.status !== "all" && view.status !== "goals" && statusOf(lv) !== view.status) return;
      if (view.race !== "all" && hh[2] !== view.race) return;
      if (view.q && hh[1].toLowerCase().indexOf(view.q) < 0) return;
      g.appendChild(heroCard(i)); n++;
    });
    if (!n) g.appendChild(h("p", { class: "empty", text: "No heroes match these filters." }));
  }

  function renderRoster() {
    var st = MS.stats(src());
    var s = clear($("stats"));
    [[st.max, "Maxed (6/6)"], [st.part, "Partial (1-5/6)"], [st.none, "Unstarted (0/6)"], [st.trees, "Trees Mapped"]].forEach(function (x) {
      s.appendChild(h("div", { class: "stat" }, [h("strong", { text: String(x[0]) }), h("span", { text: x[1] })]));
    });
    if (ro() && view.status === "goals") view.status = "all";
    Array.prototype.forEach.call($("statusPills").children, function (b) {
      var v = b.getAttribute("data-v");
      if (v === "goals") { b.hidden = ro(); b.textContent = "Goals " + state.goals.length; }
      b.setAttribute("aria-pressed", String(v === view.status));
    });
    Array.prototype.forEach.call($("racePills").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === view.race)); });
    renderGrid();
  }

  function onHero(id) {
    if (ro()) {
      if (MS.mapped(getHero(id))) openMapper(id); else toast("No branch tree was shared for " + heroName(id) + ".");
      return;
    }
    openPicker(id);
  }

  function openPicker(id) {
    var hero = getHero(id);
    var row = h("div", { class: "lvl", role: "group", "aria-label": "Mastery level" }, [0, 1, 2, 3, 4, 5, 6].map(function (n) {
      return h("button", { type: "button", "aria-pressed": String(hero.lv === n), text: String(n), onclick: function () { edit(id, function (x) { x.lv = n; }); closeModal(); } });
    }));
    var goalBtn = null;
    if (hero.lv < 6) {
      var paint = function () {
        var on = inGoals(id);
        goalBtn.textContent = on ? "In Goals" : "Add to Goals";
        goalBtn.setAttribute("aria-pressed", String(on));
      };
      goalBtn = h("button", { type: "button", class: "btn goalbtn", onclick: function () { toggleGoal(id); paint(); } });
      paint();
    }
    var body = h("div", {}, [
      h("div", { class: "picker-head" }, [h("img", { src: iconUrl(id), alt: "" }), h("div", {}, [h("strong", { text: heroName(id) }), h("div", { class: "note", text: "Choose mastery level 0 to 6" })])]),
      row,
      h("div", { class: "row" }, [
        goalBtn,
        h("button", { type: "button", class: "btn gold", text: "Map Branches", onclick: function () { closeModal(); openMapper(id); } }),
        h("button", { type: "button", class: "btn", text: "Close", onclick: closeModal })
      ])
    ]);
    openModal(heroName(id), body);
  }

  /* ---------- mapper ---------- */
  function openMapper(id) { view.mode = "mapper"; view.id = id; view.tab = "combined"; render(); window.scrollTo(0, 0); }
  function closeMapper() { view.mode = "roster"; render(); }

  function lockedBranch(hero, b) {
    var act = MS.activeBranches(hero.nodes);
    return act.length >= 2 && act.indexOf(b) < 0;
  }

  function nodeClick(id, t, i) {
    var tab = view.tab, slot = MS.slotOf(t, i);
    if (ro()) return;
    if (tab === "combined") {
      edit(id, function (x) { if (x.nodes[slot] > 0) x.path[t] = x.path[t] === i + 1 ? 0 : i + 1; });
      return;
    }
    var bi = B.indexOf(tab) + 1;
    var hero = getHero(id), cur = hero.nodes[slot];
    if (cur && cur !== bi) { toast(MS.slotName(slot) + " is used by " + BN[B[cur - 1]] + "."); return; }
    if (!cur && lockedBranch(hero, tab)) { toast("Max 2 branches active. Clear one branch to unlock " + BN[tab] + "."); return; }
    edit(id, function (x) { x.nodes[slot] = cur ? 0 : bi; });
  }

  function renderMapper() {
    var id = view.id, hero = getHero(id), readonly = ro();
    var root = clear($("mapper"));
    var tab = view.tab;
    if (tab !== "combined" && lockedBranch(hero, tab)) tab = view.tab = "combined";

    root.appendChild(h("div", { class: "titlebar" }, [
      h("button", { type: "button", class: "btn", text: "< Roster", onclick: closeMapper }),
      h("h1", { class: "cin", text: "BRANCH MAPPER" })
    ]));
    root.appendChild(h("div", { class: "mhead" }, [
      h("img", { src: iconUrl(id), alt: "" }),
      h("div", {}, [h("h2", { class: "cin", text: heroName(id) }), h("div", { class: "sub", text: "Mastery level " + hero.lv + "/6" + (readonly ? ", shared read-only view" : "") })])
    ]));
    if (!readonly) {
      root.appendChild(h("div", { class: "lvrow", role: "group", "aria-label": "Mastery level" }, [0, 1, 2, 3, 4, 5, 6].map(function (n) {
        return h("button", { type: "button", "aria-pressed": String(hero.lv === n), text: String(n), "aria-label": "Level " + n, onclick: function () { edit(id, function (x) { x.lv = n; }); } });
      })));
    }

    var tabs = h("div", { class: "tabs", role: "tablist" });
    tabs.appendChild(h("button", { type: "button", role: "tab", class: "tab", "aria-selected": String(tab === "combined"), text: "Combined Tree", onclick: function () { view.tab = "combined"; render(); } }));
    B.forEach(function (b, k) {
      var locked = lockedBranch(hero, b), n = MS.countBranch(hero.nodes, k + 1);
      var kids = [ICON[b](), h("span", { text: BN[b] + (n ? " " + n : "") })];
      if (locked) kids.push(h("span", { class: "lk" }, [ICON.lock(), "Locked"]));
      tabs.appendChild(h("button", {
        type: "button", role: "tab", class: "tab " + b + (locked ? " locked" : ""), "aria-selected": String(tab === b), "aria-disabled": locked ? "true" : false,
        onclick: function () {
          if (locked) { toast("Max 2 branches active. Clear one branch to unlock " + BN[b] + "."); return; }
          view.tab = b; render();
        }
      }, kids));
    });
    root.appendChild(tabs);
    B.forEach(function (b) {
      if (lockedBranch(hero, b)) root.appendChild(h("p", { class: "lockmsg", text: "Max 2 branches active. Clear one branch to unlock " + BN[b] + "." }));
    });

    /* tree */
    var tree = h("div", { class: "panel tree", role: "group", "aria-label": "Mastery tree" });
    var pathSvg = document.createElementNS(NS, "svg"); pathSvg.setAttribute("class", "path"); pathSvg.setAttribute("aria-hidden", "true");
    tree.appendChild(pathSvg);
    var pathEls = [];
    for (var t = 0; t < 6; t++) {
      (function (t) {
        var cnt = MS.tierCount(hero.nodes, t), max = MS.TIERS[t];
        var nodes = h("div", { class: "nodes" });
        for (var i = 0; i < max; i++) {
          (function (i) {
            var v = hero.nodes[MS.slotOf(t, i)], cls = "node", kids = [], picked = hero.path[t] === i + 1;
            var name = MS.posName(t, i), desc;
            if (tab === "combined") {
              if (v) { cls += " on c" + v; kids.push(h("span", { text: name.replace("Tier " + (t + 1) + " ", "") })); kids.push(h("span", { class: "nbadge b" + v }, [ICON[B[v - 1]]()])); desc = name + ", " + BN[B[v - 1]] + (picked ? ", on active path" : ""); }
              else { cls += " empty"; desc = name + ", not unlocked"; }
              if (picked) cls += " pick";
            } else {
              var bi = B.indexOf(tab) + 1;
              if (v === bi) { cls += " on c" + v; kids.push(h("span", { text: name.replace("Tier " + (t + 1) + " ", "") })); kids.push(h("span", { class: "nbadge b" + v }, [ICON[tab]()])); desc = name + ", unlocked in " + BN[tab]; }
              else if (v) { cls += " on c" + v + " dim"; kids.push(h("span", { text: name.replace("Tier " + (t + 1) + " ", "") })); desc = name + ", used by " + BN[B[v - 1]]; }
              else { desc = name + ", locked, tap to unlock in " + BN[tab]; kids.push(h("span", { text: name.replace("Tier " + (t + 1) + " ", "") })); }
            }
            if (readonly) cls += " ro";
            var btn = h("button", { type: "button", class: cls, "aria-label": desc, onclick: function () { nodeClick(id, t, i); } }, kids);
            if (picked && tab === "combined") pathEls.push(btn);
            nodes.appendChild(btn);
          })(i);
        }
        tree.appendChild(h("div", { class: "tier" }, [
          h("div", { class: "dia" + (cnt === max ? " full" : ""), "aria-label": "Tier " + (t + 1) + ", " + cnt + " of " + max }, [h("b", { text: "Lv " + (t + 1) }), h("i", { text: cnt + "/" + max })]),
          nodes
        ]));
      })(t);
    }
    drawPath = function () {
      clear(pathSvg);
      if (pathEls.length < 2) return;
      var base = tree.getBoundingClientRect(), pts = pathEls.map(function (e) { var r = e.getBoundingClientRect(); return (r.left + r.width / 2 - base.left) + "," + (r.top + r.height / 2 - base.top); });
      var pl = document.createElementNS(NS, "polyline");
      pl.setAttribute("points", pts.join(" ")); pl.setAttribute("fill", "none"); pl.setAttribute("stroke", "#f3d98f"); pl.setAttribute("stroke-width", "4");
      pl.setAttribute("stroke-linecap", "round"); pl.setAttribute("stroke-linejoin", "round"); pl.setAttribute("opacity", ".9");
      pathSvg.appendChild(pl);
    };

    /* side */
    var side = h("div", { class: "side" });
    var ab = h("section", { class: "panel" }, [h("h3", { class: "cin", text: "Active Branches" })]);
    B.forEach(function (b, k) {
      var n = MS.countBranch(hero.nodes, k + 1), locked = lockedBranch(hero, b);
      ab.appendChild(h("div", { class: "brow" }, [
        h("span", { class: "bpill " + b }, [ICON[b](), h("span", { text: BN[b] })]),
        h("span", { class: "nm", text: n + (n === 1 ? " node" : " nodes") }),
        h("span", { class: "st", text: locked ? "Locked" : n ? "Active" : "Available" }),
        readonly || !n ? null : h("button", { type: "button", class: "btn", text: "Clear", "aria-label": "Clear " + BN[b], onclick: function () { edit(id, function (x) { x.nodes = x.nodes.map(function (v) { return v === k + 1 ? 0 : v; }); }); } })
      ]));
    });
    side.appendChild(ab);

    var ps = h("section", { class: "panel" }, [h("h3", { class: "cin", text: "Active Path & Share" })]);
    var pl = h("ul", { class: "plist" });
    for (var q = 0; q < 6; q++) {
      var pv = hero.path[q];
      pl.appendChild(h("li", {}, [h("span", { text: "Lv " + (q + 1) }), h("span", { text: pv ? MS.posName(q, pv - 1) + " (" + BN[B[hero.nodes[MS.slotOf(q, pv - 1)] - 1]] + ")" : "Not set" })]));
    }
    ps.appendChild(pl);
    var btns = h("div", { class: "btns" });
    if (!readonly) {
      btns.appendChild(h("button", { type: "button", class: "btn", text: "Auto Path", onclick: function () {
        edit(id, function (x) { for (var t2 = 0; t2 < 6; t2++) { x.path[t2] = 0; for (var i2 = 0; i2 < MS.TIERS[t2]; i2++) if (x.nodes[MS.slotOf(t2, i2)] > 0) { x.path[t2] = i2 + 1; break; } } });
      } }));
      btns.appendChild(h("button", { type: "button", class: "btn", text: "Clear Path", onclick: function () { edit(id, function (x) { x.path = [0, 0, 0, 0, 0, 0]; }); } }));
    }
    btns.appendChild(h("button", { type: "button", class: "btn gold", text: "Share Build with Guild", onclick: function () { shareBuild(id); } }));
    btns.appendChild(h("button", { type: "button", class: "btn", text: "Download PNG Card", onclick: function () { downloadBuildPng(id); } }));
    if (!readonly) btns.appendChild(h("button", { type: "button", class: "btn", text: "Upload View All Screenshot", onclick: function () { $("treeFile").click(); } }));
    ps.appendChild(btns);
    if (!readonly) ps.appendChild(h("p", { class: "note", text: "Combined Tree: tap an unlocked node to set it on the golden path, one per level. Branch tabs: tap a node to unlock or clear it." }));
    side.appendChild(ps);

    root.appendChild(h("div", { class: "split" }, [tree, side]));
    requestAnimationFrame(drawPath);
  }
  var drawPath = function () {};
  window.addEventListener("resize", function () { if (view.mode === "mapper") drawPath(); });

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
  function shareDialog(title, url, pngFn) {
    var input = h("input", { class: "urlbox", type: "text", readonly: true, value: url, "aria-label": "Share link", onfocus: function (e) { e.target.select(); } });
    openModal(title, h("div", {}, [
      h("p", { class: "note", text: "Guildmates open this link to see a clean read-only view, with an option to import it to their roster." }), input,
      h("div", { class: "row" }, [
        h("button", { type: "button", class: "btn gold", text: "Copy Link", onclick: function () { copy(url); } }),
        h("button", { type: "button", class: "btn", text: "Download PNG Card", onclick: pngFn }),
        h("button", { type: "button", class: "btn", text: "Close", onclick: closeModal })
      ])
    ]));
  }
  function pngFail() { toast("The PNG card could not be created in this browser."); }
  function shareOverview() {
    shareDialog("Share Overview", base() + "#" + MS.encodeRoster(src()), function () {
      MS.rosterCard(src()).then(function (b) { download(b, "hero-mastery-roster.png"); }, pngFail);
    });
  }
  function downloadBuildPng(id) { MS.treeCard(id, getHero(id)).then(function (b) { download(b, "mastery-" + id + ".png"); }, pngFail); }
  function shareBuild(id) {
    shareDialog("Share Build with Guild", base() + "#" + MS.encodeBuild(id, getHero(id)), function () { downloadBuildPng(id); });
  }

  /* ---------- backup ---------- */
  function exportJson() {
    download(new Blob([JSON.stringify({ app: "souls-hero-mastery", v: 1, heroes: state.heroes, goals: state.goals })], { type: "application/json" }), "hero-mastery-backup.json");
  }
  function importJson(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(String(fr.result));
        if (!d || typeof d !== "object" || !d.heroes) throw new Error("bad");
        var s = MS.sanitizeState(d);
        if (!confirm("Replace your current roster with this backup (" + Object.keys(s).length + " heroes)?")) return;
        state.heroes = s; state.goals = cleanGoals(d.goals, s); save(); render(); toast("Backup imported.");
      } catch (e) { toast("That file is not a valid Hero Mastery backup."); }
    };
    fr.onerror = function () { toast("The file could not be read."); };
    fr.readAsText(file);
  }

  /* ---------- shared view ---------- */
  function applyHash() {
    var d = MS.decodeShare(location.hash);
    if (d) {
      view.shared = d.type === "roster" ? { type: "roster", heroes: d.heroes } : { type: "build", id: d.id, heroes: (function () { var o = {}; o[d.id] = d.hero; return o; })() };
      if (d.type === "build") { view.mode = "mapper"; view.id = d.id; view.tab = "combined"; } else view.mode = "roster";
    } else { view.shared = null; if (location.hash) view.mode = "roster"; }
    render();
  }
  function leaveShared() {
    history.replaceState(null, "", location.pathname + location.search);
    view.shared = null; view.mode = "roster"; render();
  }
  function importShared() {
    if (!view.shared) return;
    var ids = Object.keys(view.shared.heroes);
    if (!confirm("Import " + ids.length + (ids.length === 1 ? " hero" : " heroes") + " to your roster? Matching heroes will be replaced.")) return;
    ids.forEach(function (id) { state.heroes[id] = MS.sanitizeHero(view.shared.heroes[id]); });
    save(); leaveShared(); toast("Imported to your roster.");
  }
  function renderBanner() {
    var b = clear($("banner"));
    b.hidden = !view.shared;
    if (!view.shared) return;
    b.appendChild(h("p", { text: view.shared.type === "roster" ? "You are viewing a roster shared by a guildmate. It is read-only." : "You are viewing a build shared by a guildmate. It is read-only." }));
    b.appendChild(h("button", { type: "button", class: "btn gold", text: "Import to My Roster", onclick: importShared }));
    b.appendChild(h("button", { type: "button", class: "btn", text: "Open My Roster", onclick: leaveShared }));
  }

  /* ---------- media import: roster ---------- */
  function heroSelect(val) {
    var s = h("select", { "aria-label": "Hero" });
    MS.HEROES.slice().sort(function (a, b) { return a[1].localeCompare(b[1]); }).forEach(function (x) {
      var o = h("option", { value: x[0], text: x[1] }); if (x[0] === val) o.selected = true; s.appendChild(o);
    });
    return s;
  }
  var TIP = "Tip: partial heroes (1/6 to 5/6) have no border in game, so tap them in the roster to set their level manually.";
  function rosterImport(files) {
    toast("Reading " + files.length + " file" + (files.length === 1 ? "" : "s") + " in your browser...");
    SC.scanRosters(files).then(function (found) {
      var list = h("div", { class: "rv" }), rows = [];
      function addRow(id, thumb, on) {
        var cb = h("input", { type: "checkbox", "aria-label": "Include" }); cb.checked = on;
        var sel = heroSelect(id), item = h("div", { class: "it" }, [cb, thumb || h("canvas", { width: "52", height: "52" }), sel]);
        rows.push({ cb: cb, sel: sel }); list.appendChild(item);
      }
      found.forEach(function (f) { addRow(f.id, f.thumb, true); });
      var body = h("div", {}, [
        h("p", { class: "note", text: found.length ? "Found " + found.length + " maxed hero" + (found.length === 1 ? "" : "es") + " by their shimmer. Check each hero and fix any wrong guess before applying. Nothing is saved until you press Apply." : "No maxed hero shimmer was found. You can add heroes by hand below." }),
        list,
        h("p", { class: "note", text: TIP }),
        h("div", { class: "row" }, [
          h("button", { type: "button", class: "btn", text: "Add Hero", onclick: function () { addRow(MS.IDS[0], null, true); } }),
          h("button", { type: "button", class: "btn gold", text: "Apply as 6/6", onclick: function () {
            var ids = {}; rows.forEach(function (r) { if (r.cb.checked) ids[r.sel.value] = 1; });
            var k = Object.keys(ids); k.forEach(function (id) { state.heroes[id] = state.heroes[id] || MS.blankHero(); state.heroes[id].lv = 6; });
            save(); closeModal(); render(); toast(k.length + " hero" + (k.length === 1 ? "" : "es") + " set to 6/6.");
          } }),
          h("button", { type: "button", class: "btn", text: "Cancel", onclick: closeModal })
        ])
      ]);
      openModal("Review & Confirm", body, true);
    }, function (e) { toast(e && e.message ? e.message : "The file could not be read."); });
  }

  /* ---------- media import: tree ---------- */
  function treeImport(file, id) {
    SC.readFrames(file, 1).then(function (fr) {
      var cv = fr[0]; if (!cv) { toast("The file could not be read."); return; }
      var region = { l: 0.08, t: 0.08, r: 0.92, b: 0.92 }, flip = false;
      var defBranch = B.indexOf(view.tab) >= 0 ? view.tab : (MS.activeBranches(getHero(id).nodes)[0] || "beast");
      var prev = h("canvas", { class: "prev", width: String(cv.width), height: String(cv.height), role: "img", "aria-label": "Screenshot preview with sampled node positions" });
      var selects = [], grid = h("div", { class: "slotgrid" }), warn = h("p", { class: "note warn", "aria-live": "polite" });
      var apply = h("button", { type: "button", class: "btn gold", text: "Apply to Tree" });
      for (var s = 0; s < MS.SLOTS; s++) {
        (function (s) {
          var sel = h("select", { "aria-label": MS.slotName(s) }, [h("option", { value: "0", text: "Locked" })].concat(B.map(function (b, k) { return h("option", { value: String(k + 1), text: BN[b] }); })));
          sel.addEventListener("change", check); selects.push(sel);
          grid.appendChild(h("label", {}, [h("span", { text: MS.slotName(s) }), sel]));
        })(s);
      }
      function check() {
        var used = {}; selects.forEach(function (x) { if (x.value !== "0") used[x.value] = 1; });
        var bad = Object.keys(used).length > 2;
        warn.textContent = bad ? "Max 2 branches active. Set some nodes to Locked or use only two branches." : "";
        apply.disabled = bad;
      }
      function sample() {
        var res = SC.sampleTree(cv, region, flip);
        var c = prev.getContext("2d"); c.drawImage(cv, 0, 0);
        res.forEach(function (p) {
          selects[p.slot].value = p.on ? String(B.indexOf(defBranch) + 1) : "0";
          c.beginPath(); c.arc(p.x * cv.width, p.y * cv.height, Math.max(8, cv.width * 0.02), 0, Math.PI * 2);
          c.lineWidth = 3; c.strokeStyle = p.on ? "#6fc46f" : "#e25a5a"; c.stroke();
        });
        check();
      }
      function slider(label, key, lo, hi) {
        var inp = h("input", { type: "range", min: String(lo), max: String(hi), value: String(Math.round(region[key] * 100)), "aria-label": label });
        inp.addEventListener("input", function () {
          region[key] = inp.value / 100;
          if (region.r - region.l < 0.2) region[key] = key === "r" ? region.l + 0.2 : region.r - 0.2;
          if (region.b - region.t < 0.2) region[key] = key === "b" ? region.t + 0.2 : region.b - 0.2;
          sample();
        });
        return [h("span", { text: label }), inp];
      }
      var sl = h("div", { class: "sl" }, [].concat(slider("Left edge", "l", 0, 60), slider("Right edge", "r", 40, 100), slider("Top edge", "t", 0, 60), slider("Bottom edge", "b", 40, 100)));
      var flipCb = h("input", { type: "checkbox", "aria-label": "Lv 1 is at the bottom" });
      flipCb.addEventListener("change", function () { flip = flipCb.checked; sample(); });
      apply.addEventListener("click", function () {
        var nodes = selects.map(function (x) { return +x.value; });
        edit(id, function (x) { x.nodes = nodes; }); closeModal(); toast("Tree updated from screenshot.");
      });
      openModal("Review & Confirm", h("div", {}, [
        h("p", { class: "note", text: "Green circles are nodes that look unlocked. Move the edges so the circles sit on the tree, then fix any node below. Nothing is saved until you press Apply." }),
        prev, sl, h("label", { class: "note" }, [flipCb, " Lv 1 is at the bottom of the screenshot"]), grid, warn,
        h("div", { class: "row" }, [apply, h("button", { type: "button", class: "btn", text: "Cancel", onclick: closeModal })])
      ]), true);
      sample();
    }, function (e) { toast(e && e.message ? e.message : "The file could not be read."); });
  }

  /* ---------- render ---------- */
  function render() {
    renderBanner();
    var mapper = view.mode === "mapper" && view.id;
    $("rosterView").hidden = !!mapper;
    $("mapper").hidden = !mapper;
    $("upload").hidden = ro();
    $("importBtn").hidden = ro();
    if (mapper) renderMapper(); else renderRoster();
  }

  /* ---------- init ---------- */
  buildFilters();
  $("upload").addEventListener("click", function () { $("rosterFile").click(); });
  $("shareRoster").addEventListener("click", shareOverview);
  $("exportBtn").addEventListener("click", exportJson);
  $("importBtn").addEventListener("click", function () { $("jsonFile").click(); });
  $("rosterFile").addEventListener("change", function (e) { var f = Array.prototype.slice.call(e.target.files); e.target.value = ""; if (f.length) rosterImport(f); });
  $("treeFile").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f && view.id) treeImport(f, view.id); });
  $("jsonFile").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) importJson(f); });
  window.addEventListener("hashchange", applyHash);
  applyHash();
})();
