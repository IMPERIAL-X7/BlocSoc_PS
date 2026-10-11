"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { SPECS, Shape, busyOf, costOf, inputsOf, latencyOf, outputsOf } from "@/lib/aegis/components";
import { TYPE_COLOR, type FlowNode } from "./graph";

const ROW = 22;
const WIDTH: Partial<Record<string, number>> = { MOD_EXP: 150, HASH: 140, VAULT: 128, TRNG: 128, DELAY: 104, MOD_MUL: 112 };

function ShapeSvg({ shape, w, h, color, selected, error }: { shape: Shape; w: number; h: number; color: string; selected: boolean; error: boolean }) {
  const stroke = error ? "#f87171" : color;
  const fill = shape === "gold" ? "url(#goldfill)" : `${color}1f`;
  const sw = selected ? 2.6 : 1.6;
  const common = { fill, stroke, strokeWidth: sw, vectorEffect: "non-scaling-stroke" as const };
  let el: React.ReactNode;
  switch (shape) {
    case "hex":
      el = <polygon points={`14,1 ${w - 14},1 ${w - 1},${h / 2} ${w - 14},${h - 1} 14,${h - 1} 1,${h / 2}`} {...common} />;
      break;
    case "pill":
      el = <rect x={1} y={1} width={w - 2} height={h - 2} rx={(h - 2) / 2} {...common} />;
      break;
    case "circle":
      el = <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 1} ry={h / 2 - 1} {...common} />;
      break;
    case "trap-in":
      el = <polygon points={`1,1 ${w - 1},16 ${w - 1},${h - 16} 1,${h - 1}`} {...common} />;
      break;
    case "trap-out":
      el = <polygon points={`1,16 ${w - 1},1 ${w - 1},${h - 1} 1,${h - 16}`} {...common} />;
      break;
    case "vault":
      el = (
        <>
          <rect x={1} y={1} width={w - 2} height={h - 2} rx={6} {...common} />
          <rect x={5} y={5} width={w - 10} height={h - 10} rx={4} fill="none" stroke={stroke} strokeOpacity={0.45} strokeWidth={1} />
        </>
      );
      break;
    case "slim":
      el = <rect x={1} y={1} width={w - 2} height={h - 2} rx={4} {...common} strokeDasharray="5 3" />;
      break;
    case "gold":
      el = <rect x={1} y={1} width={w - 2} height={h - 2} rx={10} {...common} stroke={error ? "#f87171" : "#ffe08a"} />;
      break;
    default:
      el = <rect x={1} y={1} width={w - 2} height={h - 2} rx={9} {...common} />;
  }
  return (
    <svg className="absolute inset-0 overflow-visible" width={w} height={h} style={{ filter: error ? "drop-shadow(0 0 8px #f87171)" : selected ? `drop-shadow(0 0 10px ${color}aa)` : "none" }}>
      <defs>
        <linearGradient id="goldfill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f5c542" />
          <stop offset="1" stopColor="#b7791f" />
        </linearGradient>
      </defs>
      {el}
    </svg>
  );
}

function configLine(type: string, c: FlowNode["data"]["config"]): string | null {
  switch (type) {
    case "DELAY":
      return `d = ${c.d ?? 1}`;
    case "TRNG":
      return `φ = ${c.phi ?? 0}${(c.strideN ?? 1) > 1 ? ` · i≡${c.strideJ ?? 0} (mod ${c.strideN})` : ""}`;
    case "MUX":
    case "DEMUX":
      return `n = ${c.n ?? 2}`;
    default:
      return (c.k ?? 1) > 1 ? `PIPE k = ${c.k}` : null;
  }
}

