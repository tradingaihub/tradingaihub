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

export function pickToolTitleParts(name: string, type: string, cat: string, titleFor: string, site: string): { head: string; qualifier: string } {
  const budget = TITLE_MAX - len(suffixOf(site));
  const [core, paren] = splitParen(name.trim());
  const candidates = qualifierCandidates(type, cat, titleFor);
  const attempt = (q: string, minH: number, p: string): { head: string; qualifier: string } | null => {
    const tail = p + SEP + q;
    const room = budget - len(tail);
    if (room < minH) return null;
    const head = len(core) <= room ? core + p : clip(core, room) + p;
    if (len(head) + len(SEP) + len(q) > budget) return null;
    return { head, qualifier: q };
  };

  const typeCat = `${type}, ${cat}`.replace(/\s+/g, " ").trim();
  const informative = candidates.filter((q) => q === titleFor.trim() || q === typeCat);
  const rest = candidates.filter((q) => !informative.includes(q));

  const tryQs = (qs: string[], minHs: number[]) => {
    for (const q of qs) {
      for (const minH of minHs) {
        const variants = paren ? parenVariants(paren, budget - minH - len(SEP) - len(q)) : [""];
        if (paren && !variants.length) continue;
        for (const p of variants) {
          const built = attempt(q, minH, p);
          if (built) return built;
        }
      }
    }
    return null;
  };

  // Informative qualifier at a 12-character name floor first, then a slightly shorter name, then
  // a category- or type-only qualifier. This keeps locales and similar names distinct.
  return tryQs(informative, [MIN_HEAD, 12]) || tryQs(informative, [8]) || tryQs(rest, [MIN_HEAD, 12])
    || { head: name.trim(), qualifier: candidates[0] };
}

// Back-compat helper used by tests and any caller that already chose the qualifier.
export function pickQualifier(name: string, type: string, cat: string, titleFor: string, site: string): string {
  return pickToolTitleParts(name, type, cat, titleFor, site).qualifier;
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
