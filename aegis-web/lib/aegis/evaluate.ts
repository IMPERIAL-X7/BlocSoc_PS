/**
 * Cycle-accurate evaluator for Operation Aegis circuits (spec §5, §12–§14).
 * Runs identically in the browser (preview) and on the server (authoritative).
 */
import {
  CompType, NodeConfig, Part, PortType, SPECS, GOLDEN, LIMITS,
  inputsOf, outputsOf, latencyOf, busyOf, costOf, ways,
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
  rule?: "R0" | "R1" | "R2" | "R3";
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
    schedule: [], requests: N,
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

  const pushErr = (msg: string, nodeId?: string) => errors.length < MAX_ISSUES && errors.push({ msg, nodeId });
  const flagged = new Set<string>();
  const pushSec = (rule: Issue["rule"], msg: string, nodeId?: string) => {
    const k = `${rule}:${nodeId ?? ""}`;
    if (flagged.has(k)) return;
    flagged.add(k);
    security.push({ rule, msg, nodeId });
  };

  const S = randScalar() || 1n;
  const Y = modpow(G, S, P);
  const T = (i: number) => T0 + i * ii;
  const IDs = Array.from({ length: N }, () => randId());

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
            if (c - lat - last < beta) pushErr(`TRNG fires again after ${c - lat - last} cycles but needs ${beta} (busy period). Use more TRNG copies with a stride.`, node.id);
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
              pushErr(`MUX collision at cycle ${c}: ${present.length} inputs valid at once.`, node.id);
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
        if (ws.some((w) => !w)) {
          const got = ws.find(Boolean)!;
          pushErr(`Desync at cycle ${c}: only some inputs are valid (request #${got.tag}). Align them with DELAYs.`, node.id);
          continue;
        }
        const tags = new Set(ws.map((w) => w!.tag));
        if (tags.size > 1) {
          pushErr(`Mixes requests ${[...tags].map((t) => "#" + t).join(" and ")} at cycle ${c}. (Reusing a value across requests also breaks R3.)`, node.id);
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
        if (c - lastStart < beta)
          pushErr(`${SPECS[node.type].title} restarted after ${c - lastStart} cycles, but its busy period is ${beta}.`, node.id);
        lastStart = c;
        if (node.type === "MOD_EXP" && c < T(tag)) pushErr(`MOD_EXP starts before request #${tag} arrives (precomputation is not allowed).`, node.id);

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
    return { ...base, schedule: [...sched.values()] };
  }

  // Functional check: one (C, e, z) per request, a valid proof bound to ID_i.
  let correct = errors.length === 0;
  let latency = 0;
  let reported = 0;
  for (let i = 0; i < N; i++) {
    const got: Partial<Record<"OUT_C" | "OUT_E" | "OUT_Z", { c: number; w: Wire }>> = {};
    for (const k of ["OUT_C", "OUT_E", "OUT_Z"] as const) {
      const list = outputs[k].get(i) ?? [];
      if (list.length !== 1) {
        correct = false;
        if (reported++ < 6) pushErr(`Output ${SPECS[k].title} produced ${list.length} values for request #${i} (expected exactly 1).`);
      } else got[k] = list[0];
    }
    if (!got.OUT_C || !got.OUT_E || !got.OUT_Z) continue;
    const C = got.OUT_C.w.v, e = got.OUT_E.w.v, z = got.OUT_Z.w.v;
    const okHash = e === hashChallenge(C, IDs[i], Y);
    const okVerify = okHash && modpow(G, z, P) === (C * modpow(Y, e, P)) % P;
    if (!okHash || !okVerify) {
      correct = false;
      if (reported++ < 6)
        pushErr(!okHash ? `Request #${i}: e ≠ H(C, ID). The hash saw the wrong C or ID.` : `Request #${i}: proof does not verify (G^z ≠ C·Y^e). z is wrong.`);
    }
    latency = Math.max(latency, Math.max(got.OUT_C.c, got.OUT_E.c, got.OUT_Z.c) - T(i));
    if (got.OUT_Z.w.tag < W && got.OUT_Z.w.form.size && !seenForms.has(got.OUT_Z.w.form)) {
      seenForms.add(got.OUT_Z.w.form);
      auditRows.push(got.OUT_Z.w.form);
    }
  }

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
  };
}

