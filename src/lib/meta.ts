// Search-result length limits. Titles: 60 characters including the " | TradingAIHub" suffix; descriptions: 160.
// Longer text is cut at a word boundary (or at the limit for scripts written without spaces) and ends with "…".
export const TITLE_MAX = 60;
export const DESC_MAX = 160;
const chars = (s: string) => Array.from(s);
export function clip(s: string, max: number): string {
  const text = s.replace(/\s+/g, " ").trim();
  const c = chars(text);
  if (c.length <= max) return text;
  const cut = c.slice(0, max - 1).join("");
  const sp = cut.search(/[\s,;:–—-][^\s,;:–—-]*$/u);
  const head = sp > max * 0.6 ? cut.slice(0, sp) : cut;
  return head.replace(/[\s,;:–—-]+$/u, "") + "…";
}
// `${title} | ${site}` within the title limit: the page-specific part is shortened, the brand suffix stays.
export function fitTitle(title: string, site: string): string {
  const suffix = ` | ${site}`;
  return clip(title, TITLE_MAX - chars(suffix).length) + suffix;
}
