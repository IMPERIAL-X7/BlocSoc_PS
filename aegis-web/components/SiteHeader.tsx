"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/problem", label: "Problem" },
  { href: "/playground", label: "Playground" },
];

export default function SiteHeader({ user }: { user: { name: string; email: string } | null }) {
  const path = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setBusy(false);
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line/80 bg-ink/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2.5">
          <Shield />
          <span className="font-display text-[15px] font-bold tracking-[0.18em]">AEGIS</span>
          <span className="hidden text-xs text-mute sm:inline">· BlocSoc IIT Delhi</span>
        </Link>
        <nav className="ml-2 flex items-center gap-1">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`rounded-md px-3 py-1.5 text-sm transition ${
                  active ? "bg-panel-2 text-text shadow-[inset_0_-2px_0_var(--color-cyan)]" : "text-mute hover:text-text"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right leading-tight sm:block">
                <div className="text-sm font-semibold">{user.name}</div>
                <div className="text-[11px] text-mute">{user.email}</div>
              </div>
              <button className="btn" onClick={logout} disabled={busy}>
                Log out
              </button>
            </>
          ) : (
            <Link className="btn btn-primary" href={`/login?next=${encodeURIComponent(path)}`}>
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Shield() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" stroke="url(#sg)" strokeWidth="1.8" />
      <path d="M8.5 12.5 11 15l4.5-5" stroke="#f5c542" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
