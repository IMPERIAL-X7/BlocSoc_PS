import type { Edge, Node } from "@xyflow/react";
import { CompType, NodeConfig, Part, PortType, defaultConfig, inputsOf, outputsOf } from "@/lib/aegis/components";
import type { CircuitGraph, NodeTiming } from "@/lib/aegis/evaluate";

export interface CircuitData extends Record<string, unknown> {
  type: CompType;
  config: NodeConfig;
  error?: boolean;
  /** Timing of request #0 from the last run (shown as badges on the ports). */
  timing?: NodeTiming;
}
export type FlowNode = Node<CircuitData, "circuit">;

export const TYPE_COLOR: Record<PortType, string> = {
  scalar: "#22c55e",
  group: "#3b82f6",
  id: "#f5c542",
  any: "#94a3b8",
};

let counter = 0;
export function newId(type: CompType) {
  counter = (counter + 1) % 1e6;
  return `${type.toLowerCase()}_${Date.now().toString(36)}${counter.toString(36)}`;
}

export function makeNode(type: CompType, position: { x: number; y: number }, id = newId(type)): FlowNode {
  return { id, type: "circuit", position, data: { type, config: defaultConfig(type) } };
}

export function starterNodes(): FlowNode[] {
  return [
    makeNode("ID", { x: 0, y: 160 }, "ID"),
    makeNode("OUT_C", { x: 1100, y: 40 }, "OUT_C"),
    makeNode("OUT_E", { x: 1100, y: 160 }, "OUT_E"),
    makeNode("OUT_Z", { x: 1100, y: 280 }, "OUT_Z"),
  ];
}

export function toCircuit(nodes: FlowNode[], edges: Edge[]): CircuitGraph {
  return {
    nodes: nodes.map((n) => ({ id: n.id, type: n.data.type, config: n.data.config })),
    edges: edges.map((e) => ({
      source: e.source,
      sourceHandle: e.sourceHandle ?? "out",
      target: e.target,
      targetHandle: e.targetHandle ?? "",
    })),
  };
}

/** Static or traced type of an output handle ('any' ports are resolved by walking upstream). */
export function resolveOutType(nodes: Map<string, FlowNode>, edges: Edge[], nodeId: string, handle: string, depth = 0): PortType {
  const n = nodes.get(nodeId);
  if (!n || depth > 60) return "any";
  const port = outputsOf(n.data.type, n.data.config).find((p) => p.name === handle);
  if (!port) return "any";
  if (port.type !== "any") return port.type;
  for (const ip of inputsOf(n.data.type, n.data.config)) {
    const e = edges.find((x) => x.target === nodeId && x.targetHandle === ip.name);
    if (e) {
      const t = resolveOutType(nodes, edges, e.source, e.sourceHandle ?? "out", depth + 1);
      if (t !== "any") return t;
    }
  }
  return "any";
}

export interface Draft {
  nodes: FlowNode[];
  edges: Edge[];
  ii: number;
}

const KEY = (part: Part) => `aegis.draft.${part}.v1`;

export function loadDraft(part: Part): Draft | null {
  try {
    const raw = localStorage.getItem(KEY(part));
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!Array.isArray(d.nodes) || !Array.isArray(d.edges)) return null;
    d.nodes = d.nodes.map((n) => ({ ...n, selected: false, data: { type: n.data.type, config: n.data.config } }));
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(part: Part, d: Draft) {
  try {
    const nodes = d.nodes.map(({ id, type, position, data }) => ({ id, type, position, data: { type: data.type, config: data.config } }));
    const edges = d.edges.map(({ id, source, sourceHandle, target, targetHandle }) => ({ id, source, sourceHandle, target, targetHandle }));
    localStorage.setItem(KEY(part), JSON.stringify({ nodes, edges, ii: d.ii }));
  } catch {
    /* storage unavailable: drafts just won't persist */
  }
}
