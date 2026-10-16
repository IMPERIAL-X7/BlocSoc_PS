/**
 * Accounts: name + @iitd.ac.in email + password, one account per email.
 *
 * With Supabase configured, accounts live in Supabase Auth (created through the admin API, which enforces
 * unique emails). The password is hashed with scrypt and kept in the user's app_metadata; we verify it
 * ourselves instead of calling signInWithPassword, because Supabase rate-limits sign-ins per IP and every
 * login would come from the same Vercel server IP. Without Supabase, an in-memory store is used (dev only).
 */
import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Session } from "./auth";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export const EMAIL_RE = /^[a-z0-9._%+-]+@iitd\.ac\.in$/;

export class AccountError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function normaliseEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Stable user id derived from the email (also used by the submissions table). */
export function uidFor(email: string) {
  return "u_" + createHash("sha256").update(normaliseEmail(email)).digest("hex").slice(0, 16);
}

async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function checkPassword(pw: string, stored: string | undefined): Promise<boolean> {
  if (!stored?.startsWith("scrypt$")) return false;
  const [, salt, key] = stored.split("$");
  const expected = Buffer.from(key, "base64");
  const got = await scrypt(pw, Buffer.from(salt, "base64"), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

interface Account {
  email: string;
  name: string;
  pw: string;
}

interface AccountStore {
  create(a: Account): Promise<"ok" | "exists">;
  find(email: string): Promise<Account | null>;
}

function supabaseAccounts(client: SupabaseClient): AccountStore {
  return {
    async create(a) {
      const { error } = await client.auth.admin.createUser({
        email: a.email,
        email_confirm: true,
        user_metadata: { name: a.name },
        app_metadata: { aegis_pw: a.pw },
      });
      if (!error) return "ok";
      if (error.status === 422 || /already|exists|registered/i.test(error.message)) return "exists";
      throw new AccountError("Could not create the account. Please try again.", 500);
    },
    async find(email) {
      for (let page = 1; page < 50; page++) {
        const { data, error } = await client.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw new AccountError("Login is temporarily unavailable.", 503);
        const u = data.users.find((x) => x.email?.toLowerCase() === email);
        if (u) return { email, name: String(u.user_metadata?.name ?? email.split("@")[0]), pw: String(u.app_metadata?.aegis_pw ?? "") };
        if (data.users.length < 1000) return null;
      }
      return null;
    },
  };
}

function memoryAccounts(): AccountStore {
  const g = globalThis as unknown as { __aegisAccounts?: Map<string, Account> };
  const m = (g.__aegisAccounts ??= new Map());
  return {
    async create(a) {
      if (m.has(a.email)) return "exists";
      m.set(a.email, a);
      return "ok";
    },
    async find(email) {
      return m.get(email) ?? null;
    },
  };
}

let store: AccountStore | null = null;
function accounts(): AccountStore {
  if (store) return store;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key ? supabaseAccounts(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })) : memoryAccounts();
  return store;
}

export async function signUp(nameRaw: string, emailRaw: string, password: string): Promise<Session> {
  const name = nameRaw.trim().replace(/\s+/g, " ");
  const email = normaliseEmail(emailRaw);
  if (name.length < 2 || name.length > 40) throw new AccountError("Name must be 2–40 characters.");
  if (!EMAIL_RE.test(email)) throw new AccountError("Use your IIT Delhi email (ending in @iitd.ac.in).");
  if (password.length < 8 || password.length > 128) throw new AccountError("Password must be at least 8 characters.");
  const res = await accounts().create({ email, name, pw: await hashPassword(password) });
  if (res === "exists") throw new AccountError("An account with this email already exists. Log in instead.", 409);
  return { uid: uidFor(email), name, email };
}

// Simple per-instance throttle against password guessing.
const failures = new Map<string, { n: number; until: number }>();

export async function logIn(emailRaw: string, password: string): Promise<Session> {
  const email = normaliseEmail(emailRaw);
  const f = failures.get(email);
  if (f && f.until > Date.now()) throw new AccountError("Too many failed attempts. Try again in a minute.", 429);
  const acc = EMAIL_RE.test(email) ? await accounts().find(email) : null;
  const ok = await checkPassword(password, acc?.pw);
  if (!acc || !ok) {
    const n = (f?.n ?? 0) + 1;
    failures.set(email, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    throw new AccountError("Wrong email or password.", 401);
  }
  failures.delete(email);
  return { uid: uidFor(email), name: acc.name, email };
}
