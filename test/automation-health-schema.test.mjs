import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const emailSchema = await readFile(new URL("../supabase/migrations/20260728005000_add_email_reminder_delivery.sql", import.meta.url), "utf8");
const pushSchema = await readFile(new URL("../supabase/migrations/20260728004000_add_push_reminder_system.sql", import.meta.url), "utf8");

// The health check counting old receipts by attempted_at runs in final-overdue.test.mjs; this pins the column it counts by.
test("both reminder receipt tables keep the delivery attempt time", () => {
  assert.match(emailSchema, /email_reminder_deliveries[\s\S]*attempted_at timestamptz/i);
  assert.match(pushSchema, /push_reminder_deliveries[\s\S]*attempted_at timestamptz/i);
});
