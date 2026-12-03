import test from "node:test";
import assert from "node:assert/strict";
import { selectRecentlyVerified } from "../src/lib/recent-verified.ts";

const still = (t) => t?.verification?.status === "verified";
const row = (id, date, kind, to, status = "verified") => ({
  id, date, kind, to, tool: { id, verification: { status } },
});

test("recentlyVerified counts only status→verified events that are still Verified", () => {
  const rows = [
    row("listed-today", "2026-11-30", "new"),
    row("released-today", "2026-11-30", "release"),
    row("world-bank-api", "2026-11-30", "status", "under_review", "verified"),
    row("razorpay-mcp", "2026-11-23", "status", "verified"),
    row("openbb", "2026-11-11", "status", "verified"),
    row("left-verified", "2026-11-11", "status", "verified", "under_review"),
  ];
  const out = selectRecentlyVerified(rows, still, 10);
  assert.deepEqual(out.map((r) => r.id), ["razorpay-mcp", "openbb"]);
  assert.ok(out.every((r) => r.kind === "status" && r.to === "verified" && still(r.tool)));
});

test("recentlyVerified keeps newest-first order", () => {
  const rows = [
    row("razorpay-mcp", "2026-11-23", "status", "verified"),
    row("firefly-iii-api", "2026-11-23", "status", "verified"),
    row("openbb", "2026-11-11", "status", "verified"),
    row("valyu-mcp", "2026-11-09", "status", "verified"),
  ];
  const out = selectRecentlyVerified(rows, still, 10);
  assert.deepEqual(out.map((r) => r.id), ["razorpay-mcp", "firefly-iii-api", "openbb", "valyu-mcp"]);
  const dates = out.map((r) => r.date);
  assert.deepEqual(dates, [...dates].sort((a, b) => b.localeCompare(a)));
});

test("recentlyVerified respects the count limit", () => {
  const rows = [
    row("razorpay-mcp", "2026-11-23", "status", "verified"),
    row("firefly-iii-api", "2026-11-23", "status", "verified"),
    row("openbb", "2026-11-11", "status", "verified"),
    row("mercury-mcp", "2026-11-11", "status", "verified"),
    row("actual-budget-mcp", "2026-11-10", "status", "verified"),
    row("valyu-mcp", "2026-11-09", "status", "verified"),
  ];
  const all = selectRecentlyVerified(rows, still, 10);
  const two = selectRecentlyVerified(rows, still, 2);
  assert.equal(all.length, 6);
  assert.equal(two.length, 2);
  assert.deepEqual(two.map((r) => r.id), all.slice(0, 2).map((r) => r.id));
  assert.equal(selectRecentlyVerified(rows, still, 0).length, 0);
});

test("recentlyVerified excludes a world-bank-api-style verified→under_review event", () => {
  const rows = [
    row("world-bank-api", "2026-11-30", "status", "under_review", "verified"),
    row("razorpay-mcp", "2026-11-23", "status", "verified"),
  ];
  const out = selectRecentlyVerified(rows, still, 10);
  assert.ok(!out.some((r) => r.id === "world-bank-api"));
  assert.deepEqual(out.map((r) => r.id), ["razorpay-mcp"]);
});
