"use client";

import { useEffect, useRef } from "react";

/** Quiet starfield in the style of blocsoc.in: sparse blue-grey specks drifting slowly, plus a soft blue glow. */
export default function CircuitBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    type Star = { x: number; y: number; s: number; a: number; tw: number; vy: number };
    let stars: Star[] = [];
    let w = 0, h = 0, raf = 0;

    function build() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round((w * h) / 9000);
      stars = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        s: Math.random() < 0.08 ? 4 + Math.random() * 3 : 1 + Math.random() * 1.6,
        a: 0.15 + Math.random() * 0.45,
        tw: Math.random() * Math.PI * 2,
        vy: 2 + Math.random() * 6,
      }));
    }

    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const st of stars) {
        if (!reduce) {
          st.y -= st.vy * dt;
          st.tw += dt * 0.8;
          if (st.y < -10) {
            st.y = h + 10;
            st.x = Math.random() * w;
          }
        }
        const alpha = st.a * (0.65 + 0.35 * Math.sin(st.tw));
        ctx.fillStyle = st.s > 3 ? `rgba(59,130,246,${alpha * 0.55})` : `rgba(147,197,253,${alpha})`;
        ctx.fillRect(st.x, st.y, st.s, st.s);
      }
      raf = requestAnimationFrame(frame);
    }

    build();
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", build);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", build);
    };
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_45%,rgba(30,58,138,0.28),transparent_70%)]" />
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <div className="absolute bottom-0 h-40 w-full bg-gradient-to-b from-transparent to-black" />
    </div>
  );
}
