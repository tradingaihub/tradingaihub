import test from "node:test";
import assert from "node:assert/strict";
import { clip, fitTitle, fitToolTitle, shortenCommunityMarker, TITLE_MAX } from "../src/lib/meta.ts";

const site = "TradingAIHub";
const suffix = " | TradingAIHub";
const len = (s) => Array.from(s).length;

test("clip leaves short strings alone", () => {
  assert.equal(clip("Hello world", 20), "Hello world");
});

test("clip does not leave an unmatched '(' before the ellipsis", () => {
  const s = "Verified tools for brokers (symbol rules, fees, limits of orders and more text here";
  const out = clip(s, 50);
  assert.ok(out.endsWith("…"));
  assert.ok(len(out) <= 50);
  assert.ok((out.match(/\(/g) || []).length <= (out.match(/\)/g) || []).length, out);
  assert.ok(!/\([^)]*$/.test(out), out);
});

test("fitTitle keeps the brand suffix and stays within 60 characters", () => {
  const out = fitTitle("A very long page title that should be shortened at a boundary", site);
  assert.ok(out.endsWith(suffix));
  assert.ok(len(out) <= TITLE_MAX, out);
});

test("fitToolTitle never truncates the tool name", () => {
  const name = "TradingView MCP (community, unofficial)";
  const out = fitToolTitle(name, "MCP server", "quant", "MCP server for quant", site);
  assert.ok(out.startsWith(name) || out.startsWith(shortenCommunityMarker(name)), out);
  assert.ok(!out.includes("TradingView…"), out);
  assert.ok(!/—\s*MCP…/.test(out), out);
});

test("a long unofficial name drops the brand to keep type, category and the full marker", () => {
  const name = "TradingView MCP (community, unofficial)";
  const out = fitToolTitle(name, "MCP server", "quant", "MCP server for quant", site);
  assert.equal(out, "TradingView MCP (community, unofficial) — MCP server, quant");
  assert.ok(out.startsWith(name), out);
  assert.ok(!out.endsWith(suffix), out);
  assert.ok(len(out) <= TITLE_MAX, out);
});

test("shortening the unofficial marker can keep a localized titleFor when the full marker does not fit", () => {
  const name = "TradingView MCP (community, unofficial)";
  const out = fitToolTitle(name, "Servidor MCP", "Quant", "Servidor MCP para Quant", site);
  assert.equal(out, "TradingView MCP (community) — Servidor MCP para Quant");
  assert.ok(!out.includes("unofficial"), out);
  assert.ok(len(out) <= TITLE_MAX, out);
});

test("Interactive Brokers English keeps a distinctive category when the full descriptor does not fit", () => {
  const name = "Interactive Brokers MCP (hosted)";
  const out = fitToolTitle(name, "MCP server", "trading & brokers", "MCP server for trading & brokers", site);
  assert.equal(out, "Interactive Brokers MCP (hosted) — trading & brokers");
  assert.ok(out.startsWith(name), out);
  assert.ok(!out.endsWith(suffix), out);
  assert.ok(len(out) <= TITLE_MAX, out);
});

test("a type that is just over the limit shortens to its last word before a short shared category", () => {
  const name = "Trading Skills for options traders (community)";
  const es = fitToolTitle(name, "Skill de agente", "Quant", "Skill de agente para Quant", site);
  const fr = fitToolTitle(name, "Skill d'agent", "Quant", "Skill d'agent pour Quant", site);
  assert.equal(es, `${name} — agente`);
  assert.equal(fr, `${name} — d'agent`);
  assert.notEqual(es, fr);
  assert.ok(es.startsWith(name) && fr.startsWith(name));
});

test("a 46-character name drops the brand and keeps a short type when that fits", () => {
  const name = "Trading Skills for options traders (community)";
  const out = fitToolTitle(name, "Agent skill", "quant", "Agent skill for quant", site);
  assert.ok(out.startsWith(name), out);
  assert.ok(!out.includes(suffix), out);
  assert.ok(out.includes("Agent skill"), out);
  assert.equal(len(out), 60, out);
});

test("shortenCommunityMarker only rewrites the unofficial community phrase", () => {
  assert.equal(shortenCommunityMarker("TradingView MCP (community, unofficial)"), "TradingView MCP (community)");
  assert.equal(shortenCommunityMarker("YNAB MCP Server (community)"), "YNAB MCP Server (community)");
});

test("a bare name longer than 60 is returned uncut", () => {
  const name = "X".repeat(61);
  const out = fitToolTitle(name, "API", "macro", "API for macro", site);
  assert.equal(out, name);
  assert.ok(len(out) > TITLE_MAX);
});
