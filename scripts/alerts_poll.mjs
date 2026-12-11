// Scheduled poll for new issues and pull requests (forks included) in the repos listed in POLL_REPOS.
// Used by .github/workflows/alerts-issues.yml. It only selects what is new; the workflow sends the alerts.
//
//   node scripts/alerts_poll.mjs select    reads the stored state, writes the new items as JSON lines
//   node scripts/alerts_poll.mjs finalize  writes the next state from the delivery results
//
// State lives in a small JSON file that the workflow keeps in the Actions cache (never committed):
//   { "polled_at": { "<owner/repo>": "<ISO time>" }, "seen": ["<owner/repo>#<number>@<created_at>"] }
// This script never reads or prints the alert topic; it only talks to the GitHub API with GITHUB_TOKEN.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const FALLBACK_MS = 26 * 3600 * 1000; // look back this far when no stored time is available
export const MAX_LOOKBACK_MS = 7 * 24 * 3600 * 1000; // never page further back than this
export const GRACE_MS = 2 * 60 * 1000; // newest items wait one poll, so the event-triggered run can be matched first
export const SEEN_KEEP_MS = 26 * 3600 * 1000;
const MAX_PAGES = 10;

export const itemKey = (repo, it) => `${repo}#${it.number}@${it.created_at}`;

/** Start (exclusive) and end (inclusive) of the window for one repo. */
// Fixed start time set when the stored-time poll was introduced. The poll never looks back before it,
// so items created before it are not announced again on the first run, when nothing is stored yet.
export const POLL_NOT_BEFORE = "2026-12-09T15:56:00Z";

/** Window start: the stored time, or 26 hours back when nothing is stored; never before notBefore. */
export function computeWindow(state, repo, nowMs, notBefore = POLL_NOT_BEFORE) {
  const until = nowMs - GRACE_MS;
  const stored = Date.parse(state?.polled_at?.[repo]);
  let since = Number.isFinite(stored) ? stored : until - FALLBACK_MS;
  if (since < until - MAX_LOOKBACK_MS) since = until - MAX_LOOKBACK_MS;
  const floor = Date.parse(notBefore);
  if (Number.isFinite(floor) && since < floor) since = floor;
  if (since > until) since = until; // clock skew or floor ahead of now: empty window
  return { since, until };
}

