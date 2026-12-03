// Search-result length limits. Titles: 60 characters including the " | TradingAIHub" suffix; descriptions: 160.
// Longer text is cut at a word boundary (or at the limit for scripts written without spaces) and ends with "…".
export const TITLE_MAX = 60;
export const DESC_MAX = 160;
const chars = (s: string) => Array.from(s);
const len = (s: string) => chars(s).length;
const trimSep = (s: string) => s.replace(/[\s,;:–—-]+$/u, "");

// If a cut left an unmatched '(', drop the incomplete parenthetical so the snippet does not end on "text (…".
function dropUnbalancedOpen(head: string): string {
  let h = head;
  while ((h.match(/\(/g) || []).length > (h.match(/\)/g) || []).length) {
    const last = h.lastIndexOf("(");
    if (last <= 0) break;
    const next = trimSep(h.slice(0, last));
    if (!next) break;
    h = next;
  }
  return h;
}

export function clip(s: string, max: number): string {
  const text = s.replace(/\s+/g, " ").trim();
  const c = chars(text);
  if (c.length <= max) return text;
  const cut = c.slice(0, max - 1).join("");
  const sp = cut.search(/[\s,;:–—-][^\s,;:–—-]*$/u);
  const head = dropUnbalancedOpen(trimSep(sp > max * 0.6 ? cut.slice(0, sp) : cut));
  return head + "…";
}

const suffixOf = (site: string) => ` | ${site}`;
// Leave enough of the name that tools with a shared prefix (e.g. "Financial Modeling" vs "Financial Datasets") stay distinct.
const MIN_HEAD = 20;
const SEP = " — ";

// Keep a trailing parenthetical (e.g. "(community)") when shortening a name, so two tools that share a long prefix stay distinct.
function splitParen(name: string): [string, string] {
  const m = name.match(/^(.*?)\s*(\([^()]+\))$/u);
  if (!m) return [name, ""];
  // Only reserve official/community/hosted parentheticals. A long descriptive one such as
  // "(FX rates API + MCP)" is clipped with the name so the localized qualifier can stay complete.
  const first = m[2].replace(/^\(/, "").replace(/\)$/, "").split(",")[0].trim();
  if (!/^(community|official|hosted|unofficial)\b/i.test(first)) return [name, ""];
  return [m[1].trim(), m[2]];
}

// Parenthetical variants, nicest first: the full text, then the first comma-separated token
// ("(community, unofficial)" → "(community)"). An ellipsis clip is a last resort.
function parenVariants(paren: string, maxInclSpace: number): string[] {
  if (!paren) return [""];
  const full = ` ${paren}`;
  const inner = paren.replace(/^\(/, "").replace(/\)$/, "");
  const first = inner.split(",")[0].trim();
  const token = ` (${first})`;
  const out: string[] = [];
  for (const v of [full, token]) if (len(v) <= maxInclSpace && !out.includes(v)) out.push(v);
  return out;
}

