/**
 * Animated Schnorr proof pipeline for the hero: requests (dots) stream through
 * Commit → Challenge → Respond, several in flight at once, as in a pipelined circuit.
 * Pure SVG/SMIL, so it renders on the server and needs no JavaScript.
 */
const STAGES = [
  { x: 70, title: "Request", sub: "ID_i" },
  { x: 285, title: "Commit", sub: "C = G^r" },
  { x: 500, title: "Challenge", sub: "e = H(C, ID)" },
  { x: 715, title: "Respond", sub: "z = r + e·S" },
  { x: 930, title: "Proof", sub: "(C, e, z)" },
];
const W = 150;
const H = 64;
const Y = 70;
const DOTS = 6;
const DUR = 7.2;

export default function ZkpPipeline() {
  const path = `M ${STAGES[0].x} ${Y} L ${STAGES[STAGES.length - 1].x} ${Y}`;
  return (
    <div className="w-full max-w-4xl">
      <svg viewBox="-12 0 1024 150" className="w-full" role="img" aria-label="Schnorr proof pipeline: request, commit, challenge, respond, proof">
        <defs>
          <linearGradient id="zk-line" x1="0" x2="1">
            <stop offset="0" stopColor="#3cb4a0" stopOpacity="0.5" />
            <stop offset="1" stopColor="#3b82f6" stopOpacity="0.5" />
          </linearGradient>
          <radialGradient id="zk-dot">
            <stop offset="0" stopColor="#bfdbfe" />
            <stop offset="0.45" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
        </defs>

        <path d={path} stroke="url(#zk-line)" strokeWidth="2" strokeDasharray="6 7" fill="none">
          <animate attributeName="stroke-dashoffset" from="26" to="0" dur="1.2s" repeatCount="indefinite" />
        </path>

        {Array.from({ length: DOTS }, (_, i) => (
          <circle key={i} r="9" fill="url(#zk-dot)">
            <animateMotion dur={`${DUR}s`} begin={`${-(i * DUR) / DOTS}s`} repeatCount="indefinite" path={path} />
          </circle>
        ))}

        {STAGES.map((s, i) => {
          const io = i === 0 || i === STAGES.length - 1;
          return (
            <g key={s.title} transform={`translate(${s.x - W / 2} ${Y - H / 2})`}>
              <rect
                width={W}
                height={H}
                rx="14"
                fill="#030712"
                stroke={io ? "rgba(60,180,160,0.55)" : "rgba(59,130,246,0.45)"}
                strokeWidth="1.2"
              />
              <rect width={W} height={H} rx="14" fill={io ? "rgba(60,180,160,0.07)" : "rgba(30,58,138,0.22)"} />
              <text x={W / 2} y="27" textAnchor="middle" fill="#ffffff" fontSize="16" fontWeight="600" fontFamily="var(--font-inter)">
                {s.title}
              </text>
              <text x={W / 2} y="47" textAnchor="middle" fill={io ? "#7dd3c0" : "#93c5fd"} fontSize="13" fontFamily="var(--font-jbmono)">
                {s.sub}
              </text>
            </g>
          );
        })}

        <text x="500" y="138" textAnchor="middle" fill="#6b7280" fontSize="12.5" fontFamily="var(--font-inter)">
          a new request enters every II cycles · many proofs in flight at once · S never leaves the vault
        </text>
      </svg>
    </div>
  );
}
