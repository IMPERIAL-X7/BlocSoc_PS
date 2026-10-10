/**
 * Submission storage. Uses Supabase when NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
 * otherwise an in-memory store (fine for local development; NOT persistent on Vercel).
 */
import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./aegis/scoring";

export interface SubmissionRow {
  id?: string;
  user_id: string;
  user_name: string;
  user_email: string;
  part: "A" | "B";
  ii: number;
  area: number;
  latency: number | null;
  j: number | null;
  correct: boolean;
  secure: boolean;
  category: Category;
  graph: unknown;
  graph_hash: string;
  report: unknown;
  created_at?: string;
}

export type ScoredRow = Pick<
  SubmissionRow,
  "user_id" | "user_name" | "part" | "ii" | "area" | "latency" | "j" | "category" | "created_at"
>;

interface Store {
  kind: "supabase" | "memory";
  insert(row: SubmissionRow): Promise<SubmissionRow>;
  lastSubmissionAt(userId: string): Promise<Date | null>;
  count(): Promise<number>;
  scored(): Promise<ScoredRow[]>;
  attemptsByUser(): Promise<Map<string, number>>;
}

const SCORED_COLS = "user_id,user_name,part,ii,area,latency,j,category,created_at";

function supabaseStore(client: SupabaseClient): Store {
  return {
    kind: "supabase",
    async insert(row) {
      const { data, error } = await client.from("submissions").insert(row).select("id,created_at").single();
      if (error) throw new Error(error.message);
      return { ...row, ...data };
    },
    async lastSubmissionAt(userId) {
      const { data } = await client
        .from("submissions")
        .select("created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1);
      return data?.[0] ? new Date(data[0].created_at) : null;
    },
    async count() {
      const { count } = await client.from("submissions").select("id", { count: "exact", head: true });
      return count ?? 0;
    },
    async scored() {
      const out: ScoredRow[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await client
          .from("submissions")
          .select(SCORED_COLS)
          .neq("category", "FAIL")
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as ScoredRow[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
    async attemptsByUser() {
      const m = new Map<string, number>();
      for (let from = 0; ; from += 1000) {
        const { data } = await client.from("submissions").select("user_id").range(from, from + 999);
        for (const r of data ?? []) m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1);
        if (!data || data.length < 1000) break;
      }
      return m;
    },
  };
}

function memoryStore(): Store {
  const g = globalThis as unknown as { __aegisRows?: SubmissionRow[] };
  const rows = (g.__aegisRows ??= []);
  return {
    kind: "memory",
    async insert(row) {
      const r = { ...row, id: crypto.randomUUID(), created_at: new Date().toISOString() };
      rows.push(r);
      return r;
    },
    async lastSubmissionAt(userId) {
      const mine = rows.filter((r) => r.user_id === userId);
      return mine.length ? new Date(mine[mine.length - 1].created_at!) : null;
    },
    async count() {
      return rows.length;
    },
    async scored() {
      return rows.filter((r) => r.category !== "FAIL");
    },
    async attemptsByUser() {
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1);
      return m;
    },
  };
}

let cached: Store | null = null;
export function getStore(): Store {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  cached = url && key ? supabaseStore(createClient(url, key, { auth: { persistSession: false } })) : memoryStore();
  return cached;
}
