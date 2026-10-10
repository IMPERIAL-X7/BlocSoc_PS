import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { getSession } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { evaluate, CircuitGraph } from "@/lib/aegis/evaluate";
import { points } from "@/lib/aegis/scoring";
import { computeJStar } from "@/lib/leaderboard";
import { DEADLINE, SERVER_REQUESTS, SUBMIT_COOLDOWN_SECONDS } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 400_000;

/** Keep only the fields the evaluator understands (plus layout positions for later viewing). */
function sanitize(raw: unknown): CircuitGraph & { nodes: { position?: unknown }[] } {
  const g = (raw ?? {}) as { nodes?: unknown[]; edges?: unknown[] };
  const nodes = (Array.isArray(g.nodes) ? g.nodes : []).map((n) => {
    const o = n as Record<string, unknown>;
    const c = (o.config ?? {}) as Record<string, unknown>;
    const config: Record<string, number> = {};
    for (const k of ["d", "k", "n", "phi", "strideN", "strideJ"]) if (typeof c[k] === "number") config[k] = c[k] as number;
    return { id: String(o.id), type: String(o.type), config, position: o.position } as never;
  });
  const edges = (Array.isArray(g.edges) ? g.edges : []).map((e) => {
    const o = e as Record<string, unknown>;
    return { source: String(o.source), sourceHandle: String(o.sourceHandle), target: String(o.target), targetHandle: String(o.targetHandle) };
  });
  return { nodes, edges };
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please log in to submit." }, { status: 401 });
  if (Date.now() > DEADLINE.getTime()) return NextResponse.json({ error: "Submissions are closed." }, { status: 403 });

  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Circuit is too large." }, { status: 413 });
  let body: { part?: string; ii?: number; graph?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Malformed request." }, { status: 400 });
  }
  const part = body.part === "B" ? "B" : body.part === "A" ? "A" : null;
  if (!part) return NextResponse.json({ error: "Choose Part A or Part B." }, { status: 400 });
  const ii = part === "A" ? 10 : Number(body.ii);

  const store = getStore();
  const last = await store.lastSubmissionAt(session.uid);
  if (last && Date.now() - last.getTime() < SUBMIT_COOLDOWN_SECONDS * 1000) {
    const wait = Math.ceil((SUBMIT_COOLDOWN_SECONDS * 1000 - (Date.now() - last.getTime())) / 1000);
    return NextResponse.json({ error: `Please wait ${wait}s before submitting again.` }, { status: 429 });
  }

  const graph = sanitize(body.graph);
  const result = evaluate(graph, { part, ii, requests: SERVER_REQUESTS });
  const graphHash = createHash("sha256").update(JSON.stringify(graph)).digest("hex");

  await store.insert({
    user_id: session.uid,
    user_name: session.name,
    user_email: session.email,
    part,
    ii,
    area: result.area,
    latency: result.latency,
    j: result.J,
    correct: result.correct,
    secure: result.secure,
    category: result.category,
    graph,
    graph_hash: graphHash,
    report: { errors: result.errors, security: result.security },
  });

  const jStar = computeJStar(await store.scored());
  const pts = result.category === "FAIL" || result.J == null ? 0 : points(result.category, result.J, jStar[result.category]);
  return NextResponse.json({ result, points: pts, jStar });
}
