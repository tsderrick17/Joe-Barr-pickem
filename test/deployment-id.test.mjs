import assert from "node:assert/strict";
import test from "node:test";
import { deploymentIdFor } from "../src/lib/deployment-id.js";

test("the deployment id is a short piece of the commit that Vercel accepts, and none outside Vercel", () => {
  const commit = "1599124ec21a098ffeff485c63827014602e08c6";
  assert.equal(commit.length, 40);
  const id = deploymentIdFor(commit);
  assert.ok(id && id.length <= 32, "Vercel refuses an id over 32 characters");
  assert.equal(id, "1599124ec21a");
  assert.notEqual(deploymentIdFor("2599124ec21a098ffeff485c63827014602e08c6"), id, "each commit has its own id");
  assert.equal(deploymentIdFor(undefined), undefined);
  assert.equal(deploymentIdFor(""), undefined);
  assert.equal(deploymentIdFor("  "), undefined);
});

test("a redeploy of the same commit gets an id of its own, still within Vercel's 32 characters", () => {
  const commit = "36164ff0fe16a098ffeff485c63827014602e08c6";
  const first = deploymentIdFor(commit, "dpl_7Gw5ZMBpQA8h9GF832KGp7nwbuh3");
  const again = deploymentIdFor(commit, "dpl_3kQ9xYtLmN2pR8sVw4ZaB6cD1eF0");
  assert.notEqual(first, again, "Vercel refuses an id it has already seen");
  assert.ok(first.startsWith("36164ff0fe16-") && first.length <= 32 && again.length <= 32);
  assert.match(first, /^[A-Za-z0-9-]+$/);
  assert.equal(deploymentIdFor(commit, ""), "36164ff0fe16", "no Vercel id: the commit alone, as before");
  assert.equal(deploymentIdFor(undefined, "dpl_7Gw5ZMBpQA8h9GF832KGp7nwbuh3"), undefined, "no commit: no id");
});
