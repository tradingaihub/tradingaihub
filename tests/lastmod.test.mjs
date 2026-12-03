import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { toolLastmods } from "../scripts/lastmod.mjs";

const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

test("shallow clone omits tool lastmod dates instead of stamping HEAD on every tool", () => {
  const root = mkdtempSync(join(tmpdir(), "lastmod-"));
  const full = join(root, "full");
  const shallow = join(root, "shallow");
  try {
    mkdirSync(join(full, "data"), { recursive: true });
    git(full, "init", "-q");
    git(full, "config", "user.email", "dev@example.com");
    git(full, "config", "user.name", "Dev");
    const tools = [{ id: "alpha", name: "Alpha", checked_at: "2020-01-01", stars: 1 }, { id: "beta", name: "Beta", checked_at: "2020-01-01", stars: 2 }];
    writeFileSync(join(full, "data/tools.json"), JSON.stringify(tools));
    git(full, "add", "data/tools.json");
    git(full, "commit", "-q", "-m", "one");
    tools[0].name = "Alpha v2";
    writeFileSync(join(full, "data/tools.json"), JSON.stringify(tools));
    git(full, "add", "data/tools.json");
    git(full, "commit", "-q", "-m", "two");
    git(root, "clone", "--depth", "1", `file://${full}`, shallow);
    assert.equal(git(shallow, "rev-parse", "--is-shallow-repository").trim(), "true");
    const cwd = process.cwd();
    process.chdir(shallow);
    try {
      const dates = toolLastmods("2026-12-03");
      assert.deepEqual(dates, {});
    } finally {
      process.chdir(cwd);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
