// Build check: every indexable page has a <title> of at most 60 characters and a meta description of at most 160.
// Pages with robots noindex are skipped. Run after `astro build` (part of `npm run build`).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const TITLE_MAX = 60, DESC_MAX = 160;
const dist = process.argv[2] || "dist";
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const dec = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const len = (s) => Array.from(s).length;
let pages = 0; const bad = [];
for (const f of walk(dist).filter((f) => f.endsWith("/index.html"))) {
  const html = readFileSync(f, "utf8");
  if (/<meta name="robots" content="noindex/.test(html)) continue;
  const url = "/" + f.slice(dist.length + 1).replace(/index\.html$/, "");
  const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1], desc = html.match(/<meta name="description" content="([\s\S]*?)"/)?.[1];
  pages++;
  if (title === undefined || !dec(title).trim()) bad.push(`${url} missing title`);
  else if (len(dec(title)) > TITLE_MAX) bad.push(`${url} title ${len(dec(title))} > ${TITLE_MAX}`);
  if (desc === undefined || !dec(desc).trim()) bad.push(`${url} missing description`);
  else if (len(dec(desc)) > DESC_MAX) bad.push(`${url} description ${len(dec(desc))} > ${DESC_MAX}`);
}
console.log(`Meta length: ${pages} indexable pages, ${bad.length} over limit (title <= ${TITLE_MAX}, description <= ${DESC_MAX})`);
if (bad.length) { console.error(bad.slice(0, 20).join("\n")); process.exit(1); }
