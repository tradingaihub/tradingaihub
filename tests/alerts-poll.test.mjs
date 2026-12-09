// Poll window, dedupe and state handling for scripts/alerts_poll.mjs (used by .github/workflows/alerts-issues.yml).
// Pure functions plus one end-to-end run with a mocked GitHub API. No network, no real topic or token.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  computeWindow, selectNew, coveredNumbers, nextState, itemKey, main,
  FALLBACK_MS, MAX_LOOKBACK_MS, GRACE_MS, POLL_NOT_BEFORE,
} from "../scripts/alerts_poll.mjs";

const REPO = "o/site";
const NOW = Date.parse("2026-12-09T12:00:00Z");
const NO_FLOOR = "2000-01-01T00:00:00Z"; // isolates the stored-time and fallback logic from the fixed floor
const iso = (ms) => new Date(ms).toISOString();
const item = (number, minutesAgo, extra = {}) => ({ number, created_at: iso(NOW - minutesAgo * 60e3), title: `t${number}`, html_url: `https://x/${number}`, user: { login: "u" }, ...extra });

test("window: stored time is used; missing, invalid or future times fall back safely", () => {
  const until = NOW - GRACE_MS;
  const stored = iso(NOW - 5 * 3600e3);
  assert.deepEqual(computeWindow({ polled_at: { [REPO]: stored } }, REPO, NOW, NO_FLOOR), { since: Date.parse(stored), until });
  assert.equal(computeWindow({}, REPO, NOW, NO_FLOOR).since, until - FALLBACK_MS); // nothing stored: 26 hours
  assert.equal(computeWindow(undefined, REPO, NOW, NO_FLOOR).since, until - FALLBACK_MS);
  assert.equal(computeWindow({ polled_at: { [REPO]: "garbage" } }, REPO, NOW, NO_FLOOR).since, until - FALLBACK_MS);
  assert.equal(computeWindow({ polled_at: { [REPO]: iso(NOW + 3600e3) } }, REPO, NOW, NO_FLOOR).since, until); // clock skew
  assert.equal(computeWindow({ polled_at: { [REPO]: iso(NOW - 30 * 86400e3) } }, REPO, NOW, NO_FLOOR).since, until - MAX_LOOKBACK_MS);
  assert.equal(FALLBACK_MS, 26 * 3600e3);
});

test("select: only items inside (since, until], oldest first, issues and PRs alike", () => {
  const { since, until } = computeWindow({ polled_at: { [REPO]: iso(NOW - 60 * 60e3) } }, REPO, NOW, NO_FLOOR);
  const items = [
    item(9, 1), // newer than the grace period: left for the next poll
    item(8, 10), item(7, 20, { pull_request: {} }), // PR, as returned for forks too
    item(6, 59), item(5, 61), // older than the stored time
  ];
  const got = selectNew(items, { repo: REPO, since, until });
  assert.deepEqual(got.map((i) => i.number), [6, 7, 8]);
});

test("select: no duplicates by number+created_at, and event-covered items are skipped", () => {
  const since = NOW - 3600e3, until = NOW - GRACE_MS;
  const items = [item(1, 30), item(2, 20), item(3, 10)];
  const seen = [itemKey(REPO, items[0])];
  assert.deepEqual(selectNew(items, { repo: REPO, since, until, seen, covered: new Set([3]) }).map((i) => i.number), [2]);
  // same number but a different created_at is a different item (e.g. a re-used number in another repo's state)
  assert.equal(selectNew([item(1, 30)], { repo: REPO, since, until, seen: [`${REPO}#1@1999-01-01T00:00:00Z`] }).length, 1);
});

test("covered: successful or still-running event runs count; failed, skipped and startup failures do not", () => {
  const run = (title, event, status, conclusion) => ({ display_title: title, event, status, conclusion });
  const got = coveredNumbers([
    run("alerts-issues 11", "issues", "completed", "success"),
    run("alerts-issues 12", "pull_request", "in_progress", null),
    run("alerts-issues 13", "pull_request", "completed", "failure"),
    run("alerts-issues 14", "pull_request", "completed", "skipped"), // fork PR: no alert from the event path
    run("alerts-issues 15", "pull_request", "completed", "startup_failure"),
    run("alerts-issues 16", "pull_request", "completed", "action_required"),
    run("alerts-issues ", "schedule", "completed", "success"),
    run("something else 17", "issues", "completed", "success"),
  ]);
  assert.deepEqual([...got].sort(), [11, 12]);
});

test("next state: advances to the window end, remembers sent items, prunes old keys", () => {
  const until = NOW - GRACE_MS;
  const a = item(1, 30), b = item(2, 20);
  const prev = { polled_at: { [REPO]: iso(NOW - 3600e3), other: "x" }, seen: [`${REPO}#99@${iso(NOW - 40 * 3600e3)}`, `${REPO}#98@${iso(NOW - 3600e3)}`] };
  const s = nextState(prev, { repos: [REPO], untilByRepo: { [REPO]: until }, selectedByRepo: { [REPO]: [a, b] } }, NOW);
  assert.equal(s.polled_at[REPO], iso(until));
  assert.equal(s.polled_at.other, "x");
  assert.deepEqual(s.seen, [`${REPO}#98@${iso(NOW - 3600e3)}`, itemKey(REPO, a), itemKey(REPO, b)]);
});

