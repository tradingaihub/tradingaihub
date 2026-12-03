import test from "node:test";
import assert from "node:assert/strict";
import { clip, fitTitle, fitNamedTitle, pickToolTitleParts, TITLE_MAX } from "../src/lib/meta.ts";

const site = "TradingAIHub";
const suffix = " | TradingAIHub";
const len = (s) => Array.from(s).length;

function toolTitle(name, type, cat, titleFor) {
  const { head, qualifier } = pickToolTitleParts(name, type, cat, titleFor, site);
  return fitTitle(`${head} — ${qualifier}`, site);
}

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

test("fitTitle reserves the localized descriptor so locales stay distinct", () => {
  const name = "TradingView MCP (community, unofficial)";
  const en = fitTitle(`${name} — MCP server for quant`, site);
  const he = fitTitle(`${name} — שרת MCP לקוונט`, site);
  const ja = fitTitle(`${name} — クオンツ向けMCPサーバー`, site);
  const ru = fitTitle(`${name} — MCP-сервер — Квант`, site);
  assert.equal(new Set([en, he, ja, ru]).size, 4, [en, he, ja, ru].join("\n"));
  assert.ok(en.includes("MCP server") || en.includes("quant"), en);
  assert.ok(he.includes("שרת MCP") || he.includes("קוונט"), he);
  assert.ok(ja.includes("MCPサーバー") || ja.includes("クオンツ"), ja);
  for (const t of [en, he, ja, ru]) {
    assert.ok(t.endsWith(suffix), t);
    assert.ok(len(t) <= TITLE_MAX, t);
    assert.ok(!/—\s*MCP…/.test(t), t);
  }
});

test("tool titles keep a trailing parenthetical so similar names stay distinct", () => {
  const community = toolTitle("Financial Modeling Prep MCP (community)", "MCP server", "market data", "MCP server for market data");
  const official = toolTitle("Financial Modeling Prep MCP (official)", "MCP server", "market data", "MCP server for market data");
  assert.notEqual(community, official);
  assert.ok(community.includes("(community)"), community);
  assert.ok(official.includes("(official)"), official);
  assert.ok(len(community) <= TITLE_MAX && len(official) <= TITLE_MAX);
});

test("fitTitle does not emit a dangling em-dash fragment", () => {
  const out = fitTitle("Interactive Brokers MCP (hosted) — MCP server for trading & brokers", site);
  assert.ok(!/—\s*MCP…/.test(out), out);
  assert.ok(out.includes("MCP server") || out.includes("trading"), out);
  assert.ok(out.endsWith(suffix), out);
  assert.ok(len(out) <= TITLE_MAX, out);
});

test("es/pt titles keep complete category words so they stay distinct", () => {
  const name = "Interactive Brokers MCP (hosted)";
  const es = toolTitle(name, "Servidor MCP", "Trading y brókers", "Servidor MCP para Trading y brókers");
  const pt = toolTitle(name, "Servidor MCP", "Trading e corretoras", "Servidor MCP para Trading e corretoras");
  assert.notEqual(es, pt, `${es} vs ${pt}`);
  assert.ok(len(es) <= TITLE_MAX && len(pt) <= TITLE_MAX);
  assert.ok(!/—\s*MCP…/.test(es) && !/—\s*MCP…/.test(pt));
  assert.ok(es.includes("brókers") || es.includes("Trading y"), es);
  assert.ok(pt.includes("corretoras") || pt.includes("Trading e"), pt);
});

test("es/pt titles keep Datos vs Dados on long market-data names", () => {
  const name = "Financial Modeling Prep MCP (official)";
  const es = toolTitle(name, "Servidor MCP", "Datos de mercado", "Servidor MCP para Datos de mercado");
  const pt = toolTitle(name, "Servidor MCP", "Dados de mercado", "Servidor MCP para Dados de mercado");
  assert.notEqual(es, pt, `${es} vs ${pt}`);
  assert.ok(es.includes("Datos"), es);
  assert.ok(pt.includes("Dados"), pt);
  assert.ok(es.includes("(official)") && pt.includes("(official)"));
});
