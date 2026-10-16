import "server-only";
import { getStore, ScoredRow } from "./store";
import { BANDS, Category, REFERENCE_J, finalScore, points } from "./aegis/scoring";

export interface PartEntry {
  points: number;
  area: number;
  latency: number;
  ii: number;
  J: number;
  category: Exclude<Category, "FAIL">;
  at: string;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  time: string;
  attempts: number;
  A: PartEntry | null;
  B: PartEntry | null;
  total: number;
}

export interface LeaderboardData {
  rows: LeaderboardRow[];
  jStar: Record<Exclude<Category, "FAIL">, number>;
  totalSubmissions: number;
  storage: "supabase" | "memory";
  updatedAt: string;
}

type Cat = Exclude<Category, "FAIL">;
const CATS: Cat[] = ["A_INSECURE", "A_SECURE", "B"];

export function computeJStar(rows: ScoredRow[]): Record<Cat, number> {
  const jStar = { ...REFERENCE_J };
  for (const r of rows) {
    const c = r.category as Cat;
    if (CATS.includes(c) && r.j != null && r.j < jStar[c]) jStar[c] = r.j;
  }
  return jStar;
}

export async function getLeaderboard(): Promise<LeaderboardData> {
  const store = getStore();
  const [rows, totalSubmissions, attempts] = await Promise.all([store.scored(), store.count(), store.attemptsByUser()]);
  const jStar = computeJStar(rows);

  const best = new Map<string, { name: string; A?: ScoredRow; B?: ScoredRow }>();
  const better = (a: ScoredRow | undefined, b: ScoredRow) => {
    if (!a) return true;
    // Secure Part A always beats insecure Part A; within a category lower J wins, then earlier time.
    if (a.category !== b.category) return b.category === "A_SECURE";
    if (b.j! !== a.j!) return b.j! < a.j!;
    return b.created_at! < a.created_at!;
  };
  for (const r of rows) {
    if (r.j == null || r.latency == null) continue;
    const e = best.get(r.user_id) ?? { name: r.user_name };
    e.name = r.user_name;
    if (better(e[r.part], r)) e[r.part] = r;
    best.set(r.user_id, e);
  }

  const toEntry = (r?: ScoredRow): PartEntry | null => {
    if (!r) return null;
    const c = r.category as Cat;
    return {
      points: points(c, r.j!, jStar[c]),
      area: Number(r.area),
      latency: r.latency!,
      ii: r.ii,
      J: r.j!,
      category: c,
      at: r.created_at!,
    };
  };

  const list: LeaderboardRow[] = [...best].map(([userId, e]) => {
    const A = toEntry(e.A), B = toEntry(e.B);
    const total = finalScore(A?.points ?? 0, B?.points ?? 0);
    // The time that counts is when the score that decides the ranking was achieved.
    const deciding = [A, B].filter((p): p is PartEntry => !!p && Math.abs(p.points - total) < 1e-9);
    const time = deciding.map((p) => p.at).sort()[0];
    return { rank: 0, userId, name: e.name, time, attempts: attempts.get(userId) ?? 0, A, B, total };
  });
  // Higher total first; equal totals are ranked by who got there first (earlier submission wins).
  list.sort((a, b) => b.total - a.total || a.time.localeCompare(b.time));
  list.forEach((r, i) => (r.rank = i + 1));

  return { rows: list, jStar, totalSubmissions, storage: store.kind, updatedAt: new Date().toISOString() };
}

export { BANDS };
