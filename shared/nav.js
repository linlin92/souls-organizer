/* Shared SOULS ORGANIZER header: sticky bar with a dropdown listing every page.
   Mount with: <script src="../shared/nav.js" data-page="tierlist" data-root="../"></script>
   data-root is the path from the page to the site root ("" on the Hub, "../" elsewhere). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SoulsNav = api;
  if (typeof document !== "undefined" && document.currentScript) {
    var s = document.currentScript;
    api.mount(s.getAttribute("data-page") || "", s.getAttribute("data-root") || "");
  }
})(typeof self !== "undefined" ? self : this, function () {
  var PAGES = [
    { key: "hub", label: "Home", path: "" },
    { key: "tierlist", label: "Tier List", path: "tierlist/" },
    { key: "mastery", label: "Hero Mastery", path: "mastery/" },
    { key: "engraving", label: "Engraving & EE", path: "engraving/" },
    { key: "artifact", label: "Artifact Advisor", path: "artifact/" },
    { key: "gear", label: "Gear Advisor", path: "gear/" },
    { key: "runes", label: "Rune Advisor", path: "runes/" },
    { key: "gear-preset", label: "Gear Preset", path: "gear-preset/" }
  ];
  var HOUSE = '<svg class="sn-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>';
  var CHECK = '<svg class="sn-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var CHEVRON = '<svg class="sn-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  /* Link target for one page. The Hub link points at the site root. */
  function href(page, base) {
    if (page.path === "") return base === "" ? "./" : base;
    return base + page.path;
  }

  function items(current, base) {
    return PAGES.map(function (p) {
      return { key: p.key, label: p.label, href: href(p, base || ""), active: p.key === current };
    });
  }

  function render(current, base) {
    base = base || "";
    var cur = PAGES.filter(function (p) { return p.key === current; })[0];
    var btnLabel = !cur || cur.key === "hub" ? "Menu" : cur.label;
    var list = items(current, base).map(function (it) {
      var home = it.key === "hub";
      return '<li role="none"' + (home ? ' class="sn-home"' : "") + '><a role="menuitem" class="sn-item' + (it.active ? " is-active" : "") + '" href="' + esc(it.href) + '"' +
        (it.active ? ' aria-current="page"' : "") + ">" + (home ? HOUSE : "") + '<span class="sn-lbl">' + esc(it.label) + "</span>" + (it.active ? CHECK : "") + "</a></li>";
    }).join("");
    return '<header class="sn-bar" id="snBar"><div class="sn-in">' +
      '<a class="sn-brand" href="' + esc(href(PAGES[0], base)) + '"><img src="' + esc(base + "icons/logo.png") + '" data-fallback="' + esc(base + "logo.png") + '" alt="" width="36" height="36"><span>SOULS ORGANIZER</span></a>' +
      '<div class="sn-dd"><button type="button" class="sn-btn" id="snBtn" aria-haspopup="true" aria-expanded="false" aria-controls="snMenu"><span class="sn-cur">' + esc(btnLabel) + "</span>" + CHEVRON + "</button>" +
      '<ul class="sn-menu" id="snMenu" role="menu" aria-label="Pages" hidden>' + list + "</ul></div></div></header>";
  }

  function wire(bar) {
    var btn = bar.querySelector(".sn-btn"), menu = bar.querySelector(".sn-menu"), img = bar.querySelector(".sn-brand img");
    if (img) img.addEventListener("error", function once() {
      img.removeEventListener("error", once);
      var f = img.getAttribute("data-fallback"); if (f) img.src = f;
    });
    function open() { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); }
    function close(focus) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); if (focus) btn.focus(); }
    btn.addEventListener("click", function () { menu.hidden ? open() : close(false); });
    document.addEventListener("click", function (e) { if (!menu.hidden && !bar.contains(e.target)) close(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { close(true); }
    });
    bar.addEventListener("keydown", function (e) {
      var links = [].slice.call(menu.querySelectorAll("a")), i = links.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); if (menu.hidden) open();
        var n = e.key === "ArrowDown" ? (i + 1) % links.length : (i <= 0 ? links.length - 1 : i - 1);
        links[n].focus();
      }
    });
  }

  function mount(current, base) {
    if (typeof document === "undefined" || document.getElementById("snBar")) return;
    var host = document.body;
    if (!host) { document.addEventListener("DOMContentLoaded", function () { mount(current, base); }); return; }
    host.insertAdjacentHTML("afterbegin", render(current, base));
    wire(document.getElementById("snBar"));
  }

  return { PAGES: PAGES, items: items, render: render, mount: mount };
});