// Complete (never ellipsis-clipped) qualifier candidates, longest first. A clipped qualifier would
// drop the distinctive ending and make close locales (es/pt "Datos" vs "Dados") collapse.
export function qualifierCandidates(type: string, cat: string, titleFor: string): string[] {
  const out: string[] = [];
  for (const s of [titleFor, `${type}, ${cat}`, cat, type]) {
    const t = s.replace(/\s+/g, " ").trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

// Shorten "(community, unofficial)" to "(community)", as approved, so a long marker yields room before the brand is dropped.
export function shortenCommunityMarker(name: string): string {
  return name.replace(/\s*\(community,\s*unofficial\)\s*$/iu, " (community)").replace(/\s+/g, " ").trim();
}

// Tool page <title>. Never truncate the tool name (it is the search term). When the line is over 60
// characters, cut in this order:
// (1) shorten or drop the descriptor: full "type for category", then "type, category", then the
//     longer of type-only and category-only (category is preferred when it is longer, because type
//     words like "API" and "Servidor MCP" are shared across locales);
// (2) shorten "(community, unofficial)" to "(community)";
// (3) drop " | TradingAIHub".
// A distinctive localized descriptor is kept without the brand before a shared type-only title with
// the brand, so locale titles do not collapse and the duplicate-title count does not rise. Only a
// bare name that cannot fit in 60 characters on its own may exceed 60.
export function fitToolTitle(name: string, type: string, cat: string, titleFor: string, site: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  const short = shortenCommunityMarker(n);
  const names = short !== n ? [n, short] : [n];
  const suffix = suffixOf(site);
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  const titleForQ = norm(titleFor);
  const typeCatQ = norm(`${type}, ${cat}`);
  const typeQ = norm(type);
  const catQ = norm(cat);
  const uniq = (xs: string[]) => xs.filter((q, i, a) => q && a.indexOf(q) === i);
  const informative = uniq([titleForQ, typeCatQ]);
  const shortQ = uniq([catQ, typeQ]).filter((q) => !informative.includes(q));
  const build = (nm: string, q: string, brand: boolean) => {
    const core = q ? `${nm}${SEP}${q}` : nm;
    return brand ? core + suffix : core;
  };
  const tryNames = (nms: string[], qs: string[], brand: boolean): string | null => {
    for (const nm of nms) {
      for (const q of qs) {
        const t = build(nm, q, brand);
        if (len(t) <= TITLE_MAX) return t;
      }
    }
    return null;
  };
  const firstFit = (q: string): string | null =>
    q
      ? tryNames([n], [q], true) || tryNames(names, [q], true) || tryNames(names, [q], false)
      : null;
  // Prefer a category-only title when it is distinctive enough (8+ characters, or at least as
  // long as the type) or when the type does not fit. Short shared type words ("API", "Servidor MCP")
  // would otherwise collapse locales; a short category like "Quant" yields to a type that still fits
  // ("Agent-Skill") so those locales stay distinct.
  const tryBestShort = (): string | null => {
    const catTitle = firstFit(shortQ.find((q) => q === catQ) ?? "");
    const typeTitle = firstFit(shortQ.find((q) => q === typeQ) ?? "");
    const last = typeQ.split(" ").pop() || "";
    const typeTail = last && last !== typeQ && len(last) >= 5 ? firstFit(last) : null;
    if (catTitle && (len(catQ) >= 8 || len(catQ) >= len(typeQ) || (!typeTitle && !typeTail))) return catTitle;
    return typeTitle || typeTail || catTitle;
  };

  return tryNames([n], informative, true)
    || tryNames(names, informative, true)
    || tryNames(names, informative, false)
    || tryBestShort()
    || tryNames(names, [""], true)
    || tryNames(names, [""], false)
    || n;
}

export function pickToolTitleParts(name: string, type: string, cat: string, titleFor: string, site: string): { head: string; qualifier: string } {
  const fitted = fitToolTitle(name, type, cat, titleFor, site);
  const suffix = suffixOf(site);
  const core = fitted.endsWith(suffix) ? fitted.slice(0, fitted.length - suffix.length) : fitted;
  const dash = core.indexOf(SEP);
  if (dash > 0) return { head: core.slice(0, dash), qualifier: core.slice(dash + SEP.length) };
  return { head: core, qualifier: "" };
}

export function fitNamedTitle(name: string, qualifier: string, site: string): string {
  const suffix = suffixOf(site);
  const budget = TITLE_MAX - len(suffix);
  const q = qualifier.trim();
  const [core, paren] = splitParen(name.trim());
  const finish = (head: string, tail: string): string => {
    if (len(head) + len(tail) <= budget) return head + tail + suffix;
    return clip(head, Math.max(1, budget - len(tail))) + tail + suffix;
  };

  if (q) {
    if (paren) {
      // Keep the full official/community parenthetical if it fits; compact it only as a last resort.
      for (const minH of [MIN_HEAD, 12]) {
        for (const p of parenVariants(paren, budget - minH - len(SEP) - len(q))) {
          const tail = p + SEP + q;
          if (len(tail) <= budget - minH) return finish(core, tail);
        }
      }
    }
    const tail = SEP + q;
    if (len(tail) < budget) return finish(paren ? `${core} ${paren}` : core, tail);
  }
  return clip(paren ? `${core} ${paren}` : core, budget) + suffix;
}

// `${title} | ${site}` within the title limit: the page-specific part is shortened, the brand suffix stays.
// Split on the first " — " so a qualifier that itself contains an em dash (some locales' type-for-category
// text) is kept together. The qualifier is reserved complete (not ellipsis-clipped) and the name is
// shortened first, so locales stay distinct and the title never ends on a dangling "— MCP…".
export function fitTitle(title: string, site: string): string {
  const text = title.replace(/\s+/g, " ").trim();
  const dash = text.indexOf(" — ");
  if (dash > 0) return fitNamedTitle(text.slice(0, dash), text.slice(dash + 3), site);
  return clip(text, TITLE_MAX - len(suffixOf(site))) + suffixOf(site);
}
