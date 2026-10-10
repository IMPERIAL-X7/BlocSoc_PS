"use client";

import { useEffect, useState } from "react";

export default function Countdown({ deadlineIso }: { deadlineIso: string }) {
  const deadline = new Date(deadlineIso).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = now === null ? null : Math.max(0, deadline - now);
  const parts =
    left === null
      ? ["--", "--", "--", "--"]
      : [
          Math.floor(left / 86_400_000),
          Math.floor(left / 3_600_000) % 24,
          Math.floor(left / 60_000) % 60,
          Math.floor(left / 1000) % 60,
        ].map((n) => String(n).padStart(2, "0"));

  const closed = left === 0;
  const label = new Date(deadlineIso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "short",
  });

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-mute">
        {closed ? "Submissions closed" : "Submissions close in"}
      </div>
      <div className="flex gap-2.5 sm:gap-4">
        {["Days", "Hours", "Minutes", "Seconds"].map((u, i) => (
          <div key={u} className="glass flex w-[74px] flex-col items-center rounded-xl py-3 sm:w-[96px]">
            <span className="font-mono text-3xl font-bold tabular-nums text-text sm:text-5xl">{parts[i]}</span>
            <span className="mt-1 text-[10px] uppercase tracking-[0.2em] text-mute sm:text-[11px]">{u}</span>
          </div>
        ))}
      </div>
      <div className="text-xs text-mute">Deadline: {label} IST</div>
    </div>
  );
}
