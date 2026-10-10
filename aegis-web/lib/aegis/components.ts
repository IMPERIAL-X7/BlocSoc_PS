/** Component catalog shared by the evaluator and the playground UI (spec §5). */

export type CompType =
  | "ID"
  | "OUT_C"
  | "OUT_E"
  | "OUT_Z"
  | "TRNG"
  | "VAULT"
  | "HASH"
  | "MOD_EXP"
  | "MOD_MUL"
  | "MOD_ADD"
  | "MOD_SUB"
  | "DELAY"
  | "MUX"
  | "DEMUX";

export type PortType = "scalar" | "group" | "id" | "any";
export type Part = "A" | "B";

export interface PortSpec {
  name: string;
  type: PortType;
}

export interface NodeConfig {
  d?: number; // DELAY length
  k?: number; // PIPE depth
  n?: number; // MUX / DEMUX ways
  phi?: number; // TRNG fire offset
  strideN?: number; // TRNG stride modulus
  strideJ?: number; // TRNG stride residue
}

export type Shape = "pill" | "hex" | "vault" | "box" | "circle" | "trap-in" | "trap-out" | "slim" | "gold";

export interface CompSpec {
  type: CompType;
  title: string;
  formula: string;
  lat: number; // base latency λ
  cost: number; // base area
  pipeable: boolean;
  partBOnly: boolean;
  golden: boolean;
  color: string;
  shape: Shape;
  description: string;
}

export const SPECS: Record<CompType, CompSpec> = {
  ID: {
    type: "ID", title: "ID", formula: "ID_i", lat: 0, cost: 0, pipeable: false, partBOnly: false, golden: true,
    color: "#f5c542", shape: "gold", description: "Request input. ID_i enters on cycle T_i = T_0 + i·II.",
  },
  OUT_C: {
    type: "OUT_C", title: "C", formula: "output", lat: 0, cost: 0, pipeable: false, partBOnly: false, golden: true,
    color: "#f5c542", shape: "gold", description: "Commitment output (group element).",
  },
  OUT_E: {
    type: "OUT_E", title: "e", formula: "output", lat: 0, cost: 0, pipeable: false, partBOnly: false, golden: true,
    color: "#f5c542", shape: "gold", description: "Challenge output (scalar).",
  },
  OUT_Z: {
    type: "OUT_Z", title: "z", formula: "output", lat: 0, cost: 0, pipeable: false, partBOnly: false, golden: true,
    color: "#f5c542", shape: "gold", description: "Response output (scalar).",
  },
  TRNG: {
    type: "TRNG", title: "TRNG", formula: "ρ ← U(ℤq)", lat: 5, cost: 250, pipeable: false, partBOnly: false, golden: false,
    color: "#a855f7", shape: "hex", description: "Fresh uniform sample. Fires at T_i + φ for every request i with i mod n = j.",
  },
  VAULT: {
    type: "VAULT", title: "VAULT", formula: "S + m", lat: 1, cost: 100, pipeable: false, partBOnly: false, golden: false,
    color: "#ef4444", shape: "vault", description: "Holds the master secret S. Outputs V = S + m mod q.",
  },
  HASH: {
    type: "HASH", title: "HASH_256", formula: "H(C, ID)", lat: 3, cost: 150, pipeable: true, partBOnly: false, golden: false,
    color: "#f59e0b", shape: "box", description: "Challenge hash, reduced mod q. Label, G and Y are built in.",
  },
  MOD_EXP: {
    type: "MOD_EXP", title: "MOD_EXP", formula: "G^x", lat: 10, cost: 400, pipeable: true, partBOnly: false, golden: false,
    color: "#3b82f6", shape: "box", description: "Fixed-base exponentiation G^x mod p. Output is a group element.",
  },
  MOD_MUL: {
    type: "MOD_MUL", title: "MUL", formula: "a · b", lat: 2, cost: 100, pipeable: true, partBOnly: false, golden: false,
    color: "#22c55e", shape: "circle", description: "a · b mod q.",
  },
  MOD_ADD: {
    type: "MOD_ADD", title: "ADD", formula: "a + b", lat: 1, cost: 20, pipeable: false, partBOnly: false, golden: false,
    color: "#14b8a6", shape: "pill", description: "a + b mod q.",
  },
  MOD_SUB: {
    type: "MOD_SUB", title: "SUB", formula: "a − b", lat: 1, cost: 20, pipeable: false, partBOnly: false, golden: false,
    color: "#06b6d4", shape: "pill", description: "a − b mod q.",
  },
  DELAY: {
    type: "DELAY", title: "DELAY", formula: "x → x", lat: 1, cost: 5, pipeable: false, partBOnly: false, golden: false,
    color: "#94a3b8", shape: "slim", description: "Outputs its input exactly d cycles later. Costs 5·d G. The only storage element.",
  },
  MUX: {
    type: "MUX", title: "MUX", formula: "n → 1", lat: 1, cost: 10, pipeable: false, partBOnly: true, golden: false,
    color: "#fb923c", shape: "trap-in", description: "Passes whichever input is valid this cycle. Two valid inputs at once is an error. 10·n G.",
  },
  DEMUX: {
    type: "DEMUX", title: "DEMUX", formula: "1 → n", lat: 1, cost: 10, pipeable: false, partBOnly: true, golden: false,
    color: "#f97316", shape: "trap-out", description: "Routes request i to output port i mod n. 10·n G.",
  },
};

