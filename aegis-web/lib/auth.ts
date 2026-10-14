/**
 * PLACEHOLDER AUTH PROVIDER.
 * Users sign in with a display name + email; the session is an HMAC-signed cookie.
 * Replace `signIn` / `getSession` with the real provider (e.g. Supabase Auth, Google, IITD OAuth)
 * once the details are available. Everything else in the app only depends on `getSession()`.
 */
import "server-only";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export interface Session {
  uid: string;
  name: string;
  email: string;
}

export const SESSION_COOKIE = "aegis_session";
const MAX_AGE = 60 * 60 * 24 * 14;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
  return "dev-only-insecure-secret-change-me";
}

function b64url(s: string): string {
  return Buffer.from(s).toString("base64url");
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function encodeSession(s: Session): string {
  const body = b64url(JSON.stringify({ ...s, iat: Date.now() }));
  return `${body}.${sign(body)}`;
}

export function decodeSession(token: string | undefined): Session | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof s.uid !== "string" || typeof s.name !== "string") return null;
    return { uid: s.uid, name: s.name, email: s.email ?? "" };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  return decodeSession(jar.get(SESSION_COOKIE)?.value);
}

/** Placeholder sign-in: derive a stable user id from the email. */
export function placeholderSignIn(name: string, email: string): Session {
  const uid = "u_" + createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 16);
  return { uid, name: name.trim().slice(0, 40), email: email.trim().toLowerCase() };
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE,
};
