/**
 * Cycle-accurate evaluator for Operation Aegis circuits (spec §5, §12–§14).
 * Runs identically in the browser (preview) and on the server (authoritative).
 */
import {
  CompType, NodeConfig, Part, PortType, SPECS, GOLDEN, LIMITS,
  inputsOf, outputsOf, latencyOf, busyOf, costOf, ways, STAGE_COST,
} from "./components";
import { P, G, mod, modpow, inv, randScalar, randId, hashChallenge } from "./params";
import { Category, costJ } from "./scoring";

export interface GraphNode {
  id: string;
  type: CompType;
  config?: NodeConfig;
}
export interface GraphEdge {
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}
export interface CircuitGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Issue {
  msg: string;
  nodeId?: string;
  nodeType?: CompType;
  rule?: "R0" | "R1" | "R2" | "R3";
  /** How many times this same problem occurred (e.g. once per request). */
  count?: number;
  /** Concrete suggestion for fixing it. */
  hint?: string;
  /** True when the problem is (most likely) a consequence of an upstream root-cause error. */
  followOn?: boolean;
  /** Internal category, e.g. "desync", "busy". */
  kind?: string;
}
/** Timing of request #0 at one component, in cycles relative to its ID arriving (T_0). */
export interface NodeTiming {
  inputs: Record<string, number | null>;
  start: number | null;
  out: number | null;
  /** Inputs that are present but arrive on different cycles. */
  skewed: boolean;
}
export interface ScheduleRow {
  nodeId: string;
  type: CompType;
  start: number | null;
  out: number | null;
}
export interface EvalResult {
  part: Part;
  ii: number;
  valid: boolean;
  correct: boolean;
  secure: boolean;
  errors: Issue[];
  security: Issue[];
  area: number;
  latency: number | null;
  J: number | null;
  category: Category;
  costBreakdown: { type: CompType; count: number; area: number }[];
  schedule: ScheduleRow[];
  timing: Record<string, NodeTiming>;
  requests: number;
}
export interface EvalOptions {
  part: Part;
  ii: number;
  requests?: number;
  auditWindow?: number;
}

type Form = Map<string, bigint>;
interface Wire {
  v: bigint;
  form: Form;
  tag: number;
}
type Stream = Map<number, Wire>;

export const T0 = 200;
const MAX_ISSUES = 40;
const EVENT_BUDGET = 500_000;
const EMPTY: Form = new Map();

const key = (node: string, port: string) => `${node}\u0000${port}`;

function addForms(a: Form, b: Form, sign: 1n | -1n): Form {
  const r = new Map(a);
  for (const [k, v] of b) {
    const nv = mod((r.get(k) ?? 0n) + sign * v);
    if (nv === 0n) r.delete(k);
    else r.set(k, nv);
  }
  return r;
}

function scaleForm(a: Form, s: bigint): Form {
  if (s === 0n) return EMPTY;
  const r: Form = new Map();
  for (const [k, v] of a) r.set(k, mod(v * s));
  return r;
}

/** R1: the form is a·S (+ public constant) with a ≠ 0 and no TRNG term. */
function isPureSecret(f: Form): boolean {
  return f.size === 1 && f.has("S");
}

/** R2: is the unit vector of S in the span of the given forms (mod q)? */
function secretInSpan(rows: Form[]): boolean {
  const basis = new Map<string, Form>(); // pivot variable -> row with pivot coefficient 1
  const reduce = (row: Form): Form => {
    let r = row;
    // Rows are reduced against all earlier pivots on insertion, so one pass in insertion order suffices.
    for (const [pivot, b] of basis) {
      const c = r.get(pivot);
      if (c) r = addForms(r, scaleForm(b, c), -1n);
    }
    return r;
  };
  for (const row of rows) {
    const r = reduce(row);
    if (r.size === 0) continue;
    const [pk, pv] = r.entries().next().value as [string, bigint];
    basis.set(pk, scaleForm(r, inv(pv)));
  }
  return reduce(new Map([["S", 1n]])).size === 0;
}

