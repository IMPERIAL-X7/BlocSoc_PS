"use client";

import { CompType, GOLDEN, PALETTE_ORDER, Part, SPECS } from "@/lib/aegis/components";

interface Props {
  open: boolean;
  onToggle: () => void;
  part: Part;
  present: Set<CompType>;
  onAdd: (type: CompType) => void;
}

export default function Palette({ open, onToggle, part, present, onAdd }: Props) {
  if (!open) {
    return (
      <button
        onClick={onToggle}
        className="absolute top-4 left-4 z-20 flex items-center gap-2 rounded-xl border border-line-2 bg-panel/90 px-3.5 py-2.5 text-sm font-semibold shadow-xl shadow-black/50 backdrop-blur hover:border-cyan"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-cyan/20 text-cyan">+</span>
        Components
      </button>
    );
  }

  const item = (t: CompType) => {
    const s = SPECS[t];
    const locked = s.partBOnly && part === "A";
    const used = s.golden && present.has(t);
    const disabled = locked || used;
    return (
      <div
        key={t}
        draggable={!disabled}
        onDragStart={(e) => {
          e.dataTransfer.setData("application/aegis", t);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => !disabled && onAdd(t)}
        title={locked ? "Available in Part B" : used ? "Already on the canvas (exactly one allowed)" : s.description}
        className={`group flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition ${
          disabled ? "cursor-not-allowed border-line/50 opacity-40" : "cursor-grab border-line hover:border-line-2 hover:bg-panel-2 active:cursor-grabbing"
        }`}
      >
        <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: s.color, boxShadow: `0 0 10px ${s.color}88` }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-semibold">{s.golden && t !== "ID" ? `Output ${s.title}` : s.title}</span>
            {!s.golden && (
              <span className="font-mono text-[10px] text-mute">{t === "DELAY" ? "5G/cyc" : t === "MUX" || t === "DEMUX" ? "10G/way" : `${s.cost}G`}</span>
            )}
          </div>
          <div className="truncate font-mono text-[10px] text-mute">
            {locked ? "Part B only" : used ? "placed" : s.golden ? s.description.split(".")[0] : `${s.formula} · λ ${s.lat}`}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex w-64 shrink-0 flex-col overflow-hidden border-r border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
        <span className="text-sm font-semibold">Components</span>
        <button onClick={onToggle} className="rounded-md px-2 py-0.5 text-mute hover:bg-panel-2 hover:text-text" aria-label="Collapse">
          ⟨
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">Required I/O</div>
          <div className="space-y-1.5">{GOLDEN.map(item)}</div>
        </div>
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-mute">Primitives</div>
          <div className="space-y-1.5">{PALETTE_ORDER.map(item)}</div>
        </div>
        <p className="text-[11px] leading-relaxed text-mute">
          Drag onto the canvas or click to add. Connect an output dot (right) to an input dot (left). Select and press Delete to remove.
        </p>
      </div>
    </div>
  );
}
