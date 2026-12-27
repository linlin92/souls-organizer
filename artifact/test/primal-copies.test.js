// An owned Primal counts as a copy of its base Mythic (Primal Demonic Beast Fang -> Demonic Beast Fang, and so on).
const test = require("node:test");
const assert = require("node:assert");
const A = require("../src/advisor.js");
const data = { artifacts: require("../data/artifacts.json"), rules: require("../data/rules.json"), upgrade: require("../data/upgrade_cost.json") };

const FANG = "mythic-05", MACE = "mythic-03", STAFF = "mythic-11";
const PFANG = "primal-03", PMACE = "primal-02", PSTAFF = "primal-01";
const run = (mythics, primals, legendaryCopies) => A.advise(data, { essence: 10000000, spareEssenceFlames: 0, mythics, primals, legendaryCopies: legendaryCopies || {}, pvp: false });
const item = (res, id) => res.tiers.flatMap((t) => t.items || []).filter((s) => s.id === id).sort((a, b) => b.need - a.need)[0];
const ownedOf = (res, id) => item(res, id).owned;
const suggests = (res, id, copyNo) => [...res.next, ...res.nextRest].some((n) => n.id === id && n.copyNo === copyNo);
const rich = { "legendary-07": 40, "legendary-12": 40, "legendary-22": 40 };

test("every Primal in the data is made from a Mythic (the mapping is derived from the data)", () => {
  const primals = data.artifacts.filter((a) => a.rarity === "Primal");
  assert.deepStrictEqual(primals.map((p) => p.id).sort(), [PSTAFF, PMACE, PFANG]);
  for (const p of primals) assert.strictEqual(data.artifacts.find((a) => a.id === p.ingredients[0].id).rarity, "Mythic");
});

test("1 Mythic Fang + 1 Primal Fang = 2 Fangs owned, no 2nd Fang is recommended", () => {
  const res = run({ [FANG]: 1 }, { [PFANG]: 1 }, rich);
  assert.strictEqual(ownedOf(res, FANG), 2);
  assert.ok(item(res, FANG).done);
  assert.ok(!res.plan.some((p) => p.itemId === FANG));
  assert.ok(!suggests(res, FANG, 2));
});

test("1 Mythic Fang alone still wants the 2nd Fang", () => {
  const res = run({ [FANG]: 1 }, {}, rich);
  assert.strictEqual(ownedOf(res, FANG), 1);
  assert.ok(!item(res, FANG).done);
});

test("0 Mythic Fang + 1 Primal Fang = 1 Fang owned (first copy done)", () => {
  const res = run({}, { [PFANG]: 1 }, rich);
  const t1 = res.tiers[0].items.find((s) => s.id === FANG);
  assert.strictEqual(t1.owned, 1);
  assert.ok(t1.done);
  // the plan must treat it exactly like one owned Mythic Fang
  const same = run({ [FANG]: 1 }, {}, rich);
  assert.deepStrictEqual(res.plan.filter((p) => p.itemId === FANG).length, same.plan.filter((p) => p.itemId === FANG).length);
});

test("1 Mythic Mace + 1 Primal Mace = 2 Maces, 0 + 1 = 1 Mace", () => {
  assert.strictEqual(ownedOf(run({ [MACE]: 1 }, { [PMACE]: 1 }), MACE), 2);
  const res = run({}, { [PMACE]: 1 }, rich);
  assert.strictEqual(ownedOf(res, MACE), 1);
  assert.ok(res.tiers[0].items.find((s) => s.id === MACE).done);
});

test("Primal Staff of Bloodlord counts toward Staff of Bloodlord", () => {
  // Staff is in no tier, so read it from the "what can you craft" list
  const row = (res) => res.craftable.find((c) => c.id === STAFF);
  assert.strictEqual(row(run({ [STAFF]: 1 }, { [PSTAFF]: 1 }, rich)).owned, 2);
  assert.strictEqual(row(run({}, { [PSTAFF]: 1 }, rich)).owned, 1);
});

test("Primals never count toward a different Mythic, and never become recommendations", () => {
  const res = run({}, { [PFANG]: 1 }, rich);
  assert.strictEqual(ownedOf(res, MACE), 0);
  const ids = [...res.plan.map((p) => p.itemId), ...res.next.map((n) => n.id), ...res.nextRest.map((n) => n.id)];
  for (const id of [PFANG, PMACE, PSTAFF]) assert.ok(!ids.includes(id));
  assert.deepStrictEqual(res.caution.length > 0, true);
});

test("the caller's state is left alone (inventory stays separate)", () => {
  const st = { essence: 0, mythics: { [FANG]: 1 }, primals: { [PFANG]: 1 }, legendaryCopies: {} };
  A.advise(data, st);
  assert.deepStrictEqual(st.mythics, { [FANG]: 1 });
  assert.deepStrictEqual(st.primals, { [PFANG]: 1 });
});

test("Late unlock counts Primal copies like Mythic copies", () => {
  const items = data.rules.tiers.filter((t) => data.rules.late.unlockAfterTiers.includes(t.tier)).flatMap((t) => t.items.filter((i) => !i.optional));
  const needed = Math.ceil(items.length * data.rules.late.fraction - 1e-9);
  // own every item except Fang copies / Mace, which are only covered by Primals
  const base = {};
  for (const i of items) base[i.id] = Math.max(base[i.id] || 0, i.need);
  const fangNeed = base[FANG] || 0, maceNeed = base[MACE] || 0;
  const withPrimal = run({ ...base, [FANG]: Math.max(0, fangNeed - 1), [MACE]: 0 }, { [PFANG]: fangNeed ? 1 : 0, [PMACE]: maceNeed }).lateOpen;
  assert.ok(withPrimal);
  assert.ok(needed > 0);
});
