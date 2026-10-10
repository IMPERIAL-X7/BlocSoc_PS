"use client";

import { LIMITS, NodeConfig, Part, SPECS, busyOf, costOf, latencyOf } from "@/lib/aegis/components";
import type { FlowNode } from "./graph";

interface Props {
  node: FlowNode | null;
  part: Part;
  onChange: (id: string, cfg: NodeConfig) => void;
  onDelete: (id: string) => void;
}

function NumField({ label, value, min, max, hint, onChange }: { label: string; value: number; min: number; max: number; hint?: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-mute">{label}</span>
      <input
        type="number"
        className="input mt-1 font-mono"
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={1}
        onChange={(e) => {
          const v = Math.round(Number(e.target.value));
          if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
        }}
      />
      {hint && <span className="mt-1 block text-[11px] leading-snug text-mute">{hint}</span>}
    </label>
  );
}

export default function Inspector({ node, part, onChange, onDelete }: Props) {
  if (!node) {
    return (
      <div className="space-y-3 p-4 text-sm text-mute">
        <p>Select a component to edit its settings.</p>
        <ul className="list-disc space-y-1 pl-4 text-xs">
          <li>Wire colors: <span className="text-[#22c55e]">scalar</span>, <span className="text-[#3b82f6]">group</span>, <span className="text-gold">id</span>.</li>
          <li>Every input port needs exactly one wire; outputs can fan out.</li>
          <li>Values last one cycle. Use DELAYs so a unit's inputs arrive on the same cycle.</li>
        </ul>
      </div>
    );
  }
  const { type, config } = node.data;
  const s = SPECS[type];
  const set = (patch: NodeConfig) => onChange(node.id, { ...config, ...patch });

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-start gap-3">
        <span className="mt-1 h-9 w-1.5 rounded-full" style={{ background: s.color }} />
        <div className="min-w-0">
          <div className="font-display text-lg font-bold">{s.golden && type !== "ID" ? `Output ${s.title}` : s.title}</div>
          <div className="text-xs leading-snug text-mute">{s.description}</div>
        </div>
      </div>

      {!s.golden && (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ["Latency λ", latencyOf(type, config)],
            ["Busy β", busyOf(type, config)],
            ["Area", `${costOf(type, config)}G`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-line bg-ink/60 py-2">
              <div className="font-mono text-base font-semibold">{v}</div>
              <div className="text-[10px] uppercase tracking-wider text-mute">{k}</div>
            </div>
          ))}
        </div>
      )}

      {type === "DELAY" && (
        <NumField label="Delay d (cycles)" value={config.d ?? 1} min={1} max={LIMITS.maxDelay} hint="Output = input, exactly d cycles later. Costs 5·d G." onChange={(d) => set({ d })} />
      )}
      {type === "TRNG" && (
        <>
          <NumField
            label="Fire offset φ (cycles)"
            value={config.phi ?? 0}
            min={LIMITS.phiMin}
            max={LIMITS.phiMax}
            hint="The sample for request i appears at cycle T_i + φ. Negative φ means it is ready before the ID arrives."
            onChange={(phi) => set({ phi })}
          />
          <div className="grid grid-cols-2 gap-2">
            <NumField label="Stride n" value={config.strideN ?? 1} min={1} max={LIMITS.maxWays} onChange={(n) => set({ strideN: n, strideJ: Math.min(config.strideJ ?? 0, n - 1) })} />
            <NumField label="Phase j" value={config.strideJ ?? 0} min={0} max={(config.strideN ?? 1) - 1} onChange={(j) => set({ strideJ: j })} />
          </div>
          <p className="text-[11px] leading-snug text-mute">Fires only for requests with i mod n = j. Use n copies (j = 0…n−1) feeding a MUX to beat the 5-cycle busy period.</p>
        </>
      )}
      {(type === "MUX" || type === "DEMUX") && (
        <NumField
          label="Ways n"
          value={config.n ?? 2}
          min={2}
          max={LIMITS.maxWays}
          hint={type === "DEMUX" ? "Request i leaves through port out(i mod n)." : "Forwards whichever input is valid this cycle."}
          onChange={(n) => set({ n })}
        />
      )}
      {s.pipeable &&
        (part === "B" ? (
          <NumField
            label="PIPE depth k"
            value={config.k ?? 1}
            min={1}
            max={s.lat}
            hint={`β = ⌈${s.lat}/k⌉, λ = ${s.lat} + ⌊(k−1)/3⌋. Each extra stage adds area.`}
            onChange={(k) => set({ k })}
          />
        ) : (
          <p className="rounded-lg border border-line bg-ink/50 p-2 text-[11px] text-mute">Pipelining (PIPE) is available in Part B.</p>
        ))}

      <button className="btn w-full justify-center border-danger/40 text-danger hover:border-danger" onClick={() => onDelete(node.id)}>
        Delete component
      </button>
    </div>
  );
}