function CircuitNodeImpl({ data, selected }: NodeProps<FlowNode>) {
  const spec = SPECS[data.type];
  const ins = inputsOf(data.type, data.config);
  const outs = outputsOf(data.type, data.config);
  const golden = spec.golden;
  const rows = Math.max(ins.length, outs.length, 1);
  const w = golden ? 96 : WIDTH[data.type] ?? 120;
  const head = golden ? 30 : 46;
  const h = Math.max(golden ? 44 : 64, head + rows * ROW + 8);
  const cfg = configLine(data.type, data.config);
  const portTop = (i: number, n: number) => (n === 1 ? h / 2 : head + 4 + i * ROW + ROW / 2);
  const t = data.timing;
  const latest = t ? Math.max(...(Object.values(t.inputs).filter((x) => x != null) as number[]), -Infinity) : 0;
  const inBadge = (port: string) => {
    if (!t) return null;
    const at = t.inputs[port];
    const bad = at == null ? data.type !== "MUX" : t.skewed && at !== latest;
    return { text: at == null ? (data.type === "MUX" ? "·" : "never") : `@${at}`, bad };
  };

  return (
    <div className="relative select-none" style={{ width: w, height: h }}>
      <ShapeSvg shape={spec.shape} w={w} h={h} color={spec.color} selected={!!selected} error={!!data.error} />
      <div className={`relative flex flex-col items-center px-3 text-center ${golden ? "justify-center" : "pt-2"}`} style={{ height: golden ? h : undefined }}>
        <div className={`font-display font-bold leading-tight ${golden ? "text-[17px] text-black" : "text-[13px] text-white"}`}>
          {golden && data.type !== "ID" ? <span className="text-[10px] font-semibold opacity-70">OUT </span> : null}
          {spec.title}
        </div>
        {!golden && (
          <>
            <div className="font-mono text-[10px] leading-tight" style={{ color: spec.color }}>
              {spec.formula}
            </div>
            <div className="mt-0.5 font-mono text-[9px] text-white/50">
              λ{latencyOf(data.type, data.config)} β{busyOf(data.type, data.config)} · {costOf(data.type, data.config)}G
            </div>
            {cfg && <div className="mt-0.5 rounded bg-white/10 px-1 font-mono text-[9px] text-white/80">{cfg}</div>}
          </>
        )}
      </div>
      {ins.map((p, i) => (
        <div key={p.name}>
          <Handle
            type="target"
            position={Position.Left}
            id={p.name}
            style={{ top: portTop(i, ins.length), background: TYPE_COLOR[p.type] }}
          />
          {!golden && ins.length > 1 && (
            <span className="pointer-events-none absolute left-2 font-mono text-[9px] text-white/60" style={{ top: portTop(i, ins.length) - 7 }}>
              {p.name}
            </span>
          )}
          {(() => {
            const b = inBadge(p.name);
            return b ? (
              <span
                className={`pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded px-1 font-mono text-[9px] font-semibold ${b.bad ? "bg-danger text-black" : "bg-white/10 text-white/70"}`}
                style={{ top: portTop(i, ins.length) - 16 }}
              >
                {b.text}
              </span>
            ) : null;
          })()}
        </div>
      ))}
      {outs.map((p, i) => (
        <div key={p.name}>
          <Handle
            type="source"
            position={Position.Right}
            id={p.name}
            style={{ top: portTop(i, outs.length), background: TYPE_COLOR[p.type] }}
          />
          {outs.length > 1 && (
            <span className="pointer-events-none absolute right-2 font-mono text-[9px] text-white/60" style={{ top: portTop(i, outs.length) - 7 }}>
              {p.name}
            </span>
          )}
          {t && i === 0 && (
            <span
              className={`pointer-events-none absolute left-full ml-2 whitespace-nowrap rounded px-1 font-mono text-[9px] font-semibold ${t.out == null ? "bg-danger/80 text-black" : "bg-cyan/15 text-cyan"}`}
              style={{ top: portTop(i, outs.length) - 16 }}
            >
              {t.out == null ? "no output" : `→@${t.out}`}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export default memo(CircuitNodeImpl);
