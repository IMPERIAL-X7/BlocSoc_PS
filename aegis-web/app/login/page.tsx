"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";

type Mode = "login" | "signup";

function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/playground";
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const emailOk = /^[^\s@]+@iitd\.ac\.in$/i.test(email.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!emailOk) return setErr("Use your IIT Delhi email (ending in @iitd.ac.in).");
    if (mode === "signup") {
      if (password.length < 8) return setErr("Password must be at least 8 characters.");
      if (password !== confirm) return setErr("Passwords don't match.");
    }
    setBusy(true);
    const r = await fetch(mode === "signup" ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mode === "signup" ? { name, email, password } : { email, password }),
    }).catch(() => null);
    setBusy(false);
    if (!r) return setErr("Network error. Please try again.");
    if (!r.ok) {
      const msg = (await r.json().catch(() => ({}))).error ?? "Something went wrong.";
      if (r.status === 409) setMode("login");
      return setErr(msg);
    }
    router.replace(next.startsWith("/") ? next : "/");
    router.refresh();
  }

  function switchTo(m: Mode) {
    setMode(m);
    setErr("");
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center text-center">
        <Image src="/blocsoc-logo.png" alt="BlocSoc" width={52} height={52} />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          {mode === "login" ? "Welcome back" : "Join Operation "}
          {mode === "signup" && <span className="text-blue-400">Aegis</span>}
        </h1>
        <p className="mt-1 text-sm text-gray-400">
          {mode === "login" ? "Log in to submit circuits and climb the leaderboard." : "One account per IIT Delhi email."}
        </p>
      </div>

      <form onSubmit={submit} className="glass rounded-2xl p-6">
        <div className="mb-5 flex rounded-full border border-line-2 p-0.5 text-sm">
          {(["login", "signup"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchTo(m)}
              className={`flex-1 rounded-full py-1.5 font-medium transition ${mode === m ? "bg-blue-500/15 text-blue-400" : "text-gray-400 hover:text-white"}`}
            >
              {m === "login" ? "Log in" : "Create account"}
            </button>
          ))}
        </div>

        {mode === "signup" && (
          <Field label="Name (shown on the leaderboard)">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" maxLength={40} required autoComplete="name" />
          </Field>
        )}
        <Field label="IITD email">
          <input
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="cs1240000@iitd.ac.in"
            required
            autoComplete="email"
          />
          {email && !emailOk && <span className="mt-1 block text-[11px] text-danger">Must end with @iitd.ac.in</span>}
        </Field>
        <Field label="Password">
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? "At least 8 characters" : ""}
            required
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
          />
        </Field>
        {mode === "signup" && (
          <Field label="Confirm password">
            <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
          </Field>
        )}

        {err && <p className="mt-1 mb-2 text-sm text-danger">{err}</p>}
        <button className="btn btn-primary mt-3 w-full justify-center py-2.5 text-[15px]" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
        </button>
        <p className="mt-4 text-center text-xs text-gray-500">
          {mode === "login" ? (
            <>
              New here?{" "}
              <button type="button" className="text-blue-400 hover:underline" onClick={() => switchTo("signup")}>
                Create an account
              </button>
            </>
          ) : (
            <>
              Already registered?{" "}
              <button type="button" className="text-blue-400 hover:underline" onClick={() => switchTo("login")}>
                Log in
              </button>
            </>
          )}
        </p>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-3.5 block">
      <span className="mb-1.5 block text-xs font-medium text-gray-400">{label}</span>
      {children}
    </label>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-10">
      <Suspense>
        <AuthForm />
      </Suspense>
    </main>
  );
}
