import { evaluate } from "../lib/aegis/evaluate";
import { points, REFERENCE_J } from "../lib/aegis/scoring";
import * as R from "./reference-designs";

const cases: [string, keyof typeof R, "A" | "B", number, { area?: number; lat?: number; correct: boolean; secure?: boolean; pts?: number }][] = [
  ["A1 canonical", "A1", "A", 10, { area: 1525, lat: 17, correct: true, secure: true, pts: 50 }],
  ["A3 VAULT(r)", "A3", "A", 10, { area: 1165, lat: 16, correct: true, secure: false, pts: 15 }],
  ["B1 PIPE(EXP,2)", "B1", "B", 5, { area: 1585, lat: 17, correct: true, secure: true, pts: 100 }],
  ["B2 II=2", "B2", "B", 2, { area: 2857, lat: 18, correct: true, secure: true, pts: 99.3 }],
  ["B3 replicate", "B3", "B", 1, { area: 8175, lat: 23, correct: true, secure: true, pts: 70 }],
  ["B4 pipelined", "B4", "B", 1, { area: 4269, lat: 20, correct: true, secure: true, pts: 98.9 }],
  ["B1 at II=4 (busy)", "B1", "B", 4, { correct: false }],
  ["A1 in part B at II=10", "A1", "B", 10, { correct: false }],
  ["Desync (Trap 1)", "DESYNC", "A", 10, { correct: false }],
];

let fail = 0;
for (const [name, k, part, ii, exp] of cases) {
  const t0 = performance.now();
  const r = evaluate(R[k] as never, { part, ii, requests: 200 });
  const ms = (performance.now() - t0).toFixed(0);
  const cat = r.category;
  const pts = r.J && cat !== "FAIL" ? points(cat, r.J, REFERENCE_J[cat]) : 0;
  const ok =
    r.correct === exp.correct &&
    (exp.area === undefined || r.area === exp.area) &&
    (exp.lat === undefined || r.latency === exp.lat) &&
    (exp.secure === undefined || r.secure === exp.secure) &&
    (exp.pts === undefined || Math.abs(pts - exp.pts) < 0.06);
  if (!ok) fail++;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${name.padEnd(24)} area=${r.area} lat=${r.latency} correct=${r.correct} secure=${r.secure} pts=${pts.toFixed(1)} (${ms} ms)`,
  );
  const notes = [...r.errors.slice(0, 2).map((e) => "  err: " + e.msg), ...r.security.map((s) => `  ${s.rule}: ${s.msg}`)];
  if (notes.length) console.log(notes.join("\n"));
}
process.exit(fail ? 1 : 0);