interface Validated {
  order: GraphNode[];
  srcOf: Map<string, string>; // key(target, port) -> key(source, port)
  outType: Map<string, PortType>; // key(node, port) -> resolved type
}

function validate(graph: CircuitGraph, opts: EvalOptions, errors: Issue[]): Validated | null {
  const push = (msg: string, nodeId?: string) => errors.length < MAX_ISSUES && errors.push({ msg, nodeId });
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];

  if (nodes.length > LIMITS.maxNodes) push(`Too many components (${nodes.length} > ${LIMITS.maxNodes}).`);
  if (opts.part === "A" && opts.ii !== 10) push("Part A runs at a fixed II = 10.");
  if (opts.part === "B" && !(Number.isInteger(opts.ii) && opts.ii >= 1 && opts.ii <= 9))
    push("Part B requires an integer II between 1 and 9.");

  const byId = new Map<string, GraphNode>();
  for (const n of nodes) {
    if (!n || typeof n.id !== "string" || !(n.type in SPECS)) {
      push(`Unknown component ${JSON.stringify(n?.type)}.`);
      continue;
    }
    if (byId.has(n.id)) push(`Duplicate node id ${n.id}.`, n.id);
    byId.set(n.id, n);
    const s = SPECS[n.type];
    const c = n.config ?? {};
    if (s.partBOnly && opts.part === "A") push(`${s.title} is only available in Part B.`, n.id);
    if (c.k !== undefined && c.k !== 1) {
      if (!s.pipeable) push(`${s.title} cannot be pipelined.`, n.id);
      else if (opts.part === "A") push("Pipelining (PIPE) is only available in Part B.", n.id);
      else if (!Number.isInteger(c.k) || c.k < 1 || c.k > s.lat) push(`PIPE depth must be an integer in [1, ${s.lat}].`, n.id);
    }
    if (n.type === "DELAY" && !(Number.isInteger(c.d) && c.d! >= 1 && c.d! <= LIMITS.maxDelay))
      push(`DELAY length must be an integer in [1, ${LIMITS.maxDelay}].`, n.id);
    if ((n.type === "MUX" || n.type === "DEMUX") && !(Number.isInteger(c.n) && c.n! >= 2 && c.n! <= LIMITS.maxWays))
      push(`${s.title} needs an integer number of ways in [2, ${LIMITS.maxWays}].`, n.id);
    if (n.type === "TRNG") {
      const phi = c.phi ?? 0, sn = c.strideN ?? 1, sj = c.strideJ ?? 0;
      if (!Number.isInteger(phi) || phi < LIMITS.phiMin || phi > LIMITS.phiMax)
        push(`TRNG fire offset φ must be an integer in [${LIMITS.phiMin}, ${LIMITS.phiMax}].`, n.id);
      if (!Number.isInteger(sn) || sn < 1 || sn > LIMITS.maxWays) push(`TRNG stride n must be in [1, ${LIMITS.maxWays}].`, n.id);
      if (!Number.isInteger(sj) || sj < 0 || sj >= sn) push("TRNG stride j must satisfy 0 ≤ j < n.", n.id);
    }
  }
  for (const g of GOLDEN) {
    const count = nodes.filter((n) => n?.type === g).length;
    if (count !== 1) push(`The circuit needs exactly one ${SPECS[g].title === "ID" ? "ID input" : `${SPECS[g].title} output`} (found ${count}).`);
  }

  const srcOf = new Map<string, string>();
  const adj = new Map<string, Set<string>>();
  const indeg = new Map<string, number>();
  for (const id of byId.keys()) {
    adj.set(id, new Set());
    indeg.set(id, 0);
  }
  for (const e of edges) {
    const s = byId.get(e?.source), t = byId.get(e?.target);
    if (!s || !t) {
      push("A wire references a missing component.");
      continue;
    }
    if (!outputsOf(s.type, s.config).some((p) => p.name === e.sourceHandle)) {
      push(`Wire leaves a non-existent port "${e.sourceHandle}".`, s.id);
      continue;
    }
    if (!inputsOf(t.type, t.config).some((p) => p.name === e.targetHandle)) {
      push(`Wire enters a non-existent port "${e.targetHandle}".`, t.id);
      continue;
    }
    const tk = key(t.id, e.targetHandle);
    if (srcOf.has(tk)) {
      push(`Input "${e.targetHandle}" of ${SPECS[t.type].title} has more than one wire.`, t.id);
      continue;
    }
    srcOf.set(tk, key(s.id, e.sourceHandle));
    if (!adj.get(s.id)!.has(t.id)) {
      adj.get(s.id)!.add(t.id);
      indeg.set(t.id, indeg.get(t.id)! + 1);
    }
  }
  for (const n of byId.values())
    for (const p of inputsOf(n.type, n.config))
      if (!srcOf.has(key(n.id, p.name))) push(`Input "${p.name}" of ${SPECS[n.type].title} is not connected.`, n.id);

  // Topological order (Kahn).
  const order: GraphNode[] = [];
  const queue = [...byId.keys()].filter((id) => indeg.get(id) === 0);
  while (queue.length) {
    const id = queue.shift()!;
    order.push(byId.get(id)!);
    for (const t of adj.get(id)!) {
      indeg.set(t, indeg.get(t)! - 1);
      if (indeg.get(t) === 0) queue.push(t);
    }
  }
  if (order.length !== byId.size) push("The circuit contains a loop. Wires must flow forward (no cycles).");

  // Resolve 'any' port types and check every wire's type.
  const outType = new Map<string, PortType>();
  for (const n of order) {
    const ins = inputsOf(n.type, n.config);
    const inTypes = ins.map((p) => outType.get(srcOf.get(key(n.id, p.name)) ?? "") ?? "any");
    ins.forEach((p, i) => {
      if (p.type !== "any" && inTypes[i] !== "any" && inTypes[i] !== p.type)
        push(`Type mismatch: "${p.name}" of ${SPECS[n.type].title} expects a ${p.type} but receives a ${inTypes[i]}.`, n.id);
    });
    if (n.type === "MUX") {
      const known = inTypes.filter((t) => t !== "any");
      if (new Set(known).size > 1) push("All MUX inputs must carry the same type.", n.id);
    }
    for (const o of outputsOf(n.type, n.config)) {
      outType.set(key(n.id, o.name), o.type === "any" ? (inTypes.find((t) => t !== "any") ?? "any") : o.type);
    }
  }
  return errors.length ? null : { order, srcOf, outType };
}

