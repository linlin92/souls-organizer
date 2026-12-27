const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const nav = require("../shared/nav.js");

const ORDER = ["Home", "Tier List", "Hero Mastery", "Engraving & EE", "Artifact Advisor", "Gear Advisor", "Rune Advisor", "Gear Preset"];
const DIRS = { hub: "hub", tierlist: "tierlist", mastery: "mastery", engraving: "engraving", artifact: "artifact", gear: "gear", runes: "runes", "gear-preset": "gear-preset" };

test("nav lists the 8 pages in order with relative paths from a subfolder page", () => {
  const it = nav.items("tierlist", "../");
  assert.deepEqual(it.map((i) => i.label), ORDER);
  assert.deepEqual(it.map((i) => i.href), ["../", "../tierlist/", "../mastery/", "../engraving/", "../artifact/", "../gear/", "../runes/", "../gear-preset/"]);
});

test("nav paths from the Hub root have no parent segments", () => {
  const it = nav.items("hub", "");
  assert.deepEqual(it.map((i) => i.href), ["./", "tierlist/", "mastery/", "engraving/", "artifact/", "gear/", "runes/", "gear-preset/"]);
});

test("only the current page is active", () => {
  for (const key of Object.keys(DIRS)) {
    const it = nav.items(key, "../");
    assert.equal(it.filter((i) => i.active).length, 1);
    assert.equal(it.find((i) => i.active).key, key);
  }
});

test("render: ARIA, current page, button label, logo and brand link", () => {
  const h = nav.render("artifact", "../");
  assert.equal((h.match(/role="menuitem"/g) || []).length, 8);
  assert.equal((h.match(/aria-current="page"/g) || []).length, 1);
  assert.match(h, /aria-haspopup="true"/);
  assert.match(h, /aria-expanded="false"/);
  assert.match(h, /<span class="sn-cur">Artifact Advisor<\/span>/);
  assert.match(h, /class="sn-brand" href="\.\.\/"/);
  assert.match(h, /src="\.\.\/icons\/logo\.png"/);
  assert.match(h, /Engraving &amp; EE/);
  assert.match(nav.render("hub", ""), /<span class="sn-cur">Menu<\/span>/);
  assert.match(nav.render("hub", ""), /src="icons\/logo\.png"/);
});

test("every published page mounts the shared nav and has no old top bar", () => {
  for (const [key, dir] of Object.entries(DIRS)) {
    const t = fs.readFileSync(path.join(root, dir, "index.html"), "utf8");
    const base = key === "hub" ? "" : "../";
    assert.ok(t.includes(`<script src="${base}shared/nav.js" data-page="${key}" data-root="${base}"></script>`), key);
    assert.ok(t.includes(`href="${base}shared/nav.css"`), key);
    assert.ok(!/class="top"|<header class="top"|class="hub"/.test(t), `${key} still has the old header`);
  }
});

test("shared nav has no em dashes or middle dots", () => {
  for (const f of ["nav.js", "nav.css"]) assert.ok(!/[—·•]|&mdash;|&middot;/.test(fs.readFileSync(path.join(root, "shared", f), "utf8")), f);
});

test("mount inserts the header and Escape and outside click close the menu", () => {
  const listeners = {};
  let html = "";
  const els = {};
  const mkEl = (cls) => ({ hidden: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, focus() { els.focused = cls; }, addEventListener(t, fn) { (this.l = this.l || {})[t] = fn; }, contains: () => false, querySelector: (q) => els[q], querySelectorAll: () => [] });
  const bar = mkEl("bar"), btn = mkEl("btn"), menu = mkEl("menu");
  Object.assign(els, { ".sn-btn": btn, ".sn-menu": menu, ".sn-brand img": null });
  global.document = { body: { insertAdjacentHTML(_, h) { html = h; } }, getElementById: (id) => (id === "snBar" && html ? bar : null), addEventListener: (t, fn) => { listeners[t] = fn; }, activeElement: null };
  try {
    nav.mount("gear", "../");
    assert.match(html, /id="snBar"/);
    btn.l.click(); assert.equal(menu.hidden, false); assert.equal(btn.attrs["aria-expanded"], "true");
    listeners.keydown({ key: "Escape" }); assert.equal(menu.hidden, true); assert.equal(btn.attrs["aria-expanded"], "false"); assert.equal(els.focused, "btn");
    btn.l.click(); listeners.click({ target: {} }); assert.equal(menu.hidden, true);
  } finally { delete global.document; }
});
