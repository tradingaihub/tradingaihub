// Guards .github/workflows/alerts-issues.yml: every poll step that runs scripts/alerts_poll.mjs
// (select and finalize), and any step that reads POLL_REPOS, must receive POLL_REPOS from the
// job-level or step-level env. Also checks that a missing repo list fails loudly.
// ALERTS_WORKFLOW_FILE can point at another copy of the workflow file (for example one from an older commit).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { main } from "../scripts/alerts_poll.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const workflowFile = () => process.env.ALERTS_WORKFLOW_FILE || join(root, ".github/workflows/alerts-issues.yml");

const hasRepos = (env) => env && typeof env === "object" && String(env.POLL_REPOS ?? "").trim() !== "";

/** Steps of the poll job that need the repo list, with whether they get POLL_REPOS. */
export function pollStepsNeedingRepos(text) {
  const doc = parse(text);
  const job = doc?.jobs?.poll;
  assert.ok(job, "poll job is missing from the workflow");
  const out = [];
  for (const step of job.steps || []) {
    const run = typeof step.run === "string" ? step.run : "";
    const runsPoll = /scripts\/alerts_poll\.mjs\b/.test(run);
    const readsRepos = /\bPOLL_REPOS\b/.test(run) || Object.values(step.env || {}).some((v) => /\bPOLL_REPOS\b/.test(String(v)));
    if (!runsPoll && !readsRepos) continue;
    const mode = (run.match(/alerts_poll\.mjs\s+(select|finalize)/) || [])[1];
    out.push({ name: step.name || run.trim(), mode, runsPoll, getsRepos: hasRepos(step.env) || hasRepos(job.env) });
  }
  return out;
}

test("every poll step that runs alerts_poll.mjs or reads POLL_REPOS gets the repo list", () => {
  const steps = pollStepsNeedingRepos(readFileSync(workflowFile(), "utf8"));
  const modes = steps.filter((s) => s.runsPoll).map((s) => s.mode);
  assert.ok(modes.includes("select"), "poll job has no step running alerts_poll.mjs select");
  assert.ok(modes.includes("finalize"), "poll job has no step running alerts_poll.mjs finalize");
  const missing = steps.filter((s) => !s.getsRepos).map((s) => s.name);
  assert.deepEqual(missing, [], `steps without POLL_REPOS in job-level or step-level env: ${missing.join(", ")}`);
});

test("finalize fails loudly when POLL_REPOS is missing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "alerts-workflow-"));
  try {
    const env = { STATE_FILE: join(dir, "state.json"), FAILED_FILE: join(dir, "failed.txt"), WINDOW_FILE: join(dir, "alerts-window.json") };
    await assert.rejects(() => main("finalize", env), /POLL_REPOS is empty/);
    await assert.rejects(() => main("finalize", { ...env, POLL_REPOS: " , " }), /POLL_REPOS is empty/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
