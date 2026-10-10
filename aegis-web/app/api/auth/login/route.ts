import { NextResponse } from "next/server";
import { SESSION_COOKIE, cookieOptions, encodeSession, placeholderSignIn } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  if (name.length < 2 || name.length > 40) return NextResponse.json({ error: "Team name must be 2–40 characters." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  const session = placeholderSignIn(name, email);
  const res = NextResponse.json({ user: session });
  res.cookies.set(SESSION_COOKIE, encodeSession(session), cookieOptions);
  return res;
}
