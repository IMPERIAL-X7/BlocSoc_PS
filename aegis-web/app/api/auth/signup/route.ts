import { NextResponse } from "next/server";
import { SESSION_COOKIE, cookieOptions, encodeSession } from "@/lib/auth";
import { AccountError, signUp } from "@/lib/accounts";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    const session = await signUp(String(body.name ?? ""), String(body.email ?? ""), String(body.password ?? ""));
    const res = NextResponse.json({ user: { name: session.name, email: session.email } });
    res.cookies.set(SESSION_COOKIE, encodeSession(session), cookieOptions);
    return res;
  } catch (e) {
    const err = e instanceof AccountError ? e : new AccountError("Sign-up failed.", 500);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
