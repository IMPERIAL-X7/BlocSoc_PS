"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type EdgeChange,
  type IsValidConnection,
  type NodeChange,
} from "@xyflow/react";
import { CompType, NodeConfig, Part, SPECS, costOf, inputsOf, outputsOf } from "@/lib/aegis/components";
import { evaluate, type NodeTiming } from "@/lib/aegis/evaluate";
import { REFERENCE_J, points, type Category } from "@/lib/aegis/scoring";
import CircuitNode from "./CircuitNode";
import Palette from "./Palette";
import Inspector from "./Inspector";
import ResultsPanel, { type RunResult } from "./ResultsPanel";
import { TYPE_COLOR, loadDraft, makeNode, resolveOutType, saveDraft, starterNodes, toCircuit, type FlowNode } from "./graph";

const nodeTypes = { circuit: CircuitNode };
const PREVIEW_REQUESTS = 40;

export default function Playground({ loggedIn }: { loggedIn: boolean }) {
  return (
    <ReactFlowProvider>
      <Editor loggedIn={loggedIn} />
    </ReactFlowProvider>
  );
}

function Editor({ loggedIn }: { loggedIn: boolean }) {
  const [part, setPart] = useState<Part>("A");
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(starterNodes());
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [iiB, setIiB] = useState(5);
  const [drawer, setDrawer] = useState(true);
  const [tab, setTab] = useState<"inspect" | "results">("inspect");
  const [run, setRun] = useState<RunResult | null>(null);
  const [timing, setTiming] = useState<Record<string, NodeTiming> | null>(null);
  const [showTiming, setShowTiming] = useState(true);
  const [busy, setBusy] = useState<null | "preview" | "submit">(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [jStar, setJStar] = useState<Record<Exclude<Category, "FAIL">, number>>(REFERENCE_J);
  const [loaded, setLoaded] = useState(false);
  const { screenToFlowPosition, fitView, getViewport } = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();
  const fileRef = useRef<HTMLInputElement>(null);
  const ii = part === "A" ? 10 : iiB;

  // ---- drafts (one canvas per part, kept in localStorage) ----
  const loadPart = useCallback(
    (p: Part) => {
      const d = loadDraft(p);
      setNodes(d?.nodes ?? starterNodes());
      setEdges(d?.edges ?? []);
      if (p === "B" && d?.ii) setIiB(d.ii);
      setRun(null);
      setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
    },
    [setNodes, setEdges, fitView],
  );

  useEffect(() => {
    const p = (localStorage.getItem("aegis.part") as Part) || "A";
    setPart(p);
    loadPart(p);
    setLoaded(true);
    fetch("/api/leaderboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.jStar && setJStar(d.jStar))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => saveDraft(part, { nodes, edges, ii: iiB }), 300);
    return () => clearTimeout(t);
  }, [nodes, edges, iiB, part, loaded]);

  function switchPart(p: Part) {
    if (p === part) return;
    saveDraft(part, { nodes, edges, ii: iiB });
    localStorage.setItem("aegis.part", p);
    setPart(p);
    loadPart(p);
  }

  function flash(text: string, tone: "ok" | "err" = "ok") {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 3500);
  }

  // ---- derived ----
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const present = useMemo(() => new Set(nodes.map((n) => n.data.type)), [nodes]);
  const area = useMemo(() => nodes.reduce((s, n) => s + (SPECS[n.data.type].golden ? 0 : costOf(n.data.type, n.data.config)), 0), [nodes]);
  const selected = nodes.find((n) => n.selected) ?? null;

  const styledEdges = useMemo(
    () =>
      edges.map((e) => {
        const color = TYPE_COLOR[resolveOutType(nodeMap, edges, e.source, e.sourceHandle ?? "out")];
        return { ...e, type: "smoothstep", style: { stroke: color, strokeWidth: 2 }, pathOptions: { borderRadius: 10 } } as Edge;
      }),
    [edges, nodeMap],
  );

  // ---- editing ----
  /** The circuit changed: last run's badges/highlights no longer describe it. */
  const invalidate = useCallback(() => {
    setTiming(null);
    setRun((r) => (r && !r.stale ? { ...r, stale: true } : r));
    setNodes((ns) => (ns.some((n) => n.data.error || n.data.timing) ? ns.map((n) => ({ ...n, data: { type: n.data.type, config: n.data.config } })) : ns));
  }, [setNodes]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowNode>[]) => {
      onNodesChange(changes);
      if (changes.some((c) => c.type === "remove" || c.type === "add")) invalidate();
    },
    [onNodesChange, invalidate],
  );
  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      onEdgesChange(changes);
      if (changes.some((c) => c.type === "remove" || c.type === "add")) invalidate();
    },
    [onEdgesChange, invalidate],
  );

  useEffect(() => {
    setNodes((ns) =>
      ns.map((n) => {
        const t = showTiming && timing ? timing[n.id] : undefined;
        return n.data.timing === t ? n : { ...n, data: { ...n.data, timing: t } };
      }),
    );
  }, [timing, showTiming, setNodes]);
  const addNode = useCallback(
    (type: CompType, pos?: { x: number; y: number }) => {
      if (SPECS[type].golden && nodes.some((n) => n.data.type === type)) return flash(`Only one ${SPECS[type].title} is allowed.`, "err");
      if (SPECS[type].partBOnly && part === "A") return flash("That component is Part B only.", "err");
      let position = pos;
      if (!position) {
        const vp = getViewport();
        position = { x: (-vp.x + 420) / vp.zoom + Math.random() * 40, y: (-vp.y + 220) / vp.zoom + Math.random() * 40 };
      }
      setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...makeNode(type, position!), selected: true }]);
      setTab("inspect");
    },
    [nodes, part, setNodes, getViewport],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const type = e.dataTransfer.getData("application/aegis") as CompType;
      if (!type || !(type in SPECS)) return;
      addNode(type, screenToFlowPosition({ x: e.clientX - 50, y: e.clientY - 25 }));
    },
    [addNode, screenToFlowPosition],
  );

  const isValidConnection: IsValidConnection = useCallback(
    (c) => {
      if (!c.source || !c.target || c.source === c.target) return false;
      if (edges.some((e) => e.target === c.target && e.targetHandle === c.targetHandle)) return false;
      const s = nodeMap.get(c.source), t = nodeMap.get(c.target);
      if (!s || !t) return false;
      const st = resolveOutType(nodeMap, edges, c.source, c.sourceHandle ?? "out");
      const tp = inputsOf(t.data.type, t.data.config).find((p) => p.name === c.targetHandle);
      if (!tp) return false;
      return st === "any" || tp.type === "any" || st === tp.type;
    },
    [edges, nodeMap],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      setEdges((es) => addEdge({ ...c, id: `e_${c.source}_${c.sourceHandle}_${c.target}_${c.targetHandle}` }, es));
      invalidate();
    },
    [setEdges, invalidate],
  );

  const updateConfig = useCallback(
    (id: string, cfg: NodeConfig) => {
      invalidate();
      setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, config: cfg, error: false } } : n)));
      const n = nodeMap.get(id);
      if (n && (n.data.type === "MUX" || n.data.type === "DEMUX")) {
        const ins = new Set(inputsOf(n.data.type, cfg).map((p) => p.name));
        const outs = new Set(outputsOf(n.data.type, cfg).map((p) => p.name));
        setEdges((es) => es.filter((e) => (e.target !== id || ins.has(e.targetHandle ?? "")) && (e.source !== id || outs.has(e.sourceHandle ?? ""))));
        setTimeout(() => updateNodeInternals(id), 0);
      }
    },
    [setNodes, setEdges, nodeMap, updateNodeInternals, invalidate],
  );

  const deleteNode = useCallback(
    (id: string) => {
      setNodes((ns) => ns.filter((n) => n.id !== id));
      setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
      invalidate();
    },
    [setNodes, setEdges, invalidate],
  );

  const focusNode = useCallback(
    (id: string) => {
      setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
      fitView({ nodes: [{ id }], duration: 400, maxZoom: 1.3, padding: 0.6 });
    },
    [setNodes, fitView],
  );

  function markErrors(res: RunResult["res"]) {
    setTiming(res.timing ?? null);
    const bad = new Set([...res.errors, ...res.security].map((e) => e.nodeId).filter(Boolean) as string[]);
    setNodes((ns) => ns.map((n) => (n.data.error === bad.has(n.id) ? n : { ...n, data: { ...n.data, error: bad.has(n.id) } })));
  }

  // ---- run ----
  function preview() {
    setBusy("preview");
    setTimeout(() => {
      const res = evaluate(toCircuit(nodes, edges), { part, ii, requests: PREVIEW_REQUESTS });
      const pts = res.category === "FAIL" || res.J == null ? 0 : points(res.category, res.J, Math.min(jStar[res.category], res.J));
      setRun({ source: "preview", res, points: pts, at: Date.now() });
      markErrors(res);
      setTab("results");
      setBusy(null);
    }, 20);
  }

  async function submit() {
    if (!loggedIn) return flash("Log in to submit.", "err");
    setBusy("submit");
    try {
      const r = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ part, ii, graph: { ...toCircuit(nodes, edges), nodes: nodes.map((n) => ({ id: n.id, type: n.data.type, config: n.data.config, position: n.position })) } }),
      });
      const body = await r.json();
      if (!r.ok) {
        flash(body.error ?? "Submission failed.", "err");
        return;
      }
      setRun({ source: "server", res: body.result, points: body.points, at: Date.now() });
      if (body.jStar) setJStar(body.jStar);
      markErrors(body.result);
      setTab("results");
      flash(body.result.category === "FAIL" ? "Submitted: not scored, see the report." : `Submitted: ${body.points.toFixed(2)} points.`, body.result.category === "FAIL" ? "err" : "ok");
    } catch {
      flash("Network error.", "err");
    } finally {
      setBusy(null);
    }
  }

  // ---- import / export ----
  function exportJson() {
    const blob = new Blob([JSON.stringify({ format: "aegis-circuit", version: 1, part, ii, nodes: nodes.map(({ id, position, data }) => ({ id, position, type: data.type, config: data.config })), edges: edges.map(({ source, sourceHandle, target, targetHandle }) => ({ source, sourceHandle, target, targetHandle })) }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aegis-part${part}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(file: File) {
    try {
      const d = JSON.parse(await file.text());
      if (d.format !== "aegis-circuit" || !Array.isArray(d.nodes)) throw new Error();
      const ns: FlowNode[] = d.nodes
        .filter((n: { type: string }) => n.type in SPECS)
        .map((n: { id: string; type: CompType; position: { x: number; y: number }; config: NodeConfig }) => ({ ...makeNode(n.type, n.position ?? { x: 0, y: 0 }, n.id), data: { type: n.type, config: n.config ?? {} } }));
      const es: Edge[] = (d.edges ?? []).map((e: Edge) => ({ ...e, id: `e_${e.source}_${e.sourceHandle}_${e.target}_${e.targetHandle}` }));
      setNodes(ns);
      setEdges(es);
      if (part === "B" && Number.isInteger(d.ii)) setIiB(Math.min(9, Math.max(1, d.ii)));
      setRun(null);
      setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
      flash("Circuit imported.");
    } catch {
      flash("Not a valid Aegis circuit file.", "err");
    }
  }

  function reset() {
    if (!confirm(`Clear the Part ${part} canvas? This cannot be undone.`)) return;
    setNodes(starterNodes());
    setEdges([]);
    setRun(null);
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <div className="flex rounded-full border border-line-2 p-0.5">
          {(["A", "B"] as Part[]).map((p) => (
            <button
              key={p}
              onClick={() => switchPart(p)}
              className={`rounded-full px-3.5 py-1 text-sm font-semibold transition ${part === p ? (p === "A" ? "bg-cyan/15 text-cyan" : "bg-violet/15 text-violet") : "text-mute hover:text-text"}`}
            >
              Part {p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-sm">
          <span className="text-mute">II</span>
          {part === "A" ? (
            <span className="font-mono">10</span>
          ) : (
            <input type="number" min={1} max={9} value={iiB} onChange={(e) => setIiB(Math.min(9, Math.max(1, Math.round(Number(e.target.value)) || 1)))} className="w-10 bg-transparent font-mono outline-none" />
          )}
          <span className="text-xs text-mute">cycles</span>
        </div>
        <div className="rounded-lg border border-line px-2.5 py-1 font-mono text-sm">
          <span className="text-mute">A =</span> {area.toLocaleString("en-IN")} G
        </div>
        <div className="hidden text-xs text-mute md:block">{part === "A" ? "Base primitives · II fixed at 10" : "MUX / DEMUX / PIPE unlocked · must be secure"}</div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            className={`btn ${showTiming ? "border-cyan/60 text-cyan" : ""}`}
            onClick={() => setShowTiming((v) => !v)}
            title="Show when each input of request #0 arrives (after a run)"
          >
            ⏱ Timing {showTiming ? "on" : "off"}
          </button>
          <button className="btn" onClick={exportJson} title="Download circuit as JSON">Export</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
          <button className="btn" onClick={reset}>Clear</button>
          <button className="btn" onClick={preview} disabled={!!busy}>{busy === "preview" ? "Running…" : "▶ Run preview"}</button>
          {loggedIn ? (
            <button className="btn btn-primary" onClick={submit} disabled={!!busy}>{busy === "submit" ? "Evaluating…" : `Submit Part ${part}`}</button>
          ) : (
            <Link href="/login?next=/playground" className="btn btn-primary">Log in to submit</Link>
          )}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {drawer && <Palette open onToggle={() => setDrawer(false)} part={part} present={present} onAdd={(t) => addNode(t)} />}
        {/* canvas */}
        <div className="relative min-w-0 flex-1" onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }} onDrop={onDrop}>
          <ReactFlow
            nodes={nodes}
            edges={styledEdges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onNodeClick={() => setTab("inspect")}
            deleteKeyCode={["Backspace", "Delete"]}
            colorMode="dark"
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.2}
            maxZoom={2.5}
            snapToGrid
            snapGrid={[10, 10]}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#1f2a40" />
            <Controls position="bottom-left" />
            <MiniMap pannable zoomable position="bottom-right" nodeColor={(n) => SPECS[(n as FlowNode).data.type].color} maskColor="rgba(0,0,0,0.7)" />
          </ReactFlow>
          {!drawer && <Palette open={false} onToggle={() => setDrawer(true)} part={part} present={present} onAdd={(t) => addNode(t)} />}
          {toast && (
            <div className={`absolute top-4 left-1/2 z-30 -translate-x-1/2 rounded-lg border px-4 py-2 text-sm shadow-xl ${toast.tone === "ok" ? "border-ok/40 bg-ok/10 text-ok" : "border-danger/40 bg-danger/10 text-danger"} backdrop-blur`}>
              {toast.text}
            </div>
          )}
        </div>

        {/* side panel */}
        <aside className="flex w-[340px] shrink-0 flex-col border-l border-line bg-panel">
          <div className="flex border-b border-line text-sm">
            {(["inspect", "results"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2.5 font-semibold transition ${tab === t ? "text-text shadow-[inset_0_-2px_0_var(--color-cyan)]" : "text-mute hover:text-text"}`}>
                {t === "inspect" ? "Inspector" : `Results${run ? (run.res.category === "FAIL" ? " ✕" : " ✓") : ""}`}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "inspect" ? <Inspector node={selected} part={part} onChange={updateConfig} onDelete={deleteNode} /> : <ResultsPanel run={run} onFocus={focusNode} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