/** Extra area per additional pipeline stage: round(0.15·c), fixed per spec §5.2. */
export const STAGE_COST: Partial<Record<CompType, number>> = { MOD_EXP: 60, HASH: 22, MOD_MUL: 15 };

export const LIMITS = {
  maxNodes: 300,
  maxDelay: 200,
  maxWays: 16,
  phiMin: -150,
  phiMax: 300,
};

export const PALETTE_ORDER: CompType[] = [
  "TRNG", "VAULT", "MOD_EXP", "HASH", "MOD_MUL", "MOD_ADD", "MOD_SUB", "DELAY", "MUX", "DEMUX",
];
export const GOLDEN: CompType[] = ["ID", "OUT_C", "OUT_E", "OUT_Z"];

export function inputsOf(type: CompType, cfg: NodeConfig = {}): PortSpec[] {
  switch (type) {
    case "ID":
    case "TRNG":
      return [];
    case "OUT_C":
      return [{ name: "C", type: "group" }];
    case "OUT_E":
      return [{ name: "e", type: "scalar" }];
    case "OUT_Z":
      return [{ name: "z", type: "scalar" }];
    case "VAULT":
      return [{ name: "m", type: "scalar" }];
    case "HASH":
      return [{ name: "C", type: "group" }, { name: "ID", type: "id" }];
    case "MOD_EXP":
      return [{ name: "x", type: "scalar" }];
    case "MOD_MUL":
    case "MOD_ADD":
    case "MOD_SUB":
      return [{ name: "a", type: "scalar" }, { name: "b", type: "scalar" }];
    case "DELAY":
    case "DEMUX":
      return [{ name: "in", type: "any" }];
    case "MUX":
      return Array.from({ length: ways(cfg) }, (_, i) => ({ name: `in${i}`, type: "any" as PortType }));
  }
}

export function outputsOf(type: CompType, cfg: NodeConfig = {}): PortSpec[] {
  switch (type) {
    case "OUT_C":
    case "OUT_E":
    case "OUT_Z":
      return [];
    case "ID":
      return [{ name: "out", type: "id" }];
    case "MOD_EXP":
      return [{ name: "out", type: "group" }];
    case "DELAY":
    case "MUX":
      return [{ name: "out", type: "any" }];
    case "DEMUX":
      return Array.from({ length: ways(cfg) }, (_, i) => ({ name: `out${i}`, type: "any" as PortType }));
    default:
      return [{ name: "out", type: "scalar" }];
  }
}

export function ways(cfg: NodeConfig): number {
  return Math.max(2, Math.min(LIMITS.maxWays, Math.floor(cfg.n ?? 2)));
}

export function depth(type: CompType, cfg: NodeConfig): number {
  const s = SPECS[type];
  if (!s.pipeable) return 1;
  return Math.max(1, Math.min(s.lat, Math.floor(cfg.k ?? 1)));
}

/** Latency λ including PIPE overhead. */
export function latencyOf(type: CompType, cfg: NodeConfig = {}): number {
  if (type === "DELAY") return Math.floor(cfg.d ?? 1);
  const s = SPECS[type];
  const k = depth(type, cfg);
  return s.lat + Math.floor((k - 1) / 3);
}

/** Busy period β (cycles before the unit can start again). */
export function busyOf(type: CompType, cfg: NodeConfig = {}): number {
  if (type === "DELAY" || type === "MUX" || type === "DEMUX" || SPECS[type].golden) return 0;
  return Math.ceil(SPECS[type].lat / depth(type, cfg));
}

export function costOf(type: CompType, cfg: NodeConfig = {}): number {
  switch (type) {
    case "DELAY":
      return 5 * Math.floor(cfg.d ?? 1);
    case "MUX":
    case "DEMUX":
      return 10 * ways(cfg);
    default: {
      const s = SPECS[type];
      return s.cost + (STAGE_COST[type] ?? 0) * (depth(type, cfg) - 1);
    }
  }
}

export function defaultConfig(type: CompType): NodeConfig {
  switch (type) {
    case "DELAY":
      return { d: 1 };
    case "TRNG":
      return { phi: 0, strideN: 1, strideJ: 0 };
    case "MUX":
    case "DEMUX":
      return { n: 2 };
    case "HASH":
    case "MOD_EXP":
    case "MOD_MUL":
      return { k: 1 };
    default:
      return {};
  }
}
