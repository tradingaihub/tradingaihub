// Pure filter for the home "Recently verified" list. Kept in its own file so unit tests
// can import it without loading data/*.json (Node needs an import attribute for JSON).
export type RecentVerification = {
  id: string;
  date: string;
  kind: string;
  to?: string;
  tool: any;
};

/** Keep status→verified rows whose tool is still Verified, in the given order, limited to `n`. */
export function selectRecentlyVerified<T extends RecentVerification>(
  rows: T[],
  isStillVerified: (tool: T["tool"]) => boolean,
  n = 10,
): T[] {
  return rows.filter((r) => r.kind === "status" && r.to === "verified" && isStillVerified(r.tool)).slice(0, n);
}
