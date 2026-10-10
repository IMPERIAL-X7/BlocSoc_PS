/** Scoring model (spec §9, §15). */

export type Category = "FAIL" | "A_INSECURE" | "A_SECURE" | "B";

export const BANDS: Record<Exclude<Category, "FAIL">, { lo: number; hi: number; R: number; label: string }> = {
  A_INSECURE: { lo: 5, hi: 15, R: 2.0, label: "Part A · correct, insecure" },
  A_SECURE: { lo: 20, hi: 50, R: 1.3, label: "Part A · correct + secure" },
  B: { lo: 70, hi: 100, R: 3.0, label: "Part B · correct + secure" },
};

/** Organizer reference costs (reference_solutions.md: A3, A1, B1). */
export const REFERENCE_J: Record<Exclude<Category, "FAIL">, number> = {
  A_INSECURE: 1165 * 16,
  A_SECURE: 1525 * 17,
  B: Math.pow(1585, 1.5) * 5 * 17,
};

export function costJ(part: "A" | "B", area: number, latency: number, ii: number): number {
  return part === "A" ? area * latency : Math.pow(area, 1.5) * ii * latency;
}

export function points(category: Category, J: number, jStar: number): number {
  if (category === "FAIL") return 0;
  const { lo, hi, R } = BANDS[category];
  const f = 1 - Math.log(J / jStar) / Math.log(R);
  return lo + (hi - lo) * Math.min(1, Math.max(0, f));
}

/** Final score = max(Part A, Part B)   (spec §6, decision D15). */
export function finalScore(pA: number, pB: number): number {
  return Math.max(pA, pB);
}
