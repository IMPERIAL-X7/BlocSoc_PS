"use client";

import Image from "next/image";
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
    <header className="sticky top-0 z-50 border-b border-blue-500/20 bg-black/40 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/blocsoc-logo.png" alt="BlocSoc logo" width={32} height={32} priority />
          <span className="text-xl font-bold tracking-tight text-white">BlocSoc IITD</span>
          <span className="hidden h-5 w-px bg-blue-500/30 sm:block" />
          <span className="hidden text-sm font-medium text-gray-400 sm:block">Operation Aegis</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1 sm:gap-2">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`px-2.5 py-2 text-[15px] transition ${active ? "text-blue-400" : "text-gray-300 hover:text-blue-400"}`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <span className="hidden h-6 w-px bg-blue-500/30 md:block" />
        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right leading-tight lg:block">
                <div className="text-sm font-medium text-white">{user.name}</div>
                <div className="text-[11px] text-gray-500">{user.email}</div>
              </div>
              <button className="btn" onClick={logout} disabled={busy}>
                Log out
              </button>
            </>
          ) : (
            <Link className="btn btn-outline" href={`/login?next=${encodeURIComponent(path)}`}>
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
