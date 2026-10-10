/**
 * Organizer-only reference circuits (reference_solutions.md). Never import this from app code.
 */
import type { CircuitGraph, GraphNode, GraphEdge } from "../lib/aegis/evaluate";
import type { CompType, NodeConfig } from "../lib/aegis/components";

class B {
  nodes: GraphNode[] = [];
  edges: GraphEdge[] = [];
  n(id: string, type: CompType, config: NodeConfig = {}) {
    this.nodes.push({ id, type, config });
    return id;
  }
  w(src: string, dst: string, dstPort: string, srcPort = "out") {
    this.edges.push({ source: src, sourceHandle: srcPort, target: dst, targetHandle: dstPort });
  }
  g(): CircuitGraph {
    return { nodes: this.nodes, edges: this.edges };
  }
  /** n TRNG copies (stride n) merged by a MUX, output ready at cycle `at`. */
  trngBank(prefix: string, n: number, at: number) {
    if (n === 1) return this.n(prefix, "TRNG", { phi: at, strideN: 1, strideJ: 0 });
    const mux = this.n(`${prefix}_mux`, "MUX", { n });
    for (let j = 0; j < n; j++) {
      const t = this.n(`${prefix}${j}`, "TRNG", { phi: at - 1, strideN: n, strideJ: j });
      this.w(t, mux, `in${j}`);
    }
    return mux;
  }
  /** n copies of a unit behind DEMUX/MUX for every input port. Returns [inputs per port, output id]. */
  bank(prefix: string, type: CompType, n: number, ports: string[], cfg: NodeConfig = {}) {
    if (n === 1) {
      const u = this.n(prefix, type, cfg);
      return { inputs: ports.map((p) => ({ id: u, port: p })), out: u };
    }
    const mux = this.n(`${prefix}_mux`, "MUX", { n });
    const demux = ports.map((p) => this.n(`${prefix}_dmx_${p}`, "DEMUX", { n }));
    for (let j = 0; j < n; j++) {
      const u = this.n(`${prefix}${j}`, type, cfg);
      ports.forEach((p, pi) => this.w(demux[pi], u, p, `out${j}`));
      this.w(u, mux, `in${j}`);
    }
    return { inputs: demux.map((d) => ({ id: d, port: "in" })), out: mux };
  }
}

interface Std {
  trng?: number;
  exp?: { n?: number; k?: number };
  hash?: { n?: number; k?: number };
  mul?: { n?: number; k?: number };
  Lexp: number;
  Lh: number;
  Lm: number;
}

/** Canonical secure datapath z = (r + eV) − em, timed from the given unit latencies. */
export function canonical(o: Std): CircuitGraph {
  const b = new B();
  const eAt = o.Lexp + o.Lh;
  b.n("ID", "ID");
  for (const t of ["OUT_C", "OUT_E", "OUT_Z"] as CompType[]) b.n(t, t);
  const r = b.trngBank("trng_r", o.trng ?? 1, 0);
  const m = b.trngBank("trng_m", o.trng ?? 1, eAt - 1);
  const exp = b.bank("exp", "MOD_EXP", o.exp?.n ?? 1, ["x"], { k: o.exp?.k ?? 1 });
  b.w(r, exp.inputs[0].id, exp.inputs[0].port);
  b.n("d_id", "DELAY", { d: o.Lexp });
  b.w("ID", "d_id", "in");
  const hash = b.bank("hash", "HASH", o.hash?.n ?? 1, ["C", "ID"], { k: o.hash?.k ?? 1 });
  b.w(exp.out, hash.inputs[0].id, hash.inputs[0].port);
  b.w("d_id", hash.inputs[1].id, hash.inputs[1].port);
  b.n("vault", "VAULT");
  b.w(m, "vault", "m");
  b.n("d_m", "DELAY", { d: 1 });
  b.w(m, "d_m", "in");
  const mev = b.bank("mul_ev", "MOD_MUL", o.mul?.n ?? 1, ["a", "b"], { k: o.mul?.k ?? 1 });
  const mem = b.bank("mul_em", "MOD_MUL", o.mul?.n ?? 1, ["a", "b"], { k: o.mul?.k ?? 1 });
  b.w(hash.out, mev.inputs[0].id, mev.inputs[0].port);
  b.w("vault", mev.inputs[1].id, mev.inputs[1].port);
  b.w(hash.out, mem.inputs[0].id, mem.inputs[0].port);
  b.w("d_m", mem.inputs[1].id, mem.inputs[1].port);
  b.n("d_r", "DELAY", { d: eAt + o.Lm });
  b.w(r, "d_r", "in");
  b.n("add", "MOD_ADD");
  b.w("d_r", "add", "a");
  b.w(mev.out, "add", "b");
  b.n("d_em", "DELAY", { d: 1 });
  b.w(mem.out, "d_em", "in");
  b.n("sub", "MOD_SUB");
  b.w("add", "sub", "a");
  b.w("d_em", "sub", "b");
  b.w(exp.out, "OUT_C", "C");
  b.w(hash.out, "OUT_E", "e");
  b.w("sub", "OUT_Z", "z");
  return b.g();
}