/** Items created in (since, until] that were not already alerted and were not covered by an event-triggered run. */
export function selectNew(items, { repo, since, until, seen = [], covered = new Set() }) {
  const seenSet = new Set(seen);
  return items
    .filter((it) => {
      const t = Date.parse(it.created_at);
      return Number.isFinite(t) && t > since && t <= until;
    })
    .filter((it) => !seenSet.has(itemKey(repo, it)))
    .filter((it) => !covered.has(it.number))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** Issue/PR numbers whose event-triggered alert run already went out (or is still running). */
export function coveredNumbers(runs, prefix = "alerts-issues ") {
  const out = new Set();
  for (const r of runs || []) {
    if (r.event !== "issues" && r.event !== "pull_request") continue;
    const title = String(r.display_title ?? "");
    if (!title.startsWith(prefix)) continue;
    const n = Number(title.slice(prefix.length).trim());
    if (!Number.isInteger(n) || n <= 0) continue;
    if (r.status !== "completed" || r.conclusion === "success") out.add(n);
  }
  return out;
}

/**
 * Next stored state. `selected` are the items this run chose; `failedKeys` are the ones whose alert did not go out.
 * Items that went out are remembered; the stored time stops just before the oldest failed item so it is retried.
 */
export function nextState(prev, { repos, untilByRepo, selectedByRepo, failedKeys = [] }, nowMs) {
  const failed = new Set(failedKeys);
  const polled_at = { ...(prev?.polled_at || {}) };
  let seen = (prev?.seen || []).filter((k) => {
    const t = Date.parse(k.split("@").pop());
    return Number.isFinite(t) && t >= nowMs - SEEN_KEEP_MS;
  });
  for (const repo of repos) {
    const until = untilByRepo[repo];
    const items = selectedByRepo[repo] || [];
    const failedHere = items.filter((it) => failed.has(itemKey(repo, it)));
    let stop = until;
    if (failedHere.length) {
      stop = Math.min(...failedHere.map((it) => Date.parse(it.created_at))) - 1000;
    }
    polled_at[repo] = new Date(stop).toISOString();
    for (const it of items) {
      const k = itemKey(repo, it);
      if (!failed.has(k) && !seen.includes(k)) seen.push(k);
    }
  }
  return { polled_at, seen };
}

function readState(file) {
  try {
    const s = JSON.parse(readFileSync(file, "utf8"));
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
}

async function gh(path, token) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "tradingaihub-alerts",
    },
  });
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status} for ${path.split("?")[0]}`);
  return res.json();
}

/** Workflow runs of the event-triggered alert, newest first, created since `sinceMs` minus one hour (paged). */
async function listEventRuns(repo, workflow, sinceMs, token) {
  const created = encodeURIComponent(`>=${new Date(sinceMs - 3600e3).toISOString()}`);
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await gh(`/repos/${repo}/actions/workflows/${workflow}/runs?per_page=100&page=${page}&created=${created}`, token);
    const batch = Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

/** Newest-first listing of issues and pull requests (forks included) until it reaches `sinceMs`. */
async function listItems(repo, sinceMs, token) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await gh(`/repos/${repo}/issues?state=all&sort=created&direction=desc&per_page=100&page=${page}`, token);
    all.push(...batch);
    const last = batch[batch.length - 1];
    if (batch.length < 100 || Date.parse(last.created_at) <= sinceMs) return all;
  }
  return all;
}

export async function main(mode, env = process.env) {
  const stateFile = env.STATE_FILE || ".alerts-poll/state.json";
  const repos = (env.POLL_REPOS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const eventRepo = env.GITHUB_REPOSITORY; // the repo whose own event triggers also send alerts
  const workflow = env.WORKFLOW_FILE || "alerts-issues.yml";
  const out = env.OUT_FILE || "new.jsonl";
  const nextFile = env.NEXT_STATE_FILE || stateFile;
  const winFile = env.WINDOW_FILE || "alerts-window.json";
  const now = env.POLL_NOW ? Date.parse(env.POLL_NOW) : Date.now(); // POLL_NOW is for tests only
  if (!repos.length) throw new Error("POLL_REPOS is empty");

  if (mode === "select") {
    const token = env.GITHUB_TOKEN;
    if (!token) throw new Error("GITHUB_TOKEN missing");
    const state = readState(stateFile);
    const untilByRepo = {};
    const selectedByRepo = {};
    const lines = [];
    const polledRepos = [];
    for (const repo of repos) {
      const { since, until } = computeWindow(state, repo, now, env.POLL_NOT_BEFORE || POLL_NOT_BEFORE);
      let items;
      try {
        items = await listItems(repo, since, token);
      } catch (e) {
        // One repo's API failure does not block the others; its stored time stays where it was, so nothing is missed.
        console.log(`${repo}: could not list issues and PRs (${e.message}); its stored time is left unchanged`);
        continue;
      }
      untilByRepo[repo] = until;
      polledRepos.push(repo);
      let covered = new Set();
      if (repo === eventRepo) {
        try {
          covered = coveredNumbers(await listEventRuns(repo, workflow, since, token));
        } catch (e) {
          console.log(`could not read event-triggered runs (${e.message}); not deduplicating against them`);
        }
      }
      const picked = selectNew(items, { repo, since, until, seen: state.seen, covered });
      selectedByRepo[repo] = picked;
      for (const it of picked) {
        lines.push(JSON.stringify({
          repo, key: itemKey(repo, it), number: it.number, url: it.html_url, user: it.user?.login ?? "",
          title: it.title ?? "", is_pr: Boolean(it.pull_request), created_at: it.created_at,
        }));
      }
      console.log(`${repo}: window ${new Date(since).toISOString()} .. ${new Date(until).toISOString()}, ${items.length} listed, ${picked.length} new`);
    }
    // A repo that could not be listed is left out of the window, so finalize keeps its stored time. The step still
    // succeeds when at least one repo was listed, so the later steps send and record the alerts that were selected.
    if (!polledRepos.length) throw new Error("could not list issues and PRs for any repo");
    writeFileSync(out, lines.length ? lines.join("\n") + "\n" : "");
    writeFileSync(winFile, JSON.stringify({ repos: polledRepos, untilByRepo, selectedByRepo }));
  } else if (mode === "finalize") {
    const failedFile = env.FAILED_FILE || "failed.txt";
    if (!existsSync(failedFile)) throw new Error("failed.txt is missing: the notify step did not record delivery results; poll time not stored");
    const failedKeys = readFileSync(failedFile, "utf8").split("\n").filter(Boolean);
    const win = JSON.parse(readFileSync(winFile, "utf8"));
    const next = nextState(readState(stateFile), { ...win, failedKeys }, now);
    mkdirSync(dirname(nextFile), { recursive: true });
    writeFileSync(nextFile, JSON.stringify(next));
    console.log(`state saved: ${repos.length} repos, ${failedKeys.length} alerts to retry`);
  } else {
    throw new Error("usage: alerts_poll.mjs select|finalize");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
