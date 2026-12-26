// Synthetic roster screens: 5 card columns, dark gutters, HUD on top and nav on the bottom.
// Run at two different aspect ratios to prove the grid is detected, not hardcoded.
const test = require("node:test"), assert = require("node:assert");
const S = require("../mastery/scan.js");

function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function canvas(W, H) { return { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }; }
function put(img, x, y, r, g, b) { const i = (y * img.width + x) * 4; img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255; }
// kind: "maxed" magenta diamond lattice, "purple" flat purple hair blob, "dark" dark diagonal stripes, "plain" textured art
function card(img, x0, y0, w, h, kind, seed) {
  const R = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = [90 + 40 * Math.sin((x + seed) / 5) * Math.cos(y / 7), 70 + 30 * Math.sin(y / 6), 60 + 20 * Math.cos(x / 4)];
    const border = x < 3 || y < 3 || x >= w - 3 || y >= h - 3;
    if (border) c = kind === "glow" ? [255, 215, 110] : [200, 160, 60];
    else if (y > h * 0.75) c = [40, 30, 30];
    else if (kind === "glow" && x >= w * 0.82 && y < h * 0.14) c = [255, 235, 150];
    else if (kind === "maxed" && y < h * 0.7) {
      const u = ((x + y) % 12), v = ((x - y + 1000) % 12);
      if (u < 2 || v < 2) c = [255, 70 + (R() * 40 | 0), 230];
    } else if (kind === "purple" && x > w * 0.2 && x < w * 0.8 && y < h * 0.5) c = [190, 60, 230];
    else if (kind === "dark" && ((x + y) % 10) < 3) c = [10, 10, 10];
    put(img, x0 + x, y0 + y, ...c.map((n) => Math.max(0, Math.min(255, n))));
  }
}
function screen(W, H, kinds) {
  const img = canvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(img, x, y, 12, 10, 14);
  const hud = Math.round(H * 0.08), nav = Math.round(H * 0.1), side = Math.round(W * 0.03), gut = Math.round(W * 0.015);
  const cw = Math.floor((W - 2 * side - 4 * gut) / 5), ch = Math.round(cw / 0.76);
  for (let y = 0; y < hud; y++) for (let x = 0; x < W; x++) put(img, x, y, 90, 80, 70);
  for (let y = H - nav; y < H; y++) for (let x = 0; x < W; x++) put(img, x, y, 90, 80, 70);
  let k = 0;
  for (let y = hud + gut; y + ch < H - nav; y += ch + gut) for (let c = 0; c < 5; c++) card(img, side + c * (cw + gut), y, cw, ch, kinds[k++ % kinds.length], k * 7);
  return img;
}

for (const [W, H] of [[540, 960], [720, 900]]) {
  test(`grid detected at ${W}x${H}`, () => {
    const g = S.detectGrid(screen(W, H, ["plain"]));
    assert.ok(g, "grid found");
    assert.strictEqual(g.cols.length, 5);
    assert.ok(g.rows.length >= 2, "rows " + g.rows.length);
    g.cards.forEach((c) => { const ar = c.w / c.h; assert.ok(ar > 0.62 && ar < 0.88, "aspect " + ar); });
  });
  test(`glow corner plus frame flags maxed without a wave at ${W}x${H}`, () => {
    const img = screen(W, H, ["glow", "plain", "purple", "dark", "plain"]);
    const g = S.detectGrid(img);
    g.cards.forEach((c, i) => {
      const r = S.shimmerScore(img, g.gray, c);
      assert.strictEqual(r.ok, i % 5 === 0, `card ${i}`);
      if (i % 5 === 0) { assert.ok(r.glow && !r.wave, "glow only"); assert.ok(r.mag < 0.04); }
    });
  });
  test(`shimmer flags only maxed cards at ${W}x${H}`, () => {
    const img = screen(W, H, ["maxed", "purple", "dark", "plain", "plain"]);
    const g = S.detectGrid(img);
    const flags = g.cards.map((c) => S.shimmerScore(img, g.gray, c).ok);
    g.cards.forEach((c, i) => assert.strictEqual(flags[i], i % 5 === 0, `card ${i}`));
    assert.ok(flags.some(Boolean));
  });
}

test("matching ignores shimmer pixels", () => {
  const N = S.N, R = rng(3), base = new Float32Array(N * N), other = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { base[i] = R() * 255; other[i] = R() * 255; }
  const tb = S.makeTemplate(base), to = S.makeTemplate(other);
  const masked = new Uint8Array(N * N), g = new Float32Array(base);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { masked[y * N + x] = 1; g[y * N + x] = 255; }
  assert.ok(S.matchScore({ g, masked }, tb) > S.matchScore({ g, masked }, to) + 0.3);
});

test("video frames: cluster keeps the lowest pink sighting for the hero id", () => {
  const N = S.N, R = rng(9), g = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) g[i] = R() * 255;
  const none = new Uint8Array(N * N);
  const pinky = { id: "wrong", s: 0.9, pink: 0.2, g: new Float32Array(g), masked: none };
  const clean = { id: "right", s: 0.7, pink: 0.0, g: new Float32Array(g), masked: none };
  const other = new Float32Array(N * N); for (let i = 0; i < N * N; i++) other[i] = R() * 255;
  const diff = { id: "diff", s: 0.8, pink: 0.1, g: other, masked: none };
  const cl = [];
  assert.strictEqual(S.addSighting(cl, pinky), true);
  assert.strictEqual(S.addSighting(cl, clean), true);
  assert.strictEqual(S.addSighting(cl, diff), true);
  assert.strictEqual(cl.length, 2);
  assert.deepStrictEqual(S.resolveClusters(cl).map((r) => r.id).sort(), ["diff", "right"]);
});
