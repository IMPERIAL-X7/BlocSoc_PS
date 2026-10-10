"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/playground";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email }),
    });
    setBusy(false);
    if (!r.ok) return setErr((await r.json()).error ?? "Login failed.");
    router.replace(next.startsWith("/") ? next : "/");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="glass w-full max-w-sm rounded-2xl p-7">
      <h1 className="font-display text-2xl font-bold">Log in</h1>
      <p className="mt-1 text-sm text-mute">Sign in to submit circuits and appear on the leaderboard.</p>
      <label className="mt-6 block text-xs font-semibold uppercase tracking-wider text-mute">Team / display name</label>
      <input className="input mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="Team Merkle" required />
      <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-mute">Email</label>
      <input
        className="input mt-1.5"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@iitd.ac.in"
        required
      />
      {err && <p className="mt-3 text-sm text-danger">{err}</p>}
      <button className="btn btn-primary mt-6 w-full justify-center py-2.5" disabled={busy}>
        {busy ? "Signing in…" : "Continue"}
      </button>
      <p className="mt-4 rounded-lg border border-gold/25 bg-gold/5 p-2.5 text-[11px] leading-relaxed text-gold/90">
        Placeholder sign-in: the real authentication provider will replace this form before the event.
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
