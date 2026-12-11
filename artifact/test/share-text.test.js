const test = require("node:test"), assert = require("node:assert");
const S = require("../src/share.js");
const data = { artifacts: [
  { id: "mythic-16", name: "Death", rarity: "Mythic", ingredients: [{ id: "legendary-02", qty: 4 }] },
  { id: "mythic-19", name: "Paladin Cuirass", rarity: "Mythic", ingredients: [{ id: "legendary-26", qty: 4 }] },
  { id: "legendary-02", name: "Earrings of Tranquility", rarity: "Legendary", ingredients: [] },
  { id: "legendary-26", name: "Relentless Knight's Helmet", rarity: "Legendary", ingredients: [] },
] };
const V = {
  pvp: false, progress: ["You are working on Basic."],
  hero: { kind: "craft", items: [{ id: "mythic-19", name: "Paladin Cuirass", cost: 7290, tier: 1, copy: 1 }], cost: 7290, left: 2710, have: 10000 },
  next: [{ id: "mythic-16", name: "Death", copyNo: 2, tier: 2, text: "you need 4 more Earrings of Tranquility (you have 0 of 4)" }],
  craftable: [{ id: "mythic-19", name: "Paladin Cuirass", group: "Basic", have: 4, qty: 4, ingredient: "Relentless Knight's Helmet", owned: 0 }],
};
const state = { mythics: { "mythic-16": 1 }, legendaryCopies: { "legendary-26": 4 } };

test("share model carries the recommendation and what is next", () => {
  const m = S.model(V, state, data, { essence: 10000 });
  assert.equal(m.rec.kind, "craft");
  assert.deepEqual(m.rec.items.map((r) => [r.name, r.group, r.cost]), [["Paladin Cuirass", "Basic", 7290]]);
  assert.equal(m.rec.left, 2710);
  assert.deepEqual(m.next.map((n) => [n.name, n.copy, n.group]), [["Death", 2, "Intermediate"]]);
  assert.ok(S.neededIds(m).includes("mythic-19") && S.neededIds(m).includes("mythic-16"));
});

test("share text is plain and says what to craft, what is next, what is craftable and what is owned", () => {
  const m = S.model(V, state, data, { essence: 10000 });
  const t = S.toText(m, "Craft Paladin Cuirass and max it.\nNext to craft: Death - you need 4 more Earrings of Tranquility.");
  assert.match(t, /Dimensional Essence: 10,000/);
  assert.match(t, /RECOMMENDED NOW\n- Craft Paladin Cuirass \[Basic\], cost 7,290/);
  assert.match(t, /left after/);
  assert.match(t, /NEXT TO CRAFT\n- Death \(2nd copy\) \[Intermediate\]: you need 4 more/);
  assert.match(t, /ADVICE\n- Craft Paladin Cuirass and max it\./);
  assert.doesNotMatch(t, /- Next to craft:/); // not repeated under ADVICE
  assert.match(t, /- Paladin Cuirass \[Basic\]: has 4\/4 Relentless Knight's Helmet/);
  assert.match(t, /Mythics \(1\): Death/);
  assert.match(t, /Legendaries \(4 copies, 1 types\): Relentless Knight's Helmet x4/);
  assert.doesNotMatch(t, /<|>|\u0001|\u0002/); // no markup, no icon markers
});

test("share text says to save when nothing is craftable", () => {
  const m = S.model({ ...V, hero: { kind: "save", have: 3000, per: 7290 }, next: [], craftable: [] }, { mythics: {}, legendaryCopies: {} }, data, { essence: 3000 });
  const t = S.toText(m, "");
  assert.match(t, /Save Dimensional Essence\. Don't craft yet: you have 3,000/);
  assert.match(t, /CAN CRAFT RIGHT NOW \(0[^\n]*\n- none yet/);
});
