// Run with node --test tests/sparkline.test.js. No browser or packages required.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

// Exercise the actual dashboard functions without starting the DOM event loop.
const source = fs.readFileSync(path.join(__dirname, "../assets/app.js"), "utf8");
const series = {};
const window = {
  ACADEMIC_SKILLS_HISTORY: { series },
  ACADEMIC_SKILLS_RANKINGS: { metadata: { generated_at: "2026-12-11T18:15:36Z" }, items: [] },
};
vm.runInNewContext(source.slice(0, source.indexOf("/* ---------- init ---------- */")) +
  "Object.assign(window, { sparkline, drawerHistoryBlock }); })();", {
  window, localStorage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
});

test("30 elapsed days include the baseline, preserve gaps and use real endpoints", () => {
  series.sample = [
    { date: "2026-11-10", stars: 500 },
    { date: "2026-11-11", stars: 110 },
    { date: "2026-11-14", stars: 90 },
    { date: "2026-12-10", stars: 120 },
    { date: "2026-12-11", stars: 100 },
  ];
  const svg = window.sparkline("sample", 300, 28);
  assert.match(svg, /110→100/);
  assert.match(svg, /30d/);
  const points = svg.match(/points="([^"]+)"/)[1].split(" ");
  assert.deepEqual(points.map(p => Number(p.split(",")[0])), [0, 30, 290, 300]);
  const drawer = window.drawerHistoryBlock("sample");
  assert.match(drawer, /500→100/);
  assert.match(drawer, /-400/);
});

test("stale history is excluded and single points have finite coordinates", () => {
  series.short = [{ date: "2026-10-01", stars: 10 }];
  assert.doesNotMatch(window.sparkline("short"), /polyline/);
  series.short.push({ date: "2026-12-10", stars: 40 });
  const svg = window.sparkline("short");
  assert.match(svg, /40→40/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
  assert.doesNotMatch(window.sparkline("missing"), /polyline/);
});
