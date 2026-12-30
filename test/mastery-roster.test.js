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
  const b = MS.decodeShare(MS.encodeBuild("ulgor", { lv: 1, nodes: new Array(66).fill(0), path: new Array(6).fill(0) }));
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
  assert.ok(idx.includes('roster.js?v=2"'));
  for (const f of ["share.js?v=7", "app.js?v=11", "style.css?v=11"]) assert.ok(idx.includes(f), f);
  for (const id of ["tades", "ulgor"]) assert.ok(fs.existsSync(path.join(root, "tierlist/icons", id + ".webp")));
});

const zero = () => ({ nodes: new Array(66).fill(0), path: new Array(6).fill(0) });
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

const board = (spec) => { // spec: { overlord: [flat board indexes], ... }
  const n = new Array(66).fill(0);
  Object.entries(spec).forEach(([b, ks]) => ks.forEach((k) => { n[MS.BRANCHES.indexOf(b) * 22 + k] = 1; }));
  return n;
};
const at = (t, i) => MS.slotOf(t, i);

test("skill board is 2-4-4-4-4-4 (22 nodes) per branch with shared 2-3-2-3-2-1 caps", () => {
  assert.deepEqual(MS.COLS, [2, 4, 4, 4, 4, 4]);
  assert.equal(MS.COLS.reduce((a, b) => a + b, 0), 22);
  assert.equal(MS.PER, 22);
  assert.equal(MS.SLOTS, 66);
  assert.deepEqual(MS.CAPS, [2, 3, 2, 3, 2, 1]);
  assert.equal(MS.TOTAL, 13);
  assert.equal(MS.slotOf(5, 3), 21);
  assert.equal(MS.blankHero().nodes.length, 66);
});

test("same position can be active in two branches; row caps and max 2 branches are enforced", () => {
  // Overlord 9 + Ancient 4 = 13, rows [2,3,2,3,2,1], Row 1 Col 2 and Row 2 Col 4 shared by both branches
  const ov = [at(0, 1), at(1, 3), at(1, 0), at(2, 0), at(2, 1), at(3, 0), at(3, 2), at(4, 0), at(5, 2)];
  const an = [at(0, 1), at(1, 3), at(3, 3), at(4, 3)];
  const h = MS.sanitizeHero({ lv: 3, nodes: board({ overlord: ov, ancient: an }), path: [2, 4, 0, 0, 0, 0] });
  assert.equal(MS.countBranch(h.nodes, 2), 9);
  assert.equal(MS.countBranch(h.nodes, 3), 4);
  assert.equal(MS.total(h.nodes), 13);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => MS.tierCount(h.nodes, t)), [2, 3, 2, 3, 2, 1]);
  assert.equal(MS.nodeAt(h.nodes, 1, 0, 1), 1);
  assert.equal(MS.nodeAt(h.nodes, 2, 0, 1), 1);
  assert.deepEqual(h.path, [0, 0, 0, 0, 0, 0]); // legacy path ignored
  // over-cap rows are trimmed
  const over = MS.sanitizeHero({ nodes: board({ beast: [at(5, 0), at(5, 1)], overlord: [at(5, 2)], }) });
  assert.equal(MS.tierCount(over.nodes, 5), 1);
  const allRows = MS.sanitizeHero({ nodes: board({ beast: [...Array(22).keys()] }) });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => MS.tierCount(allRows.nodes, t)), [2, 3, 2, 3, 2, 1]);
  assert.equal(MS.total(allRows.nodes), 13);
  // third branch dropped
  const three = MS.sanitizeHero({ nodes: board({ beast: [0, 2], overlord: [3, 4], ancient: [6] }) });
  assert.deepEqual(MS.activeBranches(three.nodes), ["beast", "overlord"]);
  assert.deepEqual(MS.sanitizeHero({ nodes: board({ beast: [at(1, 2)] }), path: [1, 3, 0, 0, 0, 0] }).path, [0, 0, 0, 0, 0, 0]);
});

test("old 13 slot nodes migrate without losing levels or mappings", () => {
  const legacy = [1, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2];
  const h = MS.sanitizeHero({ lv: 5, nodes: legacy, path: [1, 0, 0, 0, 0, 0] });
  assert.equal(h.lv, 5);
  assert.equal(h.nodes.length, 66);
  assert.equal(MS.nodeAt(h.nodes, 0, 0, 0), 1); // beast row 1 col 1
  assert.equal(MS.nodeAt(h.nodes, 1, 0, 1), 1); // overlord row 1 col 2
  assert.equal(MS.nodeAt(h.nodes, 0, 1, 1), 1); // beast row 2 col 2
  assert.equal(MS.nodeAt(h.nodes, 1, 5, 0), 1); // overlord row 6
  assert.equal(h.path[0], 0);
  const st = MS.sanitizeState({ heroes: { idina: { lv: 4, nodes: legacy, path: [0, 0, 0, 0, 0, 0] }, vescura: { lv: 2 } }, goals: ["idina"] });
  assert.equal(st.idina.lv, 4);
  assert.equal(st.vescura.lv, 2);
  assert.equal(MS.total(st.idina.nodes), 4);
  assert.equal(MS.sanitizeHero({ lv: 3, nodes: "junk" }).lv, 3);
});

