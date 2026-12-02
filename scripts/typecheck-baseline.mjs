// Type-check the real sources against a known-failing baseline.
//
// The root tsconfig.json has `files: []` (it only holds project references), so a
// bare `tsc --noEmit` checks nothing and always passes. This runs tsc on the two
// real projects instead and compares the errors with typecheck-baseline.txt:
//   - every baseline error is printed as a CI warning, so the debt stays visible;
//   - a NEW error (not in the baseline) fails the step;
//   - a baseline error that no longer occurs also fails, so the baseline only
//     ever shrinks: delete the fixed line from typecheck-baseline.txt.
// Errors are keyed by file + code + message, without line numbers, so ordinary
// edits above an error do not churn the baseline.
//
// Usage: node scripts/typecheck-baseline.mjs [--update]
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const PROJECTS = ["tsconfig.app.json", "tsconfig.node.json"];
const BASELINE = "typecheck-baseline.txt";

const errors = [];
for (const p of PROJECTS) {
  const r = spawnSync("npx", ["tsc", "--noEmit", "--pretty", "false", "-p", p], { encoding: "utf8" });
  for (const line of (r.stdout + r.stderr).split("\n")) {
    const m = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/);
    if (m) errors.push({ key: `${m[1]}: ${m[4]}: ${m[5]}`, where: `${m[1]}:${m[2]}:${m[3]}` });
  }
  if (r.status !== 0 && !errors.length) { console.error(r.stdout + r.stderr); process.exit(2); }
}

const current = errors.map((e) => e.key).sort(); // a multiset: a second copy of a known error is new
if (process.argv.includes("--update")) {
  fs.writeFileSync(BASELINE, current.join("\n") + (current.length ? "\n" : ""));
  console.log(`baseline written: ${current.length} known error(s)`);
  process.exit(0);
}

const baseline = fs.existsSync(BASELINE) ? fs.readFileSync(BASELINE, "utf8").split("\n").filter(Boolean) : [];
const minus = (a, b) => { const left = [...b]; return a.filter((k) => { const i = left.indexOf(k); if (i < 0) return true; left.splice(i, 1); return false; }); };
const added = minus(current, baseline);
const fixed = minus(baseline, current);

for (const k of new Set(baseline.filter((k) => current.includes(k)))) {
  const at = errors.filter((e) => e.key === k).map((e) => e.where).join(", ");
  console.log(`::warning title=Known type error (baseline)::${at} ${k.split(": ").slice(1).join(": ")}`);
}
for (const k of added) {
  const at = errors.find((e) => e.key === k).where;
  console.log(`::error title=New type error::${at} ${k.split(": ").slice(1).join(": ")}`);
}
for (const k of fixed) console.log(`::error title=Baseline entry fixed — remove it from ${BASELINE}::${k}`);

console.log(`\ntype-check: ${current.length} error(s); ${baseline.length} in baseline, ${added.length} new, ${fixed.length} fixed`);
process.exit(added.length || fixed.length ? 1 : 0);
