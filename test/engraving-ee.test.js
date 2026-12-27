const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
globalThis.window = globalThis;
require("../mastery/roster.js");
const EE = require("../engraving/share.js");

const hero = (eng, ee, goal = false) => ({ eng, ee, goal });

test("roster covers all 78 heroes, each with a portrait and race icon", () => {
  assert.equal(EE.IDS.length, 78);
  assert.equal(new Set(EE.IDS).size, 78);
  assert.deepEqual([...EE.ORDER].sort((a, b) => a - b), EE.IDS.map((_, i) => i));
  for (const [id, , race] of EE.HEROES) {
    assert.ok(fs.existsSync(path.join(root, "tierlist/icons", id + ".webp")), id);
    assert.ok(fs.existsSync(path.join(root, "icons/race", race + ".png")), race);
  }
});

test("all 8 icons exist", () => {
  for (const f of ["eng-0", "eng-10", "eng-20", "eng-30", "eng-40", "mark", "apple", "egg"]) assert.ok(fs.existsSync(path.join(root, "engraving/icons", f + ".png")), f);
});

test("engraving costs for every tier from +0", () => {
  const exp = { e10: [162, 0], e20: [532, 10], e30: [1102, 40], e40: [1872, 100] };
  for (const [t, [a, e]] of Object.entries(exp)) assert.deepEqual(EE.remaining(hero(0, null), t), { marks: 0, apples: a, eggs: e }, t);
  assert.deepEqual(EE.totalEngraving(), { marks: 0, apples: 1872, eggs: 100 });
});

test("engraving costs subtract current progress and never go negative", () => {
  assert.deepEqual(EE.remaining(hero(20, null), "e40"), { marks: 0, apples: 1340, eggs: 90 });
  assert.deepEqual(EE.remaining(hero(30, null), "e30"), { marks: 0, apples: 0, eggs: 0 });
  assert.deepEqual(EE.remaining(hero(40, null), "e10"), { marks: 0, apples: 0, eggs: 0 });
  assert.deepEqual(EE.remaining(hero(10, null), "e20"), { marks: 0, apples: 370, eggs: 10 });
});

test("EE transitions", () => {
  assert.deepEqual(EE.EE_STEPS.map((s) => [s.marks, s.apples, s.eggs]), [[1000, 0, 0], [1500, 100, 0], [2000, 100, 5], [2500, 100, 10]]);
  assert.deepEqual(EE.totalEE(), { marks: 7000, apples: 300, eggs: 15 });
  const at = (ee) => EE.remaining(hero(40, ee), "e40ee");
  assert.deepEqual(at(null), { marks: 7000, apples: 300, eggs: 15 });
  assert.deepEqual(at(0), { marks: 6000, apples: 300, eggs: 15 });
  assert.deepEqual(at(1), { marks: 4500, apples: 200, eggs: 15 });
  assert.deepEqual(at(2), { marks: 2500, apples: 100, eggs: 10 });
  assert.deepEqual(at(3), { marks: 0, apples: 0, eggs: 0 });
});

test("e40 + EE combines engraving and EE; engraving targets ignore EE", () => {
  assert.deepEqual(EE.remaining(hero(0, null), "e40ee"), { marks: 7000, apples: 2172, eggs: 115 });
  assert.deepEqual(EE.remaining(hero(30, 1), "e40ee"), { marks: 4500, apples: 970, eggs: 75 });
  assert.deepEqual(EE.remaining(hero(0, 3), "e40"), { marks: 0, apples: 1872, eggs: 100 });
  assert.equal(EE.remaining(hero(0, null), "nope"), null);
  assert.equal(EE.TARGETS[EE.TARGETS.length - 1].id, "e40ee");
  assert.deepEqual(EE.TARGETS.map((t) => t.label), ["+10", "+20", "+30", "+40", "e40 + EE"]);
});

test("share link round-trips every engraving and EE combination", () => {
  const heroes = {};
  let k = 0;
  for (const eng of EE.ENG_TIERS) for (const ee of EE.EE_LEVELS) for (const goal of [false, true]) {
    const h = hero(eng, ee, goal);
    if (!EE.isBlank(h)) heroes[EE.IDS[k++ % 78]] = h;
  }
  const link = EE.encodeCompact(heroes);
  assert.match(link, /^e1[A-Za-z0-9_-]+$/);
  const d = EE.decodeShare("#" + link);
  assert.equal(d.type, "roster");
  assert.deepEqual(d.heroes, EE.sanitizeState({ heroes }));
  // each of the 50 states, one hero at a time
  for (const eng of EE.ENG_TIERS) for (const ee of EE.EE_LEVELS) for (const goal of [false, true]) {
    const h = hero(eng, ee, goal), id = EE.IDS[77];
    const back = EE.decodeShare("#" + EE.encodeCompact({ [id]: h }));
    assert.deepEqual(back.heroes[id], EE.isBlank(h) ? undefined : h);
  }
});

test("empty roster and last hero encode compactly", () => {
  assert.equal(EE.encodeCompact({}), "e1");
  assert.deepEqual(EE.decodeShare("#e1").heroes, {});
  assert.ok(EE.encodeCompact({ ulgor: hero(40, 3) }).length <= 80);
});

