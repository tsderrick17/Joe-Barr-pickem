import assert from "node:assert/strict";
import test from "node:test";
import { formatAdminNumber } from "../src/lib/format-admin-number.js";

test("missing admin measurements never crash number formatting", () => {
  assert.equal(formatAdminNumber(undefined), "—");
  assert.equal(formatAdminNumber(null), "—");
  assert.equal(formatAdminNumber(Number.NaN), "—");
  assert.equal(formatAdminNumber(1234), "1,234");
  assert.equal(formatAdminNumber(1.25, { maximumFractionDigits: 1 }), "1.3");
});
