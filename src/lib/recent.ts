// Recent changes from data/changelog.json (weekly snapshots), used for the home blocks and the /new/ page.
// Windows are measured from the newest snapshot, not from the build clock, so a rebuild with no new data changes nothing.
import changelog from "../../data/changelog.json";
import { tools, isHighRisk, isVerified } from "./data";
import { selectRecentlyVerified } from "./recent-verified";

export type Recent = { id: string; date: string; kind: "new" | "launch" | "release" | "status"; to?: string; tool: any };
const KINDS = new Set(["new", "launch", "release", "status"]);
const byId = new Map(tools.map((t: any) => [t.id, t]));
const snaps = [...(changelog as any[])].sort((a, b) => b.date.localeCompare(a.date));
export const newestDate: string = snaps[0]?.date ?? "";
const minus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - days * 864e5).toISOString().slice(0, 10);

/** Newest change per tool (one row per tool), newest first. `days` counts back from the newest snapshot. */
export function recentChanges(opts: { kinds?: string[]; days?: number } = {}): Recent[] {
  const kinds = new Set(opts.kinds ?? [...KINDS]);
  const from = opts.days ? minus(newestDate, opts.days) : "";
  const seen = new Set<string>(); const out: Recent[] = [];
  for (const s of snaps) {
    if (s.date < from) break;
    for (const ch of s.changes) {
      const tool: any = byId.get(ch.id);
      if (!tool || !kinds.has(ch.kind) || !KINDS.has(ch.kind) || seen.has(ch.id) || isHighRisk(tool)) continue;
      seen.add(ch.id); out.push({ id: ch.id, date: s.date, kind: ch.kind, to: ch.to, tool });
    }
  }
  return out;
}
/** Home "Recently verified": only a status change to verified, and only if the tool is still Verified now. */
export const recentlyVerified = (n = 10) =>
  selectRecentlyVerified(recentChanges({ kinds: ["status"] }), isVerified, n);
export { selectRecentlyVerified } from "./recent-verified";
/** Tools first listed in the latest 14 days of snapshots (home "Recently added"). */
export const recentlyAdded = (n = 10) => recentChanges({ kinds: ["new", "launch"], days: 14 }).slice(0, n);
