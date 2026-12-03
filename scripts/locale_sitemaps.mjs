// Writes one sitemap per locale (dist/sitemap-<lang>.xml) with hreflang alternates, from the built HTML files.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { toolLastmods } from "./lastmod.mjs";
const SITE = "https://tradingaihub.com";
const CODES = ["en", "he", "es", "pt", "de", "fr", "ja", "ko", "zh", "hi", "tr", "ar", "ru"];
const dist = process.argv[2] || "dist";
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = walk(dist).filter((f) => f.endsWith("/index.html")).map((f) => "/" + f.slice(dist.length + 1).replace(/index\.html$/, ""))
  .filter((p) => !p.startsWith("/advertise/") && !/^\/[a-z]{2}\/advertise\//.test(p))
  // noindex pages (blog drafts in a BLOG_DRAFTS=1 preview, tag pages with only drafts) are never listed.
  .filter((p) => !/<meta name="robots" content="noindex/.test(readFileSync(join(dist, p.slice(1), "index.html"), "utf8")));
// Staging (data/sitemap-stage.json): full locales list every page; partial locales list hubs, compare pages and their native tools;
// hub-only locales list home, /tools/, /categories/, /category/* and /new/. Utility and blog tag pages are listed nowhere. Pages stay live.
const stage = JSON.parse(readFileSync("data/sitemap-stage.json", "utf8"));
const fullLocales = process.env.SITEMAP_FULL_LOCALES ? process.env.SITEMAP_FULL_LOCALES.split(",").map((x) => x.trim()).filter(Boolean) : stage.full;
const isExcluded = (b) => stage.excludePaths.includes(b) || stage.excludePrefixes.some((x) => b.startsWith(x));
const isHub = (b) => b === "/" || b === "/tools/" || b === "/categories/" || b.startsWith("/category/") || b === "/new/";
const listed = (c, b) => {
  if (isExcluded(b)) return false;
  if (fullLocales.includes(c)) return true;
  if (isHub(b)) return true;
  if (!stage.partial.includes(c)) return false;
  if (b === "/compare/" || b.startsWith("/compare/")) return true;
  const id = b.match(/^\/tools\/([^/]+)\/$/)?.[1];
  return !!id && (stage.nativeTools[c] || []).includes(id);
};
const base = new Set(pages.filter((p) => { const m = p.match(/^\/([a-z]{2})\//); return !(m && CODES.includes(m[1])); }));
const pathFor = (c, b) => (c === "en" ? b : `/${c}${b}`);
// A URL (and an hreflang alternate) is listed only for the locales where the page was actually built, so English-only
// pages (guides) appear once, in sitemap-en.xml, with no alternates pointing at translations that don't exist.
const built = (c, b) => existsSync(join(dist, pathFor(c, b).slice(1), "index.html"));
// Per-URL <lastmod>: article:modified_time for blog posts; for tools the date their content last changed (scripts/lastmod.mjs);
// category pages the newest of their tools; home, /tools/ and /categories/ the newest of all tools. Other pages get none.
// Never the daily verification stamp, never a future date.
const lastmod = new Date().toISOString().slice(0, 10);
const tools = JSON.parse(readFileSync("data/tools.json", "utf8"));
const toolLastmod = toolLastmods(lastmod);
const newest = (ids) => ids.map((i) => toolLastmod[i]).filter(Boolean).sort().pop();
const allNewest = newest(tools.map((t) => t.id));
const catNewest = Object.fromEntries([...new Set(tools.map((t) => t.category))].map((c) => [c, newest(tools.filter((t) => t.category === c).map((t) => t.id))]));
const lastmodOf = (c, b) => {
  const html = readFileSync(join(dist, pathFor(c, b).slice(1), "index.html"), "utf8");
  const article = html.match(/<meta property="article:modified_time" content="(\d{4}-\d{2}-\d{2})"/)?.[1];
  const lm = article || toolLastmod[b.match(/^\/tools\/([^/]+)\/$/)?.[1]] || catNewest[b.match(/^\/category\/([^/]+)\/$/)?.[1]] || (["/", "/tools/", "/categories/"].includes(b) ? allNewest : undefined);
  return lm && lm > lastmod ? lastmod : lm;
};
const counts = [];
const stamps = [];
for (const c of CODES) {
  const urls = [...base].sort().filter((b) => built(c, b) && listed(c, b)).map((b) => {
    const langs = CODES.filter((a) => built(a, b)), lm = lastmodOf(c, b); if (lm) stamps.push([c, lm]);
    const alt = langs.length > 1 ? `${langs.map((a) => `<xhtml:link rel="alternate" hreflang="${a}" href="${SITE}${pathFor(a, b)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${b}"/>` : "";
    return `<url><loc>${SITE}${pathFor(c, b)}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}${alt}</url>`;
  });
  counts.push(`${c} ${urls.length}`);
  writeFileSync(join(dist, `sitemap-${c}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`);
}
console.log(`locale sitemaps: ${CODES.length} files, ${base.size} English paths (${counts.join(", ")})`);
// sitemap-index.xml (and the sitemap.xml copy made in `build`) point at the 13 locale sitemaps, so robots.txt needs one
// Sitemap line. @astrojs/sitemap also writes sitemap-0.xml, which is not in the index (listing it would submit every URL
// twice). Remove it from the build output so it no longer returns 200.
const leftover = join(dist, "sitemap-0.xml");
if (existsSync(leftover)) unlinkSync(leftover);
const index = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${CODES.map((c) => `<sitemap><loc>${SITE}/sitemap-${c}.xml</loc>${(() => { const l = stamps.filter(([x]) => x === c).map(([, d]) => d).sort().pop(); return l ? `<lastmod>${l}</lastmod>` : ""; })()}</sitemap>`).join("\n")}\n</sitemapindex>\n`;
writeFileSync(join(dist, "sitemap-index.xml"), index);
writeFileSync(join(dist, "sitemap.xml"), index);
console.log(`sitemap-index.xml + sitemap.xml -> ${CODES.length} locale sitemaps (sitemap-0.xml removed)`);
