"use client";

import { useEffect, useState } from "react";
import type { LeaderboardData, LeaderboardRow, PartEntry } from "@/lib/leaderboard";

const CAT_LABEL: Record<PartEntry["category"], string> = {
  A_INSECURE: "Correct · insecure",
  A_SECURE: "Correct · secure",
  B: "Correct · secure",
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtJ(j: number) {
  return j >= 1e5 ? j.toExponential(3) : Math.round(j).toLocaleString("en-IN");
}

function ScoreCell({ entry, part }: { entry: PartEntry | null; part: "A" | "B" }) {
  if (!entry) return <span className="text-mute/50">—</span>;
  const tone = entry.category === "A_INSECURE" ? "text-danger" : part === "B" ? "text-violet" : "text-cyan";
  return (
    <span tabIndex={0} className="group relative inline-flex cursor-help items-center gap-1.5 outline-none">
      <span className={`font-mono text-[15px] font-semibold tabular-nums ${tone}`}>{entry.points.toFixed(2)}</span>
      {entry.category === "A_INSECURE" && <span className="rounded bg-danger/15 px-1 text-[10px] text-danger">insecure</span>}
      <span className="pointer-events-none absolute top-full right-0 z-30 mt-2 w-60 translate-y-1 rounded-xl border border-line-2 bg-panel p-3 text-left text-xs opacity-0 shadow-2xl shadow-black/60 transition group-hover:translate-y-0 group-hover:opacity-100 group-focus:translate-y-0 group-focus:opacity-100">
        <span className="mb-2 block font-semibold text-text">
          Part {part} · {CAT_LABEL[entry.category]}
        </span>
        <Row k="Area A" v={`${entry.area.toLocaleString("en-IN")} G`} />
        <Row k="Latency Λ" v={`${entry.latency} cycles`} />
        <Row k="Initiation interval II" v={`${entry.ii} cycles`} />
        <Row k={part === "A" ? "Cost J = A·Λ" : "Cost J = A^1.5·II·Λ"} v={fmtJ(entry.J)} />
        <Row k="Throughput" v={`1 proof / ${entry.ii} cycles`} />
        <Row k="Submitted" v={fmtTime(entry.at)} />
      </span>
    </span>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <span className="flex justify-between gap-3 py-0.5">
      <span className="text-mute">{k}</span>
      <span className="font-mono text-text">{v}</span>
    </span>
  );
}

export default function Leaderboard({ initial, me }: { initial: LeaderboardData; me: string | null }) {
  const [data, setData] = useState(initial);

  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch("/api/leaderboard", { cache: "no-store" }).catch(() => null);
      if (r?.ok) setData(await r.json());
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <section id="leaderboard" className="relative mx-auto max-w-6xl px-4 pb-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Leader<span className="text-blue-400">board.</span></h2>
          <p className="mt-1 text-sm text-mute">
            Best submission per participant in each part. Total = the better of the two. Equal totals are ranked by who submitted first. Hover a score for its area, latency and II.
          </p>
        </div>
        <div className="text-xs text-mute">Updated {new Date(data.updatedAt).toLocaleTimeString("en-IN")} · refreshes every 30 s</div>
      </div>
      {data.storage === "memory" && (
        <div className="mb-4 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-gold">
          Dev mode: Supabase is not configured, so submissions are kept in memory and reset on restart.
        </div>
      )}
      <div className="glass overflow-x-auto rounded-2xl">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-mute">
              <th className="px-4 py-3 w-14">#</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Submission time</th>
              <th className="px-4 py-3 text-right">P1 · Part A</th>
              <th className="px-4 py-3 text-right">P2 · Part B</th>
              <th className="px-4 py-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-14 text-center text-mute">
                  No scored submissions yet. Be the first on the board.
                </td>
              </tr>
            )}
            {data.rows.map((r: LeaderboardRow) => (
              <tr
                key={r.userId}
                className={`border-b border-line/70 transition hover:bg-panel-2/60 ${r.userId === me ? "bg-cyan/5" : ""}`}
              >
                <td className="px-4 py-3">
                  <RankBadge rank={r.rank} />
                </td>
                <td className="px-4 py-3">
                  <span className="font-semibold">{r.name}</span>
                  {r.userId === me && <span className="ml-2 rounded bg-cyan/15 px-1.5 py-0.5 text-[10px] text-cyan">you</span>}
                  <div className="text-[11px] text-mute">{r.attempts} submission{r.attempts === 1 ? "" : "s"}</div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-mute">{fmtTime(r.time)}</td>
                <td className="px-4 py-3 text-right">
                  <ScoreCell entry={r.A} part="A" />
                </td>
                <td className="px-4 py-3 text-right">
                  <ScoreCell entry={r.B} part="B" />
                </td>
                <td className="px-4 py-3 text-right font-mono text-lg font-bold tabular-nums">{r.total.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RankBadge({ rank }: { rank: number }) {
  const medal = ["", "#f5c542", "#cbd5e1", "#d97706"][rank] ?? "";
  return medal ? (
    <span
      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-black"
      style={{ background: medal, boxShadow: `0 0 14px ${medal}66` }}
    >
      {rank}
    </span>
  ) : (
    <span className="pl-2 font-mono text-mute">{rank}</span>
  );
}
