"use client";

import { SPECS } from "@/lib/aegis/components";
import { T0, type EvalResult, type Issue as EvalIssue } from "@/lib/aegis/evaluate";
import { BANDS } from "@/lib/aegis/scoring";

export interface RunResult {
  source: "preview" | "server";
  res: EvalResult;
  points: number;
  at: number;
  /** The circuit was edited after this run. */
  stale?: boolean;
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
          <div className={`font-mono text-2xl font-bold ${cat === "FAIL" ? "text-danger" : cat === "B" ? "text-violet" : cat === "A_SECURE" ? "text-cyan" : "text-orange-300"}`}>
            {run.points.toFixed(2)}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-mute">{run.source === "server" ? "points" : "est. points"}</div>
        </div>
      </div>

      {run.stale && (
        <div className="rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-gold">
          You changed the circuit after this run. Run the preview again to update the results.
        </div>
      )}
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

      {r.errors.length > 0 && <Diagnosis issues={r.errors} requests={r.requests} onFocus={onFocus} />}
      {r.security.length > 0 && (
        <Section title="Security audit" tone="danger">
          {r.security.map((e, i) => (
            <IssueCard key={i} issue={e} badge={e.rule} requests={r.requests} onFocus={onFocus} />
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

function Diagnosis({ issues, requests, onFocus }: { issues: EvalIssue[]; requests: number; onFocus: (id: string) => void }) {
  const roots = issues.filter((e) => !e.followOn);
  const follow = issues.filter((e) => e.followOn);
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-danger">
        {roots.length === 1 ? "Root cause" : `Root causes (${roots.length})`}
      </div>
      <p className="text-[11px] leading-snug text-mute">
        Fix these first. Red badges on the canvas show when each input of request #0 arrived (cycles after its ID).
      </p>
      {roots.map((e, i) => (
        <IssueCard key={i} issue={e} requests={requests} onFocus={onFocus} />
      ))}
      {follow.length > 0 && (
        <details className="group rounded-lg border border-line bg-ink/40">
          <summary className="cursor-pointer list-none px-3 py-2 text-xs text-mute hover:text-text">
            <span className="mr-1 inline-block transition group-open:rotate-90">▸</span>
            {follow.length} follow-on problem{follow.length > 1 ? "s" : ""}: these usually disappear once the root cause is fixed
          </summary>
          <div className="space-y-1.5 px-2 pb-2">
            {follow.map((e, i) => (
              <IssueCard key={i} issue={e} requests={requests} onFocus={onFocus} muted />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function IssueCard({ issue, badge, requests, onFocus, muted }: { issue: EvalIssue; badge?: string; requests: number; onFocus: (id: string) => void; muted?: boolean }) {
  const name = issue.nodeType ? (SPECS[issue.nodeType].golden ? (issue.nodeType === "ID" ? "ID" : `Output ${SPECS[issue.nodeType].title}`) : SPECS[issue.nodeType].title) : null;
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs leading-snug ${muted ? "border-line bg-panel-2/40" : "border-danger/30 bg-danger/5"}`}>
      <div className="mb-1 flex items-center gap-1.5">
        {badge && <span className="rounded bg-danger/20 px-1 font-mono text-[10px] font-bold text-danger">{badge}</span>}
        {name && issue.nodeId && (
          <button onClick={() => onFocus(issue.nodeId!)} className="rounded border border-line-2 bg-ink px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text hover:border-cyan" title="Show on canvas">
            {name} ⌖
          </button>
        )}
        {issue.count != null && issue.count > 1 && (
          <span className="ml-auto font-mono text-[10px] text-mute">
            {issue.count >= requests ? "every request" : `${issue.count} / ${requests} requests`}
          </span>
        )}
      </div>
      <div className={muted ? "text-text/70" : "text-text/90"}>{issue.msg}</div>
      {issue.hint && (
        <div className={`mt-1.5 rounded-md px-2 py-1.5 ${muted ? "text-mute" : "bg-cyan/5 text-cyan/90"}`}>
          <span className="font-semibold">Fix: </span>
          {issue.hint}
        </div>
      )}
    </div>
  );
}
