// Honest <lastmod> for the sitemaps: the date a page's content last changed, never the daily verification run.
// Tools: the date of the newest commit of data/tools.json in which that tool's record (minus volatile churn: checked_at,
// stars, last-commit dates, retry flags, "No commits for N days") differs from the commit before it. A record that differs
// from HEAD in the working tree (a build before the data commit) is dated today. No stored state, so two builds of the same
// data give identical dates. If git history is unavailable, tools get no lastmod (omitting it is valid).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const VOLATILE = new Set(["checked_at", "stars", "collection_stars", "last_commit", "last_commit_days", "rechecked", "retry", "first_status"]);
const norm = (o) => Array.isArray(o) ? o.map(norm) : o && typeof o === "object"
  ? Object.fromEntries(Object.entries(o).filter(([k]) => !VOLATILE.has(k)).map(([k, v]) => [k, norm(v)]))
  : typeof o === "string" ? o.replace(/No commits for \d+ days/g, "No commits for N days") : o;
const hashOf = (t) => createHash("sha1").update(JSON.stringify(norm(t))).digest("hex");
const maps = (list) => new Map(list.map((t) => [t.id, hashOf(t)]));
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

export function toolLastmods(buildDate, file = "data/tools.json") {
  const out = {};
  try {
    // A shallow clone only has the tip commit, so every tool would be stamped with that date.
    // Omit lastmod in that case (valid in the sitemap protocol) rather than inventing a batch date.
    if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
      console.warn("lastmod: git clone is shallow; omitting tool lastmod dates");
      return out;
    }
    const commits = git("log", "--format=%H %cs", "--", file).trim().split("\n").filter(Boolean).map((l) => l.split(" "));
    if (!commits.length) return out;
    const snaps = commits.map(([h, d]) => ({ d, m: maps(JSON.parse(git("show", `${h}:${file}`))) }));
    const work = maps(JSON.parse(readFileSync(file, "utf8")));
    for (const id of work.keys()) {
      let date;
      if (snaps[0].m.get(id) !== work.get(id)) date = buildDate;           // changed since HEAD: not committed yet
      else {
        date = snaps[snaps.length - 1].d;                                    // oldest known commit as a floor
        for (let i = 0; i < snaps.length; i++) {
          const here = snaps[i].m.get(id), older = snaps[i + 1]?.m.get(id);
          if (older === undefined || here !== older) { date = snaps[i].d; break; }
        }
      }
      out[id] = date > buildDate ? buildDate : date;
    }
  } catch { return {}; }
  return out;
}
