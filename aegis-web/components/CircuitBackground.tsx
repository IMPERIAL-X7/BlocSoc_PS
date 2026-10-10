"use client";

import { useEffect, useRef } from "react";

/** Animated PCB-style background: faint Manhattan traces with glowing signal pulses. */
export default function CircuitBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const COLORS = ["34,211,238", "168,85,247", "245,197,66", "52,211,153"];
    const CELL = 26;
    type Trace = { pts: [number, number][]; len: number; color: string; t: number; speed: number; seg: number[] };
    let traces: Trace[] = [];
    let w = 0, h = 0, raf = 0;
    const mouse = { x: -1e4, y: -1e4 };

    function build() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
      const count = Math.round((cols * rows) / 38);
      traces = [];
      for (let i = 0; i < count; i++) {
        let x = Math.floor(Math.random() * cols), y = Math.floor(Math.random() * rows);
        let dir = Math.floor(Math.random() * 4);
        const pts: [number, number][] = [[x * CELL, y * CELL]];
        const steps = 6 + Math.floor(Math.random() * 18);
        for (let s = 0; s < steps; s++) {
          if (Math.random() < 0.28) dir = (dir + (Math.random() < 0.5 ? 1 : 3)) % 4;
          const run = 1 + Math.floor(Math.random() * 4);
          x += [1, 0, -1, 0][dir] * run;
          y += [0, 1, 0, -1][dir] * run;
          pts.push([x * CELL, y * CELL]);
        }
        const seg: number[] = [];
        let len = 0;
        for (let k = 1; k < pts.length; k++) {
          const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          seg.push(d);
          len += d;
        }
        traces.push({
          pts, len, seg,
          color: COLORS[Math.random() < 0.6 ? 0 : Math.floor(Math.random() * COLORS.length)],
          t: Math.random() * len,
          speed: 40 + Math.random() * 90,
        });
      }
    }

    function pointAt(tr: Trace, dist: number): [number, number] {
      let d = Math.max(0, Math.min(dist, tr.len));
      for (let k = 0; k < tr.seg.length; k++) {
        if (d <= tr.seg[k]) {
          const f = tr.seg[k] ? d / tr.seg[k] : 0;
          const [x0, y0] = tr.pts[k], [x1, y1] = tr.pts[k + 1];
          return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
        }
        d -= tr.seg[k];
      }
      return tr.pts[tr.pts.length - 1];
    }

    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      // grid dots
      ctx.fillStyle = "rgba(120,140,190,0.07)";
      for (let x = 0; x < w; x += CELL) for (let y = 0; y < h; y += CELL) ctx.fillRect(x - 0.5, y - 0.5, 1, 1);

      for (const tr of traces) {
        const [mx, my] = tr.pts[0];
        const near = Math.hypot(mx - mouse.x, my - mouse.y) < 220;
        ctx.strokeStyle = `rgba(${tr.color},${near ? 0.22 : 0.09})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tr.pts[0][0], tr.pts[0][1]);
        for (const p of tr.pts.slice(1)) ctx.lineTo(p[0], p[1]);
        ctx.stroke();
        for (const p of [tr.pts[0], tr.pts[tr.pts.length - 1]]) {
          ctx.fillStyle = `rgba(${tr.color},0.25)`;
          ctx.beginPath();
          ctx.arc(p[0], p[1], 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!reduce) tr.t += tr.speed * dt;
        if (tr.t > tr.len + 120) tr.t = -Math.random() * 300;
        // pulse trail
        const TRAIL = 70;
        for (let s = 0; s < 14; s++) {
          const d = tr.t - (s / 14) * TRAIL;
          if (d < 0 || d > tr.len) continue;
          const [px, py] = pointAt(tr, d);
          const a = (1 - s / 14) * 0.85;
          ctx.fillStyle = `rgba(${tr.color},${a})`;
          ctx.beginPath();
          ctx.arc(px, py, s === 0 ? 2.6 : 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        if (tr.t >= 0 && tr.t <= tr.len) {
          const [px, py] = pointAt(tr, tr.t);
          const g = ctx.createRadialGradient(px, py, 0, px, py, 14);
          g.addColorStop(0, `rgba(${tr.color},0.45)`);
          g.addColorStop(1, `rgba(${tr.color},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(frame);
    }

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    };
    build();
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", build);
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", build);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <canvas ref={ref} className="h-full w-full" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_35%,transparent_0%,var(--color-ink)_85%)]" />
      <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(34,211,238,0.16),transparent)] blur-2xl" />
      <div className="absolute top-40 left-[15%] h-[380px] w-[380px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.14),transparent)] blur-2xl" />
      <div className="absolute bottom-0 h-40 w-full bg-gradient-to-b from-transparent to-ink" />
    </div>
  );
}