test("invalid share input is rejected", () => {
  for (const bad of ["", "#", "#m3AAA", "#e2AAA", "#e1!!", "#e1" + "A".repeat(79), "#e1" + "_", "#e1y", null, undefined]) assert.equal(EE.decodeShare(bad), null, String(bad));
});

test("sanitize rejects bad values and defaults to blank", () => {
  assert.deepEqual(EE.sanitizeHero(null), hero(0, null, false));
  assert.deepEqual(EE.sanitizeHero({ eng: 15, ee: 9, goal: "yes" }), hero(0, null, false));
  assert.deepEqual(EE.sanitizeHero({ eng: 40, ee: 0, goal: true }), hero(40, 0, true));
  const s = EE.sanitizeState({ heroes: { idina: { eng: 20 }, nobody: { eng: 40 }, milia: { eng: 0, ee: null } } });
  assert.deepEqual(Object.keys(s), ["idina"]);
  assert.deepEqual(EE.sanitizeState(null), {});
});

test("stats count engraving, max, EE, EE3 and goals", () => {
  const s = EE.stats({ idina: hero(40, 3, true), milia: hero(10, 0), ken: hero(0, null, true), jack: hero(0, 1) });
  assert.deepEqual(s, { engraved: 2, max: 1, ee: 3, ee3: 1, goals: 2 });
});

test("page wiring: hub link, mastery nav, no em dashes or middle dots", () => {
  assert.ok(fs.readFileSync(path.join(root, "hub/index.html"), "utf8").includes('href="engraving/"'));
  assert.ok(fs.readFileSync(path.join(root, "mastery/index.html"), "utf8").includes('href="../engraving/"'));
  for (const f of ["index.html", "app.js", "share.js", "style.css"]) {
    const t = fs.readFileSync(path.join(root, "engraving", f), "utf8");
    assert.ok(!/[—·•]|&mdash;|&middot;/.test(t), f);
  }
});

test("EE crest lit-diamond count: None = no crest, EE0 = 0, EE1 = 1, EE2 = 2, EE3 = 3", () => {
  assert.deepEqual([null, 0, 1, 2, 3].map(EE.crestLit), [0, 0, 1, 2, 3]);
  const lit = (n) => {
    let count = 0;
    const g = { addColorStop() {} };
    const c = new Proxy({}, { get: (t, k) => k === "createLinearGradient" ? () => { count++; return g; } : () => {}, set: () => true });
    EE.drawCrest(c, 50, 0, 40, n);
    return count;
  };
  assert.deepEqual([null, 0, 1, 2, 3].map((ee) => lit(EE.crestLit(ee))), [0, 0, 1, 2, 3]);
});

test("parseMasteryMap reads souls-mastery-v1 and survives bad input", () => {
  const [a, b, c, d] = EE.IDS;
  const raw = JSON.stringify({ heroes: { [a]: { lv: 6 }, [b]: { lv: 3 }, [c]: { lv: 0 }, [d]: { lv: 99 }, nope: { lv: 4 } } });
  assert.deepEqual(EE.parseMasteryMap(raw), { [a]: 6, [b]: 3, [d]: 6 });
  assert.deepEqual(EE.parseMasteryMap({ heroes: { [a]: { lv: 2.9 }, [b]: { lv: "4" }, [c]: { lv: -1 }, [d]: null } }), { [a]: 2 });
  for (const bad of [null, undefined, "", "{", "[]", "123", '{"heroes":5}', '{"heroes":null}', {}]) assert.deepEqual(EE.parseMasteryMap(bad), {}, String(bad));
});

test("#e1 links: plain links carry no mastery, optional suffix round-trips", () => {
  const heroes = { [EE.IDS[0]]: hero(40, 3), [EE.IDS[5]]: hero(10, null, true) };
  const plain = EE.encodeCompact(heroes);
  assert.ok(!plain.includes("."));
  assert.equal(EE.encodeCompact(heroes, {}), plain);
  assert.deepEqual(EE.decodeShare("#" + plain).mastery, {});
  assert.deepEqual(EE.decodeShare("#" + plain).heroes, EE.decodeShare("#" + EE.encodeCompact(heroes, { [EE.IDS[1]]: 2 })).heroes);

  const mastery = { [EE.IDS[0]]: 6, [EE.IDS[1]]: 3, [EE.IDS[77]]: 1 };
  const link = EE.encodeCompact(heroes, mastery);
  assert.ok(link.startsWith(plain + "."));
  const d = EE.decodeShare("#" + link);
  assert.deepEqual(d.heroes, EE.decodeShare("#" + plain).heroes);
  assert.deepEqual(d.mastery, mastery);
  assert.deepEqual(EE.decodeShare("#e1.3").mastery, { [EE.IDS[0]]: 3 });
});

test("#e1 links: malformed mastery suffix is rejected", () => {
  for (const bad of ["#e1A.7", "#e1A.x", "#e1A." + "1".repeat(79), "#e1A.1.2"]) assert.equal(EE.decodeShare(bad), null, bad);
});
