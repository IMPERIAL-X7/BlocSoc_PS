import Link from "next/link";

/** BlocSoc-style icon cards: the three Schnorr phases, then the two parts. */
const PHASES = [
  {
    title: "Commit",
    text: "Draw a fresh nonce and publish a commitment to it. Fresh means fresh: every request gets its own.",
    icon: (
      <path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" />
    ),
  },
  {
    title: "Challenge",
    text: "Hash the commitment together with the request's ID. Neither side can choose the challenge.",
    icon: (
      <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
    ),
  },
  {
    title: "Respond",
    text: "Combine nonce, challenge and the secret into one number that proves knowledge of S, and reveals nothing else.",
    icon: (
      <path d="M12 3 4 6v6c0 5 3.4 8.5 8 9.5 4.6-1 8-4.5 8-9.5V6l-8-3Zm-3.5 9 2.5 2.5L16 9" />
    ),
  },
];

const PARTS = [
  {
    tag: "Part A",
    title: "Make it work. Make it safe.",
    text: "Base blocks, one request every 10 cycles. A correct circuit scores; a correct and leak-free one scores far more.",
    band: "up to 50 pts",
    tone: "text-blue-400 border-blue-400/40",
  },
  {
    tag: "Part B",
    title: "Make it fast.",
    text: "Unlock MUX, DEMUX and pipelining, and push the request rate up without wasting silicon. Must be leak-free.",
    band: "70 – 100 pts",
    tone: "text-[#3cb4a0] border-[#3cb4a0]/40",
  },
];

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="mx-auto mb-4 h-8 w-8 text-blue-400" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export default function HomeSections() {
  return (
    <section className="relative mx-auto max-w-6xl px-4 pt-6 pb-20 sm:px-6">
      <div className="mb-10 text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Prove it. <span className="text-blue-400">Leak nothing.</span>
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-gray-400">
          Each request walks through the three moves of a Schnorr proof. Your circuit does all three, in hardware,
          for every request, while something on the chip is listening.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {PHASES.map((p, i) => (
          <div key={p.title} className="glass group rounded-xl p-6 text-center transition hover:border-blue-500/30">
            <Icon>{p.icon}</Icon>
            <div className="mb-1 text-xs font-medium text-blue-400">Step {i + 1}</div>
            <h3 className="text-xl font-bold text-white">{p.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">{p.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {PARTS.map((p) => (
          <div key={p.tag} className="glass flex flex-col rounded-xl p-6 transition hover:border-blue-500/30">
            <div className="mb-3 flex items-center justify-between">
              <span className={`rounded-full border px-3 py-0.5 text-sm font-medium ${p.tone}`}>{p.tag}</span>
              <span className="text-sm text-gray-500">{p.band}</span>
            </div>
            <h3 className="text-xl font-bold text-white">{p.title}</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-gray-400">{p.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 text-center">
        <Link href="/problem" className="text-sm text-gray-300 transition hover:text-blue-400">
          Read the full brief →
        </Link>
      </div>
    </section>
  );
}
