import assert from "node:assert/strict";
import test from "node:test";
import { releaseToLoad } from "../src/lib/app-release.js";

test("an app left open loads the live build when it comes back, once per build, and never without both builds known", () => {
  assert.equal(releaseToLoad("old", "new", null), "new");
  assert.equal(releaseToLoad("same", "same", null), null, "already the live build");
  assert.equal(releaseToLoad("old", "new", "new"), null, "already tried this build: no reload loop");
  assert.equal(releaseToLoad("old", "newer", "new"), "newer", "a later build is tried in its turn");
  assert.equal(releaseToLoad(undefined, "new", null), null, "a local or test build has no id");
  assert.equal(releaseToLoad("old", null, null), null, "an answer without the header");
});
