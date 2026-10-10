import Link from "next/link";
import CircuitBackground from "@/components/CircuitBackground";
import Countdown from "@/components/Countdown";
import Leaderboard from "@/components/Leaderboard";
import { getLeaderboard } from "@/lib/leaderboard";
import { getSession } from "@/lib/auth";
import { DEADLINE_ISO } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [data, session] = await Promise.all([getLeaderboard(), getSession()]);
  const teams = data.rows.length;

  return (
    <main>
      <section className="relative flex min-h-[calc(100vh-3.5rem)] flex-col items-center justify-center overflow-hidden px-4 py-20">
        <CircuitBackground />
        <div className="relative z-10 flex max-w-4xl flex-col items-center text-center">
          <div className="glass mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-mute">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />
            BlocSoc · IIT Delhi presents
          </div>
          <h1 className="font-display text-5xl font-bold leading-[1.05] tracking-tight sm:text-7xl">
            <span className="glow-text">Operation Aegis</span>
          </h1>
          <p className="mt-3 font-display text-lg text-text/80 sm:text-2xl">The Pipelined ZKP Processor</p>
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-mute sm:text-base">
            A compromised chip, an adversary watching the wires, and a stream of identity requests that never stops.
            Wire up a Schnorr zero-knowledge prover that is <span className="text-text">correct</span>,{" "}
            <span className="text-text">leak-free</span> and <span className="text-text">fast</span>, using as little
            silicon as possible.
          </p>

          <div className="mt-10">
            <Countdown deadlineIso={DEADLINE_ISO} />
          </div>

          <div className="mt-10 grid grid-cols-3 gap-3 sm:gap-5">
            <Stat value={data.totalSubmissions} label="Submissions" />
            <Stat value={teams} label="Teams on board" />
            <Stat value={data.rows[0] ? data.rows[0].total.toFixed(1) : "—"} label="Top score" />
          </div>

          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/problem" className="btn btn-primary px-5 py-2.5 text-[15px]">
              Read the problem
            </Link>
            <Link href="/playground" className="btn px-5 py-2.5 text-[15px]">
              Open playground →
            </Link>
          </div>
        </div>
        <a href="#leaderboard" className="absolute bottom-6 z-10 flex flex-col items-center gap-1 text-xs text-mute hover:text-text">
          Leaderboard
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="animate-bounce">
            <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </a>
      </section>

      <Leaderboard initial={data} me={session?.uid ?? null} />

      <footer className="border-t border-line py-8 text-center text-xs text-mute">
        Operation Aegis · BlocSoc, IIT Delhi · Scores are computed server-side and are authoritative.
      </footer>
    </main>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="glass rounded-xl px-4 py-3 sm:px-7">
      <div className="font-mono text-2xl font-bold tabular-nums sm:text-3xl">{value}</div>
      <div className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-mute sm:text-xs">{label}</div>
    </div>
  );
}