test("next state: an undelivered alert holds the stored time back so it is retried, others are not repeated", () => {
  const until = NOW - GRACE_MS;
  const a = item(1, 30), b = item(2, 20), c = item(3, 10);
  const s = nextState({}, { repos: [REPO], untilByRepo: { [REPO]: until }, selectedByRepo: { [REPO]: [a, b, c] }, failedKeys: [itemKey(REPO, b)] }, NOW);
  assert.equal(Date.parse(s.polled_at[REPO]), Date.parse(b.created_at) - 1000);
  assert.ok(s.seen.includes(itemKey(REPO, a)) && s.seen.includes(itemKey(REPO, c)) && !s.seen.includes(itemKey(REPO, b)));
  // the next poll picks up only b (a is before the window, c is remembered)
  const { since } = computeWindow(s, REPO, NOW + 15 * 60e3, NO_FLOOR);
  const again = selectNew([a, b, c], { repo: REPO, since, until: NOW, seen: s.seen });
  assert.deepEqual(again.map((i) => i.number), [2]);
});

test("end to end with a mocked API: select, then finalize; the token and topic never reach the output", async () => {
  const dir = mkdtempSync(join(tmpdir(), "poll-"));
  const env = {
    GITHUB_TOKEN: "ghs_FAKE_TEST_TOKEN", GITHUB_REPOSITORY: REPO, POLL_REPOS: `${REPO},o/awesome`, POLL_NOW: iso(NOW), POLL_NOT_BEFORE: NO_FLOOR,
    STATE_FILE: join(dir, "state", "state.json"), OUT_FILE: join(dir, "new.jsonl"), WINDOW_FILE: join(dir, "win.json"), FAILED_FILE: join(dir, "failed.txt"),
  };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), auth: opts.headers.authorization });
    const u = new URL(url);
    const json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (u.pathname === `/repos/${REPO}/issues`) return json([item(30, 5, { pull_request: {} }), item(29, 12), item(28, 40)]);
    if (u.pathname === "/repos/o/awesome/issues") return json([item(7, 8, { pull_request: {} }), item(6, 300)]);
    if (u.pathname.startsWith(`/repos/${REPO}/actions/workflows/`)) return json({ workflow_runs: [{ display_title: "alerts-issues 29", event: "issues", status: "completed", conclusion: "success" }] });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const logs = [];
  const log = console.log; console.log = (...a) => logs.push(a.join(" "));
  try {
    await main("select", env);
    const rows = readFileSync(env.OUT_FILE, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    // site: 29 is covered by an event run; awesome: both windows start 26h back, so 6 (5h old) is included
    assert.deepEqual(rows.map((r) => `${r.repo}#${r.number}`), [`${REPO}#28`, `${REPO}#30`, "o/awesome#6", "o/awesome#7"]);
    assert.equal(rows.find((r) => r.number === 30).is_pr, true);
    writeFileSync(env.FAILED_FILE, `${rows.find((r) => r.number === 28).key}\n`);
    await main("finalize", env);
  } finally {
    globalThis.fetch = realFetch; console.log = log;
  }
  const state = JSON.parse(readFileSync(env.STATE_FILE, "utf8"));
  assert.equal(Date.parse(state.polled_at[REPO]), NOW - 40 * 60e3 - 1000); // held before the undelivered item 28
  assert.equal(state.polled_at["o/awesome"], iso(NOW - GRACE_MS));
  assert.ok(!existsSync(join(dir, "state", "state.json.next")));
  assert.ok(calls.every((c) => c.auth === "Bearer ghs_FAKE_TEST_TOKEN"));
  const out = readFileSync(env.OUT_FILE, "utf8") + readFileSync(env.STATE_FILE, "utf8") + logs.join("\n");
  assert.ok(!out.includes("ghs_FAKE_TEST_TOKEN"));
});

test("floor: never looks back before POLL_NOT_BEFORE, stored or not; items before it are not selected", () => {
  const floor = Date.parse(POLL_NOT_BEFORE);
  const at = (minutesFromFloor) => iso(floor + minutesFromFloor * 60e3);
  const nowMs = floor + 60 * 60e3; // one hour after the floor
  const until = nowMs - GRACE_MS;
  assert.equal(computeWindow({}, REPO, nowMs).since, floor); // nothing stored: 26h back is before the floor
  assert.equal(computeWindow({ polled_at: { [REPO]: at(-300) } }, REPO, nowMs).since, floor); // stored before the floor
  assert.equal(computeWindow({ polled_at: { [REPO]: at(30) } }, REPO, nowMs).since, floor + 30 * 60e3); // later stored time wins
  // before the floor is reached, the window is empty
  assert.deepEqual(computeWindow({}, REPO, floor), { since: floor - GRACE_MS, until: floor - GRACE_MS });
  const items = [
    { number: 39, created_at: at(-880) }, { number: 40, created_at: at(-370) },
    { number: 97, created_at: at(-34), pull_request: {} }, { number: 98, created_at: at(-30), pull_request: {} },
    { number: 41, created_at: at(20) },
  ];
  const { since } = computeWindow({}, REPO, nowMs);
  assert.deepEqual(selectNew(items, { repo: REPO, since, until }).map((i) => i.number), [41]);
});
