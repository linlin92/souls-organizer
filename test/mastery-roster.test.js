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

const zero = () => ({ nodes: new Array(13).fill(0), path: new Array(6).fill(0) });
const mk = (lv) => ({ lv, ...zero() });
const rt = (heroes) => MS.decodeShare("#" + MS.encodeCompact(heroes));

test("m3 round-trips empty, sparse and full rosters", () => {
  assert.equal(MS.encodeCompact({}), "m3");
  assert.deepEqual(rt({}), { type: "roster", heroes: {} });
  const sparse = { idina: mk(6), vescura: mk(3) };
  const enc = MS.encodeCompact(sparse);
  assert.match(enc, /^m3[A-Za-z0-9_-]+$/);
  assert.deepEqual(rt(sparse).heroes, sparse);
  const full = {};
  MS.IDS.forEach((id, i) => { full[id] = mk((i % 6) + 1); });
  full[MS.IDS[77]] = mk(6);
  const fe = MS.encodeCompact(full);
  assert.ok(fe.length <= 41 && fe.slice(2).length <= 40, fe);
  assert.match(fe, /^m3[A-Za-z0-9_-]+$/);
  assert.deepEqual(rt(full).heroes, full);
  const maxed = {};
  MS.IDS.forEach((id) => { maxed[id] = mk(6); });
  assert.ok(MS.encodeCompact(maxed).length <= 41);
  assert.equal(MS.encodeCompact({ [MS.IDS[0]]: mk(6), [MS.IDS[3]]: mk(1) }).length < 12, true);
});

test("m3 keeps branch mappings", () => {
  const nodes = new Array(13).fill(0); nodes[0] = 1; nodes[2] = 1; nodes[5] = 2;
  const path = [1, 0, 0, 0, 0, 0];
  const heroes = { idina: { lv: 4, nodes, path }, ulgor: { lv: 0, nodes, path } };
  const d = rt(heroes);
  assert.deepEqual(d.heroes, MS.sanitizeState({ heroes }));
  assert.equal(d.heroes.idina.lv, 4);
});

test("m3 forward compatible and rejects malformed payloads", () => {
  const d = MS.decodeShare("#m3G"); // idina 6, second hero 0... 'G' = 6
  assert.equal(d.heroes.idina.lv, 6);
  assert.equal(Object.keys(d.heroes).length, 1);
  assert.equal(d.heroes.tades, undefined);
  assert.equal(MS.decodeShare("#m3A="), null);
  assert.equal(MS.decodeShare("#m3a.b"), null);
  assert.equal(MS.decodeShare("#m3H"), null, "level 7 is invalid");
  assert.equal(MS.decodeShare("#m3A" + "A".repeat(40)), null, "too long");
  assert.equal(MS.decodeShare("#m3A~zz.1.2"), null);
});

test("legacy r1/r2/b1 links still decode identically", () => {
  const r2 = MS.decodeShare("#r20.6.2100000000000.100000,1.3");
  assert.equal(r2.heroes.idina.lv, 6);
  assert.equal(r2.heroes.idina.nodes[0], 2);
  assert.equal(MS.decodeShare("#r2").type, "roster");
  const b = MS.encodeBuild("idina", { lv: 2, nodes: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], path: [1, 0, 0, 0, 0, 0] });
  assert.equal(b, "b10.2.1000000000000.100000");
  assert.equal(MS.decodeShare(b).hero.nodes[0], 1);
  assert.equal(MS.decodeShare("#" + MS.encodeRoster({ idina: mk(2) })).heroes.idina.lv, 2);
});
