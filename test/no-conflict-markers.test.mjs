import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

// 2026-12-05 a merge helper left Git's conflict markers in docs/DECISION_LOG.md and nothing noticed. No committed text file may hold them.
const TEXT = /\.(?:md|mjs|js|ts|tsx|css|json|sql|ya?ml|html|txt)$/;
const MARKER = /^(?:<{7} |>{7} |={7}$)/m;

test("no committed file holds an unresolved merge conflict", () => {
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter((file) => TEXT.test(file) && !file.endsWith(".snap"));
  const broken = files.filter((file) => { try { return MARKER.test(readFileSync(file, "utf8")); } catch { return false; } });
  assert.deepEqual(broken, []);
});
