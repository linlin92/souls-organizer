const test = require("node:test"), assert = require("node:assert");
globalThis.window = globalThis;
require("../mastery/roster.js");
const RF = require("../mastery/roster.js");
const ST = ["max", "part", "none"];
const f = (status, race, q = "") => ({ status, race, q });
const stat = (s) => (v) => v === s;

test("toggle adds and removes chips; All clears", () => {
  let s = RF.toggle([], "max", ST);
  s = RF.toggle(s, "part", ST);
  assert.deepEqual(s, ["max", "part"]);
  assert.deepEqual(RF.toggle(s, "max", ST), ["part"]);
  assert.deepEqual(RF.toggle(s, "all", ST), []);
  assert.deepEqual(RF.toggle(["part"], "part", ST), []);
});

test("All is active only when nothing is selected", () => {
  assert.ok(RF.isActive([], "all"));
  assert.ok(!RF.isActive(["max"], "all"));
  assert.ok(RF.isActive(["max"], "max"));
});

test("selecting every chip behaves like All", () => {
  assert.deepEqual(RF.toggle(["max", "part"], "none", ST), []);
});

test("old single values load as one-item selections", () => {
  assert.deepEqual(RF.normalize("max", ST), ["max"]);
  assert.deepEqual(RF.normalize("all", ST), []);
  assert.deepEqual(RF.normalize(null, ST), []);
  assert.deepEqual(RF.normalize(["bogus", "max", "max"], ST), ["max"]);
});

test("OR within a row", () => {
  assert.ok(RF.matchRow(["max", "part"], stat("part")));
  assert.ok(!RF.matchRow(["max", "part"], stat("none")));
  assert.ok(RF.matchRow([], stat("none")));
});

test("AND across status, race and search", () => {
  const sel = f(["max", "part"], ["elf", "human"], "ra");
  assert.ok(RF.matchHero(sel, stat("max"), "human", "Rakan"));
  assert.ok(!RF.matchHero(sel, stat("none"), "human", "Rakan"));
  assert.ok(!RF.matchHero(sel, stat("max"), "horde", "Rakan"));
  assert.ok(!RF.matchHero(sel, stat("max"), "human", "Ken"));
  assert.ok(RF.matchHero(f([], [], ""), stat("x"), "undead", "Anyone"));
});
