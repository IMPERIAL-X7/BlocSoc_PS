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
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="text-sm text-gray-400">{closed ? "Submissions are closed" : "Submissions close in"}</div>
      <div className="flex items-center gap-2 sm:gap-3">
        {["days", "hours", "min", "sec"].map((u, i) => (
          <div key={u} className="flex items-center gap-2 sm:gap-3">
            <div className="glass flex w-[72px] flex-col items-center rounded-xl py-3 sm:w-[92px]">
              <span className="text-3xl font-bold tabular-nums tracking-tight text-white sm:text-5xl">{parts[i]}</span>
              <span className="mt-1 text-[11px] text-gray-400 sm:text-xs">{u}</span>
            </div>
            {i < 3 && <span className="text-2xl font-light text-blue-500/50 sm:text-4xl">:</span>}
          </div>
        ))}
      </div>
      <div className="text-xs text-gray-500">Deadline · {label} IST</div>
    </div>
  );
}
