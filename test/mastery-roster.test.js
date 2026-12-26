// Shared links encode heroes by index in ROSTER_HEROES, so the original 76 must keep their indexes.
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
globalThis.window = globalThis;
require("../mastery/roster.js");
require("../mastery/share.js");
const MS = globalThis.MS;
const OLD_LEN = 76;

test("roster has 78 unique heroes; originals keep their indexes", () => {
  assert.equal(MS.IDS.length, 78);
  assert.equal(new Set(MS.IDS).size, 78);
  assert.equal(MS.IDS[0], "idina");
  assert.equal(MS.IDS[OLD_LEN - 1], "vescura");
  assert.deepEqual(MS.IDS.slice(OLD_LEN), ["tades", "ulgor"]);
});

test("display order groups new heroes with their race", () => {
  const ord = MS.ORDER.map((i) => MS.IDS[i]);
  assert.equal(ord[ord.indexOf("olga") + 1], "ulgor");
  assert.equal(ord[ord.indexOf("harfa") + 1], "tades");
  assert.deepEqual([...MS.ORDER].sort((a, b) => a - b), MS.IDS.map((_, i) => i));
});

test("legacy r1 (76 heroes) and r2/b1 links decode to the same heroes", () => {
  const lv = "6" + "0".repeat(OLD_LEN - 2) + "3"; // idina 6, vescura 3
  const d = MS.decodeShare("#r1" + lv + "~");
  assert.deepEqual(Object.keys(d.heroes), ["idina", "vescura"]);
  assert.equal(d.heroes.vescura.lv, 3);
  assert.equal(d.heroes.tades, undefined);
  assert.equal(MS.decodeShare("#r1" + lv + "0~"), null, "77-length r1 is invalid");
  const r2 = MS.decodeShare("#r2" + (OLD_LEN - 1).toString(36) + ".4," + OLD_LEN.toString(36) + ".2");
  assert.equal(r2.heroes.vescura.lv, 4);
  assert.equal(r2.heroes.tades.lv, 2);
  const b = MS.decodeShare(MS.encodeBuild("ulgor", { lv: 1, nodes: new Array(13).fill(0), path: new Array(6).fill(0) }));
  assert.equal(b.id, "ulgor");
});

test("tier list has the same 78 heroes, mastery page is cache-busted", () => {
  const html = fs.readFileSync(path.join(root, "tierlist/index.html"), "utf8");
  const data = JSON.parse(html.match(/const DATA = (\{.*\});/)[1]);
  const ids = [];
  for (const r of Object.values(data)) for (const row of r.rows) for (const c of Object.values(row.cols)) c.forEach((h) => ids.push(h.id));
  assert.equal(ids.length, 78);
  assert.deepEqual([...new Set(ids)].sort(), [...MS.IDS].sort());
  const idx = fs.readFileSync(path.join(root, "mastery/index.html"), "utf8");
  assert.ok(idx.includes('roster.js?v=1"'));
  for (const id of ["tades", "ulgor"]) assert.ok(fs.existsSync(path.join(root, "tierlist/icons", id + ".webp")));
});