export function evaluate(graph: CircuitGraph, opts: EvalOptions): EvalResult {
  const N = opts.requests ?? 200;
  const W = Math.min(opts.auditWindow ?? 20, N);
  const ii = opts.ii;
  const errors: Issue[] = [];
  const security: Issue[] = [];
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes.filter((n) => n && n.type in SPECS) : [];

  const breakdown = new Map<CompType, { count: number; area: number }>();
  let area = 0;
  for (const n of nodes) {
    if (SPECS[n.type].golden) continue;
    const c = costOf(n.type, n.config ?? {});
    area += c;
    const b = breakdown.get(n.type) ?? { count: 0, area: 0 };
    b.count++;
    b.area += c;
    breakdown.set(n.type, b);
  }
  const base: EvalResult = {
    part: opts.part, ii, valid: false, correct: false, secure: false, errors, security,
    area, latency: null, J: null, category: "FAIL",
    costBreakdown: [...breakdown].map(([type, v]) => ({ type, ...v })).sort((a, b) => b.area - a.area),
    schedule: [], timing: {}, requests: N,
  };

  let v: Validated | null;
  try {
    v = validate(graph, opts, errors);
  } catch {
    errors.push({ msg: "Malformed circuit graph." });
    return base;
  }
  if (!v) return base;
  base.valid = true;

  const byKey = new Map<string, Issue>();
  const nodeTypeOf = new Map(v.order.map((n) => [n.id, n.type]));
  /** Report a runtime problem; repeats of the same kind on the same component are counted, not listed. */
  const affected = new Map<string, Set<number>>(); // issue key -> request tags it affected
  const report = (kind: string, nodeId: string | undefined, msg: string, hint?: string, tag?: number) => {
    const k = `${kind}:${nodeId ?? ""}`;
    const prev = byKey.get(k);
    if (tag !== undefined) {
      if (!affected.has(k)) affected.set(k, new Set());
      affected.get(k)!.add(tag);
    }
    if (prev) {
      prev.count = tag !== undefined ? affected.get(k)!.size : (prev.count ?? 1) + 1;
      return;
    }
    if (errors.length >= MAX_ISSUES) return;
    const issue: Issue = { msg, nodeId, nodeType: nodeId ? nodeTypeOf.get(nodeId) : undefined, hint, count: 1, kind: kind.split(":")[0] };
    byKey.set(k, issue);
    errors.push(issue);
  };
  const pushErr = (msg: string, nodeId?: string) => report(msg, nodeId, msg);
  const flagged = new Set<string>();
  const pushSec = (rule: Issue["rule"], msg: string, nodeId?: string) => {
    const k = `${rule}:${nodeId ?? ""}`;
    if (flagged.has(k)) return;
    flagged.add(k);
    security.push({ rule, msg, nodeId, nodeType: nodeId ? nodeTypeOf.get(nodeId) : undefined });
  };

  const S = randScalar() || 1n;
  const Y = modpow(G, S, P);
  const T = (i: number) => T0 + i * ii;
  const IDs = Array.from({ length: N }, () => randId());

  /** Cycle on which `tag` first appears in a stream, or null. */
  const arrival = (s: Stream | undefined, tag: number): number | null => {
    if (!s) return null;
    for (const [c, w] of s) if (w.tag === tag) return c;
    return null;
  };
  /** Walk upstream through DELAY / MUX / DEMUX to the component that actually produces a port's value. */
  const originOf = (nodeId: string, port: string): GraphNode | undefined => {
    let src = v!.srcOf.get(key(nodeId, port));
    for (let hops = 0; src && hops < 100; hops++) {
      const id = src.split("\u0000")[0];
      const n = v!.order.find((x) => x.id === id)!;
      // Pass through single-input components: shifting their source shifts them too.
      const only = inputsOf(n.type, n.config ?? {});
      if (only.length !== 1 || n.type === "MUX") return n;
      src = v!.srcOf.get(key(n.id, only[0].name));
    }
    return undefined;
  };
  const title = (t: CompType) => (SPECS[t].golden ? (t === "ID" ? "the ID input" : `output ${SPECS[t].title}`) : SPECS[t].title);

  const streams = new Map<string, Stream>();
  const observable = new Map<string, boolean>(); // node id -> its outputs are observable
  const sched = new Map<string, ScheduleRow>();
  const outputs = { OUT_C: new Map<number, { c: number; w: Wire }[]>(), OUT_E: new Map(), OUT_Z: new Map() } as Record<
    "OUT_C" | "OUT_E" | "OUT_Z",
    Map<number, { c: number; w: Wire }[]>
  >;
  const auditRows: Form[] = [];
  const seenForms = new Set<Form>();
  let events = 0;

  const emit = (node: GraphNode, port: string, cycle: number, w: Wire) => {
    const k = key(node.id, port);
    let s = streams.get(k);
    if (!s) streams.set(k, (s = new Map()));
    s.set(cycle, w);
    if (++events > EVENT_BUDGET) throw new Error("budget");
    if (w.tag < W && observable.get(node.id) && v!.outType.get(k) === "scalar" && w.form.size && !seenForms.has(w.form)) {
      seenForms.add(w.form);
      auditRows.push(w.form);
    }
  };
  const noteSched = (node: GraphNode, tag: number, start: number, out: number) => {
    if (tag !== 0 || sched.has(node.id)) return;
    sched.set(node.id, { nodeId: node.id, type: node.type, start, out });
  };
  const timingOf = (): Record<string, NodeTiming> => {
    const t: Record<string, NodeTiming> = {};
    for (const n of v!.order) {
      const inputs: Record<string, number | null> = {};
      for (const p of inputsOf(n.type, n.config ?? {})) {
        const a = arrival(streams.get(v!.srcOf.get(key(n.id, p.name)) ?? ""), 0);
        inputs[p.name] = a == null ? null : a - T0;
      }
      const vals = Object.values(inputs).filter((x) => x != null) as number[];
      const sc = sched.get(n.id);
      t[n.id] = {
        inputs,
        start: sc?.start == null ? null : sc.start - T0,
        out: sc?.out == null ? null : sc.out - T0,
        skewed: n.type !== "MUX" && vals.length > 1 && new Set(vals).size > 1,
      };
    }
    return t;
  };

  try {
    for (const node of v.order) {
      const cfg = node.config ?? {};
      const ins = inputsOf(node.type, cfg).map((p) => streams.get(v!.srcOf.get(key(node.id, p.name))!) ?? new Map<number, Wire>());
      const inObs = inputsOf(node.type, cfg).map((p) => observable.get(v!.srcOf.get(key(node.id, p.name))!.split("\u0000")[0]) ?? false);
      const lat = latencyOf(node.type, cfg);
      const beta = busyOf(node.type, cfg);

      switch (node.type) {
        case "ID":
          observable.set(node.id, true);
          for (let i = 0; i < N; i++) {
            emit(node, "out", T(i), { v: IDs[i], form: EMPTY, tag: i });
            noteSched(node, i, T(i), T(i));
          }
          continue;
        case "TRNG": {
          observable.set(node.id, false);
          const phi = cfg.phi ?? 0, sn = cfg.strideN ?? 1, sj = cfg.strideJ ?? 0;
          let last = -Infinity;
          for (let i = 0; i < N; i++) {
            if (i % sn !== sj) continue;
            const c = T(i) + phi;
            if (c - lat - last < beta)
              report(
                "busy",
                node.id,
                `TRNG must produce a sample every ${c - lat - last} cycles, but it needs ${beta} cycles per sample (TRNGs cannot be pipelined).`,
                `Use ${Math.ceil(beta / (c - lat - last))} TRNG copies with stride n = ${Math.ceil(beta / (c - lat - last))}, phases j = 0…${Math.ceil(beta / (c - lat - last)) - 1}, merged by a MUX_${Math.ceil(beta / (c - lat - last))} (lower each φ by 1 for the MUX latency).`,
                i,
              );
            last = c - lat;
            emit(node, "out", c, { v: randScalar(), form: new Map([[`rho:${node.id}:${i}`, 1n]]), tag: i });
            noteSched(node, i, c - lat, c);
          }
          continue;
        }
        case "DELAY":
          observable.set(node.id, inObs[0]);
          for (const [c, w] of ins[0]) {
            emit(node, "out", c + lat, w);
            noteSched(node, w.tag, c, c + lat);
          }
          continue;
        case "DEMUX": {
          observable.set(node.id, inObs[0]);
          const n = ways(cfg);
          for (const [c, w] of ins[0]) {
            emit(node, `out${w.tag % n}`, c + 1, w);
            noteSched(node, w.tag, c, c + 1);
          }
          continue;
        }
        case "MUX": {
          observable.set(node.id, inObs.every(Boolean));
          const cycles = new Set<number>();
          ins.forEach((s) => s.forEach((_, c) => cycles.add(c)));
          for (const c of [...cycles].sort((a, b) => a - b)) {
            const present = ins.map((s) => s.get(c)).filter(Boolean) as Wire[];
            if (present.length > 1) {
              report("collision", node.id, `MUX: ${present.length} inputs are valid on the same cycle.`, "Each cycle at most one input may carry a value. Check the TRNG strides/offsets or the DEMUX feeding these paths.");
              continue;
            }
            emit(node, "out", c + 1, present[0]);
            noteSched(node, present[0].tag, c, c + 1);
          }
          continue;
        }
      }

      // Synchronous units and output ports: fire when all inputs are present.
      const isOut = node.type === "OUT_C" || node.type === "OUT_E" || node.type === "OUT_Z";
      observable.set(node.id, ["MOD_EXP", "HASH", "VAULT"].includes(node.type) || (!isOut && inObs.every(Boolean)));
      const cycles = new Set<number>();
      ins.forEach((s) => s.forEach((_, c) => cycles.add(c)));
      let lastStart = -Infinity;
      for (const c of [...cycles].sort((a, b) => a - b)) {
        const ws = ins.map((s) => s.get(c));
        const ports = inputsOf(node.type, cfg);
        if (ws.some((w) => !w)) {
          const tag = ws.find(Boolean)!.tag;
          if (byKey.has(`desync:${node.id}`)) {
            report("desync", node.id, "", undefined, tag);
            continue;
          }
          const arr = ports.map((p, i) => ({ name: p.name, at: arrival(ins[i], tag) }));
          const timesTxt = arr.map((a) => `${a.name} @ ${a.at == null ? "never" : a.at - T(tag)}`).join(", ");
          const known = arr.filter((a) => a.at != null) as { name: string; at: number }[];
          const missing = arr.filter((a) => a.at == null);
          let hint: string;
          if (missing.length) {
            hint = `Input "${missing[0].name}" never receives request #${tag}. Check what feeds it (an upstream unit may be failing too).`;
          } else {
            const late = Math.max(...known.map((a) => a.at));
            const early = known.filter((a) => a.at < late);
            hint = early
              .map((a) => {
                const d = late - a.at;
                const o = originOf(node.id, a.name);
                return o?.type === "TRNG"
                  ? `"${a.name}" is ${d} cycle${d > 1 ? "s" : ""} early. It traces back to a TRNG: raise that TRNG's φ by ${d} (free, and it shifts everything that TRNG feeds), or add DELAY(${d}) on "${a.name}" (${5 * d} G).`
                  : `"${a.name}" is ${d} cycle${d > 1 ? "s" : ""} early: add DELAY(${d}) on "${a.name}"${o ? ` (it comes from ${title(o.type)})` : ""}, ${5 * d} G.`;
              })
              .join(" ");
          }
          report(
            "desync",
            node.id,
            `${title(node.type)}: inputs arrive on different cycles (request #${tag}: ${timesTxt}, counted from the ID's arrival).`,
            hint,
            tag,
          );
          continue;
        }
        const tags = new Set(ws.map((w) => w!.tag));
        if (tags.size > 1) {
          const desc = ports.map((p, i) => `${p.name} = #${ws[i]!.tag}`).join(", ");
          const spread = (Math.max(...tags) - Math.min(...tags)) * ii;
          report(
            "mix",
            node.id,
            `${title(node.type)}: inputs belong to different requests (${desc}).`,
            `One path is ${spread} cycles (a whole request period) too long or too short. Re-check the DELAY lengths feeding this unit. Reusing a value across requests also breaks R3.`,
            ws[0]!.tag,
          );
          continue;
        }
        const tag = ws[0]!.tag;
        if (isOut) {
          const m = outputs[node.type as "OUT_C"];
          const list = m.get(tag) ?? [];
          list.push({ c, w: ws[0]! });
          m.set(tag, list);
          noteSched(node, tag, c, c);
          continue;
        }
        if (c - lastStart < beta) {
          const s = SPECS[node.type];
          const gap = c - lastStart;
          const kMin = Math.ceil(s.lat / gap); // smallest PIPE depth with ⌈λ/k⌉ ≤ gap
          const copies = Math.ceil(beta / gap);
          const fixes: string[] = [];
          if (opts.part === "A") fixes.push(`In Part A every unit must finish within II = ${ii} cycles; this one needs ${beta}.`);
          else {
            if (s.pipeable && kMin <= s.lat)
              fixes.push(`set PIPE depth k = ${kMin} on this ${s.title} (busy becomes ⌈${s.lat}/${kMin}⌉ = ${Math.ceil(s.lat / kMin)}, +${(STAGE_COST[node.type] ?? 0) * (kMin - (cfg.k ?? 1))} G)`);
            fixes.push(`use ${copies} copies behind DEMUX_${copies} / MUX_${copies} (each copy then sees a request every ${copies * gap} cycles; adds 2 cycles of latency, so re-align the delays)`);
            fixes.push(`or declare a larger II (at least ${beta}, but Part B allows at most 9)`);
          }
          report(
            "busy",
            node.id,
            `${s.title} is busy for ${beta} cycles per request, but a new request reaches it every ${gap} cycle${gap > 1 ? "s" : ""}, before it has finished the previous one.`,
            opts.part === "A" ? fixes[0] : `Either ${fixes.join("; ")}.`,
            tag,
          );
        }
        lastStart = c;
        if (node.type === "MOD_EXP" && c < T(tag))
          report("precompute", node.id, `MOD_EXP starts ${T(tag) - c} cycles before its request's ID arrives.`, "Precomputing C is not allowed: make the nonce TRNG's φ ≥ 0 (plus any MUX latency).");

        const [a, b] = ws as Wire[];
        let out: Wire;
        switch (node.type) {
          case "VAULT":
            out = { v: mod(S + a.v), form: addForms(a.form, new Map([["S", 1n]]), 1n), tag };
            break;
          case "HASH":
            out = { v: hashChallenge(a.v, b.v, Y), form: EMPTY, tag };
            break;
          case "MOD_EXP":
            out = { v: modpow(G, a.v, P), form: EMPTY, tag };
            break;
          case "MOD_ADD":
            out = { v: mod(a.v + b.v), form: addForms(a.form, b.form, 1n), tag };
            break;
          case "MOD_SUB":
            out = { v: mod(a.v - b.v), form: addForms(a.form, b.form, -1n), tag };
            break;
          case "MOD_MUL":
            if (a.form.size && b.form.size) {
              pushSec("R0", "MUL multiplies two secret-dependent values (non-linear).", node.id);
              out = { v: mod(a.v * b.v), form: addForms(a.form, b.form, 1n), tag };
            } else {
              out = { v: mod(a.v * b.v), form: a.form.size ? scaleForm(a.form, b.v) : scaleForm(b.form, a.v), tag };
            }
            break;
          default:
            continue;
        }
        if (isPureSecret(out.form)) pushSec("R1", `${SPECS[node.type].title} outputs a multiple of S with no randomness left (unmasked secret).`, node.id);
        emit(node, "out", c + lat, out);
        noteSched(node, tag, c, c + lat);
      }
    }
  } catch (e) {
    if ((e as Error).message === "budget") pushErr("Simulation produced too many events. Check for runaway fan-out.");
    else pushErr("Simulation failed on this circuit.");
    return { ...base, schedule: [...sched.values()], timing: timingOf() };
  }

  // Functional check: one (C, e, z) per request, a valid proof bound to ID_i.
  let correct = errors.length === 0;
  let latency = 0;
  const outNode = (k: string) => v.order.find((n) => n.type === k)?.id;
  for (let i = 0; i < N; i++) {
    const got: Partial<Record<"OUT_C" | "OUT_E" | "OUT_Z", { c: number; w: Wire }>> = {};
    for (const k of ["OUT_C", "OUT_E", "OUT_Z"] as const) {
      const list = outputs[k].get(i) ?? [];
      if (list.length !== 1) {
        correct = false;
        if (list.length === 0)
          report(`none:${k}`, outNode(k), `Output ${SPECS[k].title} receives no value (first missing: request #${i}).`, "Nothing valid reaches this output. Fix the errors upstream of it first.", i);
        else report(`dup:${k}`, outNode(k), `Output ${SPECS[k].title} receives ${list.length} values for request #${i}.`, "A request must produce exactly one value on each output.", i);
      } else got[k] = list[0];
    }
    if (!got.OUT_C || !got.OUT_E || !got.OUT_Z) continue;
    const C = got.OUT_C.w.v, e = got.OUT_E.w.v, z = got.OUT_Z.w.v;
    const okHash = e === hashChallenge(C, IDs[i], Y);
    const okVerify = okHash && modpow(G, z, P) === (C * modpow(Y, e, P)) % P;
    if (!okHash || !okVerify) {
      correct = false;
      if (!okHash) report("badhash", outNode("OUT_E"), `e ≠ H(C, ID) (first: request #${i}).`, "The value on output e is not the hash of the C and ID of the same request. Check what is wired into HASH and into output e.", i);
      else
        report(
          "badz",
          outNode("OUT_Z"),
          `The proof does not verify: G^z ≠ C·Y^e (first: request #${i}).`,
          "z must equal r + e·S, using the same r that went into MOD_EXP. Check the arithmetic around ADD/SUB and which operand goes into each port (SUB computes a − b).",
          i,
        );
    }
    latency = Math.max(latency, Math.max(got.OUT_C.c, got.OUT_E.c, got.OUT_Z.c) - T(i));
    if (got.OUT_Z.w.tag < W && got.OUT_Z.w.form.size && !seenForms.has(got.OUT_Z.w.form)) {
      seenForms.add(got.OUT_Z.w.form);
      auditRows.push(got.OUT_Z.w.form);
    }
  }

  // Root cause vs follow-on: an error on a node downstream of another failing node is usually a consequence.
  const down = new Map<string, Set<string>>();
  for (const [tk, sk] of v.srcOf) {
    const s = sk.split("\u0000")[0], t = tk.split("\u0000")[0];
    if (!down.has(s)) down.set(s, new Set());
    down.get(s)!.add(t);
  }
  // Only problems that stop values flowing (desync, mixing, MUX collisions) can cause trouble downstream.
  // Busy-period clashes and precomputation are independent: values still flow, so they are always root causes.
  const BLOCKING = new Set(["desync", "mix", "collision"]);
  const failing = new Set(errors.filter((e) => BLOCKING.has(e.kind ?? "")).map((e) => e.nodeId).filter(Boolean) as string[]);
  const reach = new Set<string>();
  const stack = [...failing].flatMap((id) => [...(down.get(id) ?? [])]);
  while (stack.length) {
    const id = stack.pop()!;
    if (reach.has(id)) continue;
    reach.add(id);
    stack.push(...(down.get(id) ?? []));
  }
  for (const e of errors) {
    const independent = e.kind === "busy" || e.kind === "precompute";
    e.followOn = !independent && (e.nodeId ? reach.has(e.nodeId) : failing.size > 0);
  }
  errors.sort((a, b) => Number(!!a.followOn) - Number(!!b.followOn));

  if (correct && secretInSpan(auditRows))
    pushSec("R2", "S can be solved for from the observable wires (algebraic leak). Check how randomness is reused.");

  const secure = correct && security.length === 0;
  let category: Category = "FAIL";
  if (correct) category = opts.part === "A" ? (secure ? "A_SECURE" : "A_INSECURE") : secure ? "B" : "FAIL";
  return {
    ...base,
    correct,
    secure,
    latency: correct ? latency : null,
    J: correct ? costJ(opts.part, area, latency, ii) : null,
    category,
    schedule: [...sched.values()].sort((a, b) => (a.start ?? 0) - (b.start ?? 0)),
    timing: timingOf(),
  };
}

