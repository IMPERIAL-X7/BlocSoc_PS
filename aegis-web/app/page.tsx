import Image from "next/image";
import Link from "next/link";
import CircuitBackground from "@/components/CircuitBackground";
import Countdown from "@/components/Countdown";
import Leaderboard from "@/components/Leaderboard";
import ZkpPipeline from "@/components/ZkpPipeline";
import HomeSections from "@/components/HomeSections";
import { getLeaderboard } from "@/lib/leaderboard";
import { getSession } from "@/lib/auth";
import { DEADLINE_ISO } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [data, session] = await Promise.all([getLeaderboard(), getSession()]);
  const teams = data.rows.length;

  return (
    <main>
      <section className="relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden px-4 py-16">
        <CircuitBackground />
        <div className="relative z-10 flex w-full max-w-5xl flex-col items-center text-center">
          <Image src="/blocsoc-logo.png" alt="BlocSoc" width={84} height={84} priority className="mb-6 animate-float" />
          <p className="mb-3 text-sm font-medium uppercase tracking-[0.25em] text-blue-400">BlocSoc IITD presents</p>
          <h1 className="text-5xl font-bold tracking-tight text-white sm:text-7xl">
            Operation <span className="text-blue-400">Aegis.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-gray-300 sm:text-xl">
            A tampered chip, a listener on every wire, and a queue of users that never stops. Build a zero-knowledge
            prover in silicon that is correct, leaks nothing, and is small.
          </p>

          <div className="mt-10 w-full flex justify-center">
            <ZkpPipeline />
          </div>

          <div className="mt-8">
            <Countdown deadlineIso={DEADLINE_ISO} />
          </div>

          <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row">
            <Link href="/problem" className="btn btn-primary px-8 py-3 text-base">
              Read the brief
            </Link>
            <Link href="/playground" className="btn btn-outline px-8 py-3 text-base">
              Open playground
            </Link>
          </div>

          <div className="mt-14 grid w-full max-w-3xl grid-cols-3 gap-3 sm:gap-6">
            <Stat value={data.totalSubmissions} label="Submissions" />
            <Stat value={teams} label="Teams on the board" />
            <Stat value={data.rows[0] ? data.rows[0].total.toFixed(1) : "—"} label="Top score" />
          </div>
        </div>
      </section>

      <HomeSections />

      <Leaderboard initial={data} me={session?.uid ?? null} />

      <footer className="border-t border-blue-500/20 py-8 text-center text-sm text-gray-500">
        <span className="text-gray-300">BlocSoc IITD</span> · Operation Aegis · Scores are computed on the server and are final.
      </footer>
    </main>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="glass rounded-xl px-3 py-5 sm:px-6">
      <div className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{value}</div>
      <div className="mt-1 text-xs text-gray-400 sm:text-sm">{label}</div>
    </div>
  );
}
