// Single source for "how many tools are in a category".
// Definition: every tool listed on /category/<slug>/, i.e. every tool whose `category` is that slug,
// regardless of verification status or type (the category page lists verified, under-review and
// not-currently-verified tools alike). Each tool has exactly one `category`, so categories don't overlap.
// The homepage and /categories/ cards, the category page (list, meta description, ItemList), the category FAQ,
// llms.txt and the public API category counts all use these helpers, so they can't drift apart.
export const toolsInCategory = <T extends { category?: string }>(list: readonly T[], slug: string): T[] =>
  list.filter((x) => x.category === slug);
export const categoryToolCount = (list: readonly { category?: string }[], slug: string): number =>
  toolsInCategory(list, slug).length;