export const A1 = canonical({ Lexp: 10, Lh: 3, Lm: 2 });
export const B1 = canonical({ exp: { k: 2 }, Lexp: 10, Lh: 3, Lm: 2 });
export const B2 = canonical({ trng: 3, exp: { k: 5 }, hash: { k: 2 }, Lexp: 11, Lh: 3, Lm: 2 });
export const B3 = canonical({ trng: 5, exp: { n: 10 }, hash: { n: 3 }, mul: { n: 2 }, Lexp: 12, Lh: 5, Lm: 4 });
export const B4 = canonical({ trng: 5, exp: { k: 10 }, hash: { k: 3 }, mul: { k: 2 }, Lexp: 13, Lh: 3, Lm: 2 });

/** A3: nonce reused as the vault mask (insecure). */
export const A3 = (() => {
  const b = new B();
  b.n("ID", "ID");
  for (const t of ["OUT_C", "OUT_E", "OUT_Z"] as CompType[]) b.n(t, t);
  b.n("trng_r", "TRNG", { phi: 0 });
  b.n("exp", "MOD_EXP");
  b.w("trng_r", "exp", "x");
  b.n("d_id", "DELAY", { d: 10 });
  b.w("ID", "d_id", "in");
  b.n("hash", "HASH");
  b.w("exp", "hash", "C");
  b.w("d_id", "hash", "ID");
  b.n("d_r1", "DELAY", { d: 11 });
  b.w("trng_r", "d_r1", "in");
  b.n("vault", "VAULT");
  b.w("d_r1", "vault", "m");
  b.n("d_r2", "DELAY", { d: 1 });
  b.w("d_r1", "d_r2", "in");
  b.n("sub", "MOD_SUB");
  b.w("vault", "sub", "a");
  b.w("d_r2", "sub", "b");
  b.n("mul", "MOD_MUL");
  b.w("hash", "mul", "a");
  b.w("sub", "mul", "b");
  b.n("d_r3", "DELAY", { d: 3 });
  b.w("d_r2", "d_r3", "in");
  b.n("add", "MOD_ADD");
  b.w("d_r3", "add", "a");
  b.w("mul", "add", "b");
  b.w("exp", "OUT_C", "C");
  b.w("hash", "OUT_E", "e");
  b.w("add", "OUT_Z", "z");
  return b.g();
})();

/** Desync: ID wired straight into the hash (Trap 1). */
export const DESYNC: CircuitGraph = {
  nodes: A1.nodes.filter((n) => n.id !== "d_id"),
  edges: A1.edges.filter((e) => e.source !== "d_id" && e.target !== "d_id").concat([
    { source: "ID", sourceHandle: "out", target: "hash", targetHandle: "ID" },
  ]),
};
