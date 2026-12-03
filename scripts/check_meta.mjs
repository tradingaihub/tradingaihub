// Build check: every indexable page has a <title> of at most 60 characters and a meta description of at most 160.
// Pages with robots noindex are skipped. Run after `astro build` (part of `npm run build`).
// Also fails if duplicate titles rise above main's baseline, or if a clipped description ends on an unmatched '('.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const TITLE_MAX = 60, DESC_MAX = 160;
// Duplicate-title baseline on main (d1fdadab, the base of this sitemap/meta change).
const DUP_GROUPS_MAX = 54, DUP_PAGES_MAX = 112;
const dist = process.argv[2] || "dist";
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const dec = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const len = (s) => Array.from(s).length;
const unbalanced = (s) => (s.match(/\(/g) || []).length > (s.match(/\)/g) || []).length;
let pages = 0; const bad = [];
const byTitle = new Map();
for (const f of walk(dist).filter((f) => f.endsWith("/index.html"))) {
  const html = readFileSync(f, "utf8");
  if (/<meta name="robots" content="noindex/.test(html)) continue;
  const url = "/" + f.slice(dist.length + 1).replace(/index\.html$/, "");
  const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1], desc = html.match(/<meta name="description" content="([\s\S]*?)"/)?.[1];
  pages++;
  const t = title === undefined ? "" : dec(title);
  const d = desc === undefined ? "" : dec(desc);
  if (title === undefined || !t.trim()) bad.push(`${url} missing title`);
  else if (len(t) > TITLE_MAX) bad.push(`${url} title ${len(t)} > ${TITLE_MAX}`);
  if (desc === undefined || !d.trim()) bad.push(`${url} missing description`);
  else if (len(d) > DESC_MAX) bad.push(`${url} description ${len(d)} > ${DESC_MAX}`);
  if (t.includes("…") && unbalanced(t)) bad.push(`${url} title has unmatched '(' before ellipsis`);
  if (d.includes("…") && unbalanced(d)) bad.push(`${url} description has unmatched '(' before ellipsis`);
  if (t) {
    const list = byTitle.get(t) || [];
    list.push(url);
    byTitle.set(t, list);
  }
}
const dups = [...byTitle.entries()].filter(([, urls]) => urls.length > 1);
const dupGroups = dups.length, dupPages = dups.reduce((n, [, u]) => n + u.length, 0);
console.log(`Meta length: ${pages} indexable pages, ${bad.filter((x) => /missing| > /.test(x)).length} over limit (title <= ${TITLE_MAX}, description <= ${DESC_MAX})`);
console.log(`Meta duplicates: ${dupGroups} title groups / ${dupPages} pages (baseline ${DUP_GROUPS_MAX}/${DUP_PAGES_MAX})`);
if (dupGroups > DUP_GROUPS_MAX || dupPages > DUP_PAGES_MAX) {
  bad.push(`duplicate titles ${dupGroups} groups / ${dupPages} pages exceed main baseline ${DUP_GROUPS_MAX}/${DUP_PAGES_MAX}`);
  for (const [title, urls] of dups.slice(0, 8)) bad.push(`  dup "${title}" → ${urls.join(" ")}`);
}
if (bad.length) { console.error(bad.slice(0, 20).join("\n")); process.exit(1); }
