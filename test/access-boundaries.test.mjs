import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function routeFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(file);
    return entry.name === "route.ts" ? [file] : [];
  }));
  return nested.flat();
}

test("every commissioner route uses the shared commissioner gate", async () => {
  const adminDirectory = path.join(root, "src", "app", "api", "admin");
  const routes = await routeFiles(adminDirectory);
  assert.ok(routes.length > 0, "expected commissioner routes");

  for (const route of routes) {
    const source = await readFile(route, "utf8");
    assert.match(source, /commissionerAccess/, `${path.relative(root, route)} must use commissionerAccess`);
    assert.match(source, /accessDenied|authorize\(/, `${path.relative(root, route)} must answer a failed result with its real status`);
  }
});

// Every scheduled route refusing to work without the automation secret, and every scheduled route and Commissioner recovery control
// running its work under the shared lease, is run in automation-route-guards.test.mjs.
