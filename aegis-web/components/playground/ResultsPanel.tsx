"use client";

import { SPECS } from "@/lib/aegis/components";
import { T0, type EvalResult } from "@/lib/aegis/evaluate";
import { BANDS } from "@/lib/aegis/scoring";

export interface RunResult {
  source: "preview" | "server";
  res: EvalResult;
  points: number;
  at: number;
}

function Chip({ ok, label, na }: { ok: boolean; label: string; na?: boolean }) {
  const cls = na ? "border-line text-mute" : ok ? "border-ok/40 bg-ok/10 text-ok" : "border-danger/40 bg-danger/10 text-danger";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {na ? "–" : ok ? "✓" : "✕"} {label}
    </span>
  );
}

function fmtJ(j: number | null) {
  if (j == null) return "—";
  return j >= 1e5 ? j.toExponential(3) : Math.round(j).toLocaleString("en-IN");
}

export default function ResultsPanel({ run, onFocus }: { run: RunResult | null; onFocus: (nodeId: string) => void }) {
  if (!run) {
    return (
      <div className="p-4 text-sm text-mute">
        Press <span className="font-semibold text-text">Run preview</span> to simulate your circuit in the browser, or{" "}
        <span className="font-semibold text-text">Submit</span> for an official score.
      </div>
    );
  }
  const r = run.res;
  const cat = r.category;
  return (
    <div className="space-y-4 p-4 text-sm">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-display text-base font-bold">{run.source === "server" ? "Official result" : "Preview"}</div>
          <div className="text-[11px] text-mute">
            {run.source === "server" ? "Server · fresh hidden data" : "Browser · random data"} · {r.requests} requests · {new Date(run.at).toLocaleTimeString("en-IN")}
          </div>
        </div>
        <div className="text-right">
          <div className={`font-mono text-2xl font-bold ${cat === "FAIL" ? "text-danger" : cat === "B" ? "text-gold" : cat === "A_SECURE" ? "text-cyan" : "text-orange-300"}`}>
            {run.points.toFixed(2)}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-mute">{run.source === "server" ? "points" : "est. points"}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Chip ok={r.valid} label="Valid graph" />
        <Chip ok={r.correct} label="Correct" na={!r.valid} />
        <Chip ok={r.secure} label="Secure" na={!r.correct} />
      </div>
      <div className="rounded-lg border border-line bg-ink/50 px-3 py-2 text-xs">
        {cat === "FAIL" ? (
          <span className="text-danger">{r.part === "B" && r.correct ? "Part B requires a secure circuit, so this scores 0." : "Not scored: fix the errors below."}</span>
        ) : (
          <span>
            Category: <span className="font-semibold text-text">{BANDS[cat].label}</span> · band {BANDS[cat].lo}–{BANDS[cat].hi}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {[
          ["Area A", `${r.area.toLocaleString("en-IN")} G`],
          ["Latency Λ", r.latency == null ? "—" : `${r.latency} cyc`],
          ["II", `${r.ii} cyc`],
          [r.part === "A" ? "J = A·Λ" : "J = A^1.5·II·Λ", fmtJ(r.J)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-line bg-ink/60 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-mute">{k}</div>
            <div className="font-mono text-[15px] font-semibold">{v}</div>
          </div>
        ))}
      </div>

      {r.errors.length > 0 && (
        <Section title={`Errors (${r.errors.length}${r.errors.length >= 40 ? "+" : ""})`} tone="danger">
          {r.errors.map((e, i) => (
            <Issue key={i} text={e.msg} nodeId={e.nodeId} onFocus={onFocus} />
          ))}
        </Section>
      )}
      {r.security.length > 0 && (
        <Section title="Security audit" tone="danger">
          {r.security.map((e, i) => (
            <Issue key={i} badge={e.rule} text={e.msg} nodeId={e.nodeId} onFocus={onFocus} />
          ))}
        </Section>
      )}
      {r.correct && r.security.length === 0 && (
        <div className="rounded-lg border border-ok/30 bg-ok/5 px-3 py-2 text-xs text-ok">Audit passed: R0–R3 hold, so S cannot be derived from observable wires.</div>
      )}

      {r.schedule.length > 0 && (
        <Section title="Schedule of request #0 (cycles relative to T₀)">
          <table className="w-full font-mono text-[11px]">
            <thead>
              <tr className="text-left text-mute">
                <th className="py-1 font-normal">Component</th>
                <th className="py-1 text-right font-normal">start</th>
                <th className="py-1 text-right font-normal">output</th>
              </tr>
            </thead>
            <tbody>
              {r.schedule.map((s) => (
                <tr key={s.nodeId} className="cursor-pointer border-t border-line/60 hover:bg-panel-2" onClick={() => onFocus(s.nodeId)}>
                  <td className="py-1">
                    <span style={{ color: SPECS[s.type].color }}>■</span> {SPECS[s.type].golden ? `${SPECS[s.type].title}${s.type === "ID" ? "" : " out"}` : SPECS[s.type].title}
                  </td>
                  <td className="py-1 text-right">{s.start == null ? "—" : s.start - T0}</td>
                  <td className="py-1 text-right">{s.out == null ? "—" : s.out - T0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {r.costBreakdown.length > 0 && (
        <Section title="Area breakdown">
          {r.costBreakdown.map((c) => (
            <div key={c.type} className="flex justify-between py-0.5 font-mono text-xs">
              <span>
                <span style={{ color: SPECS[c.type].color }}>■</span> {SPECS[c.type].title} × {c.count}
              </span>
              <span>{c.area} G</span>
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, tone, children }: { title: string; tone?: "danger"; children: React.ReactNode }) {
  return (
    <div>
      <div className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wider ${tone === "danger" ? "text-danger" : "text-mute"}`}>{title}</div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function Issue({ text, nodeId, badge, onFocus }: { text: string; nodeId?: string; badge?: string; onFocus: (id: string) => void }) {
  return (
    <button
      onClick={() => nodeId && onFocus(nodeId)}
      className={`flex w-full gap-2 rounded-md border border-danger/20 bg-danger/5 px-2.5 py-1.5 text-left text-xs leading-snug ${nodeId ? "hover:border-danger/50" : "cursor-default"}`}
    >
      {badge && <span className="h-fit rounded bg-danger/20 px-1 font-mono text-[10px] font-bold text-danger">{badge}</span>}
      <span className="text-text/90">{text}</span>
    </button>
  );
}
