import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { toolsInCategory, categoryToolCount } from "../src/lib/categoryCount.ts";

const tools = JSON.parse(fs.readFileSync(new URL("../data/tools.json", import.meta.url), "utf8"));

test("category count = every tool whose category is the slug, all statuses and types", () => {
  const list = [
    { id: "a", category: "trading-brokers", type: "mcp", verification: { status: "verified" } },
    { id: "b", category: "trading-brokers", type: "skill", verification: { status: "under_review" } },
    { id: "c", category: "trading-brokers", type: "mcp", verification: { status: "not_verified" } },
    { id: "d", category: "market-data", type: "api", verification: { status: "verified" } },
  ];
  assert.deepEqual(toolsInCategory(list, "trading-brokers").map((t) => t.id), ["a", "b", "c"]);
  assert.equal(categoryToolCount(list, "trading-brokers"), 3);
  assert.equal(categoryToolCount(list, "unknown"), 0);
});

test("category counts over the real data add up to the total number of tools", () => {
  const cats = [...new Set(tools.map((t) => t.category))];
  assert.equal(cats.reduce((n, c) => n + categoryToolCount(tools, c), 0), tools.length);
});

test("every category-count display uses the shared helper", () => {
  const files = [
    "src/pages/[...lang]/index.astro",
    "src/pages/[...lang]/categories.astro",
    "src/pages/[...lang]/category/[slug].astro",
    "src/lib/faq.ts",
    "src/lib/llms.ts",
    "src/lib/publicApi.ts",
    "scripts/og.mjs",
  ];
  for (const f of files) {
    const s = fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.match(s, /from "[^"]*\/categoryCount(\.ts)?"/, `${f} imports the shared helper`);
    assert.doesNotMatch(s, /\.filter\(\(\w+\) => \w+\.category === (c\.slug|slug)\)/, `${f} has no own category filter`);
  }
});