test("m3 keeps branch mappings, compact and lossless", () => {
  const ov = [at(0, 1), at(1, 3), at(1, 0), at(2, 0), at(2, 1), at(3, 0), at(3, 2), at(4, 0), at(5, 2)];
  const an = [at(0, 1), at(1, 3), at(3, 3), at(4, 3)];
  const nodes = board({ overlord: ov, ancient: an });
  const path = [2, 4, 0, 0, 0, 0];
  const heroes = { idina: { lv: 4, nodes, path }, ulgor: { lv: 0, nodes: board({ beast: [1] }), path: [0, 0, 0, 0, 0, 0] } };
  const enc = MS.encodeCompact(heroes);
  const d = MS.decodeShare("#" + enc);
  assert.deepEqual(d.heroes, MS.sanitizeState({ heroes }));
  assert.equal(d.heroes.idina.lv, 4);
  assert.deepEqual(d.heroes.idina.nodes, nodes);
  assert.deepEqual(d.heroes.idina.path, [0, 0, 0, 0, 0, 0]);
  assert.match(enc, /^m3[A-Za-z0-9_-]*~[0-9a-z]{1,2}\.o[0-9a-z]{1,5}\.a[0-9a-z]{1,5}\.\d{6},/);
  assert.ok(enc.length < 80, enc);
  const b = MS.encodeBuild("idina", heroes.idina);
  assert.match(b, /^b20\.4\.o[0-9a-z]+\.a[0-9a-z]+\.000000$/);
  const bd = MS.decodeShare("#" + b);
  assert.equal(bd.id, "idina");
  assert.deepEqual(bd.hero, MS.sanitizeHero(heroes.idina));
  assert.deepEqual(MS.decodeShare("#" + MS.encodeBuild("idina", { lv: 1, nodes: new Array(66).fill(0), path: new Array(6).fill(0) })).hero.lv, 1);
});

test("m3 roster-only links are unchanged and old m3 mapped entries decode", () => {
  assert.equal(MS.encodeCompact({ idina: mk(6), vescura: mk(3) }), "m3G" + "A".repeat(36) + "Y");
  const d = MS.decodeShare("#m3G~0.1200000000000.100000");
  assert.equal(d.heroes.idina.lv, 6);
  assert.equal(MS.nodeAt(d.heroes.idina.nodes, 0, 0, 0), 1);
  assert.equal(MS.nodeAt(d.heroes.idina.nodes, 1, 0, 1), 1);
  assert.equal(d.heroes.idina.path[0], 0);
  assert.equal(MS.decodeShare("#m3A~o0.100000"), null);
  assert.equal(MS.decodeShare("#m3A~0.o1.a1.b1.100000"), null);
  assert.equal(MS.decodeShare("#m3A~0.o" + "z".repeat(5) + ".000000"), null, "mask above 22 bits");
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
  assert.equal(MS.nodeAt(r2.heroes.idina.nodes, 1, 0, 0), 1);
  assert.equal(MS.nodeAt(r2.heroes.idina.nodes, 0, 0, 1), 1);
  assert.equal(r2.heroes.idina.path[0], 0);
  assert.equal(MS.decodeShare("#r2").type, "roster");
  const b = MS.decodeShare("#b10.2.1000000000000.100000");
  assert.equal(b.id, "idina");
  assert.equal(b.hero.lv, 2);
  assert.equal(MS.nodeAt(b.hero.nodes, 0, 0, 0), 1);
  const r1 = MS.decodeShare("#r1" + "6" + "0".repeat(OLD_LEN - 1) + "~0.3100000000000.100000");
  assert.equal(r1.heroes.idina.lv, 6);
  assert.equal(MS.nodeAt(r1.heroes.idina.nodes, 2, 0, 0), 1);
  assert.equal(MS.decodeShare("#b10.2.10000.100000"), null);
});

test("active path UI and export text are removed", () => {
  for (const f of ["app.js", "share.js"]) {
    const src = fs.readFileSync(path.join(root, "mastery", f), "utf8");
    assert.ok(!/golden|Gold line|active path|Auto Path|Clear Path/i.test(src), f);
  }
  assert.ok(fs.readFileSync(path.join(root, "mastery/share.js"), "utf8").includes("B Beast, O Overlord, A Ancient. Unofficial fan-made tool."));
});
