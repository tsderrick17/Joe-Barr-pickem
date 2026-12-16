import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The email rules that each needed only a test or two, kept together, each run against the real code: the automatic plan
// queues only what is missing, every artwork email uses one safe image contract, PickemJB is the visible sender, the footer
// points to Notifications, and the profile shows the sender address players will actually see.
globalThis.emailRulesFixture = { database: null, player: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.emailRulesFixture.database[name](...args) });", shortCircuit: true };
    if (specifier === "@/lib/authenticated-profile-player") return { url: "data:text/javascript,export const profilePlayerAccess = async () => ({ ok: true, player: globalThis.emailRulesFixture.player });", shortCircuit: true };
    if (specifier === "@/lib/pool-settings") return { url: "data:text/javascript,export const clubhouseOpenToAll = async () => false;", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.BREVO_API_KEY = "fixture-key";
process.env.BREVO_SENDER_EMAIL = "verified@fixture.invalid";
const { ensureAutomaticEmailPlanMessages } = await import("../src/lib/automatic-email-plan.ts");
const { messageHtml, deliverEmailReminder } = await import("../src/lib/email-reminders.ts");
const profile = await import("../src/app/api/profile/route.ts");

// email-plan-insert-only
{
  const PERIOD = { id: "week-3", period_type: "regular", display_name: "Week 3" };
  const GAMES = [
    { id: "g1", away_team_id: "a", home_team_id: "b", kickoff_at: "2026-09-25T00:15:00Z", line_lock_at: "2026-09-24T12:00:00Z", is_international: false, status: "scheduled" },
    { id: "g2", away_team_id: "c", home_team_id: "d", kickoff_at: "2026-09-27T17:00:00Z", line_lock_at: "2026-09-27T12:00:00Z", is_international: false, status: "scheduled" },
    { id: "g3", away_team_id: "e", home_team_id: "f", kickoff_at: "2026-09-29T00:15:00Z", line_lock_at: "2026-09-28T12:00:00Z", is_international: false, status: "scheduled" },
  ];
  const plan = ({ existing = [], insertError = null } = {}) => {
    const database = recordingDatabase((table, calls) => {
      const has = (name) => calls.some(([call]) => call === name);
      if (table === "scoring_periods") return { data: PERIOD, error: null };
      if (table === "games") return { data: GAMES, error: null };
      if (table === "players") return { data: { id: "commissioner" }, error: null };
      if (table === "reminder_templates" || table === "teams") return { data: [], error: null };
      if (table === "push_reminders" && has("insert")) return insertError ? { data: null, error: insertError } : { data: calls.find(([call]) => call === "insert")[1][0].map((_, index) => ({ id: `new-${index}` })), error: null };
      if (table === "push_reminders" && (has("update") || has("delete"))) return { data: null, error: null };
      if (table === "push_reminders") return { data: existing, error: null };
      throw new Error(`unexpected table ${table}`);
    });
    globalThis.emailRulesFixture.database = database;
    const writes = (name) => database.queries.filter((query) => query.table === "push_reminders").flatMap((query) => query.calls.filter(([call]) => call === name).map(([, args]) => args[0]));
    return { database, writes };
  };

  test("automatic email planning inserts only the occurrences not already queued, never an upsert", async () => {
    const first = plan();
    const created = await ensureAutomaticEmailPlanMessages();
    const keys = first.writes("insert")[0].map((row) => row.automation_key);
    assert.ok(keys.length >= 3, "a week with three kickoffs plans several emails");
    assert.equal(created.created, keys.length);

    const again = plan({ existing: [{ automation_key: keys[0], status: "sent" }, { automation_key: keys[1], status: "scheduled" }] });
    const second = await ensureAutomaticEmailPlanMessages();
    assert.deepEqual(again.writes("insert")[0].map((row) => row.automation_key), keys.slice(2), "already queued or sent emails are left alone");
    assert.equal(second.created, keys.length - 2);
    assert.equal(again.writes("upsert").length + first.writes("upsert").length, 0, "the partial unique index cannot be an upsert target");

    plan({ existing: keys.map((automation_key) => ({ automation_key, status: "scheduled" })) });
    assert.deepEqual(await ensureAutomaticEmailPlanMessages(), { created: 0, reason: null }, "nothing missing, nothing inserted");
  });

  test("an insert that meets an email another run just queued is a quiet no-op", async () => {
    plan({ insertError: { code: "23505", message: "duplicate key value violates unique constraint" } });
    assert.deepEqual(await ensureAutomaticEmailPlanMessages(), { created: 0, reason: "already_queued" });
    plan({ insertError: { code: "42501", message: "permission denied" } });
    await assert.rejects(ensureAutomaticEmailPlanMessages(), /could not be queued/, "any other failure is still reported");
  });
}

// email-renderer-contract
{
  const ARTWORK = {
    bowl_line_lock: "bowl-lines", bowl_daily_recap: "bowl", weekly_recap: "summary", playoff_day_recap: "summary", weekly: "fresh",
    final_lines: "gameday", sunday_final_lines: "gameday", early_lock: "earlylock", sunday_early_reveal: "reveal", sunday_late_reveal: "reveal",
    featured_window_reveal: "reveal", playoff_public_reveal: "reveal",
  };
  const images = (html) => [...html.matchAll(/<div style="([^"]*)"><a [^>]*><img alt="[^"]*" src="([^"]*)" width="(\d+)" style="([^"]*)">/g)]
    .map(([, frame, src, width, style]) => ({ frame, src: src.replaceAll("&amp;", "&"), width: Number(width), style }));

  test("every artwork email uses one safe image contract: a versioned address per message and kind, full width up to 560 px", () => {
    for (const [category, kind] of Object.entries(ARTWORK)) {
      const found = images(messageHtml({ id: `r-${category}`, category, title: "Title", body: "Body", recap_snapshot: null }));
      assert.ok(found.length >= 1, `${category} carries its artwork`);
      const [first] = found;
      const url = new URL(first.src);
      assert.equal(url.pathname, "/api/recap-image", category);
      assert.equal(url.searchParams.get("reminder"), `r-${category}`, category);
      assert.equal(url.searchParams.get("kind"), kind, category);
      assert.equal(url.searchParams.get("v"), "5", `${category}: the version keeps a provider's cached failure from sticking`);
      assert.equal(first.width, 560, category);
      assert.match(first.frame, /max-width:560px/, category);
      assert.match(first.frame, /box-sizing:border-box/, category);
      assert.match(first.style, /width:100%/, `${category}: shrinks to a phone's width`);
    }
  });

  // Owner, 2026-12-16: the entries-left count sits under the results picture, small and grey; eliminations stay above it.
  test("the Bowl recap's entries-left line is a quiet line under the results picture", () => {
    const snapshot = { kind: "bowl_daily_recap", copy: "Al was eliminated today.", remainingNote: "11 entries remain." };
    const html = messageHtml({ id: "r-bowl", category: "bowl_daily_recap", title: "Bowl Pool recap", body: "Body", recap_snapshot: snapshot });
    const picture = html.indexOf("<img"), note = html.indexOf("11 entries remain.");
    assert.ok(html.indexOf("Al was eliminated today.") < picture && picture < note, "eliminations above, the count below the picture");
    assert.match(html.slice(html.lastIndexOf("<p", note), note), /color:#78716c;font:13px/);
    assert.doesNotMatch(messageHtml({ id: "r-bowl", category: "bowl_daily_recap", title: "T", body: "B", recap_snapshot: { kind: "bowl_daily_recap", copy: "" } }), /entries remain/, "not before two thirds of the bowls are done");
  });

  test("an email with no artwork has no image", () => {
    assert.deepEqual(images(messageHtml({ id: "r-custom", category: "custom", title: "Title", body: "Body", recap_snapshot: null })), []);
  });
}

// email-sender
{
  test("emails go out from PickemJB, and their footer points to Notifications without claiming pool membership", async () => {
    const sent = [];
    globalThis.emailRulesFixture.database = recordingDatabase((table, calls) => {
      const insert = calls.find(([name]) => name === "insert");
      if (insert) return { data: { id: "receipt-1", ...insert[1][0], status: "sending", attempt_count: 1 }, error: null };
      return { data: calls.some(([name]) => name === "update") ? { id: "receipt-1", status: "sent" } : null, error: null };
    });
    mock.method(globalThis, "fetch", async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 201, json: async () => ({ messageId: "m1" }) }; });
    for (const category of ["pick_due", "custom"]) {
      await deliverEmailReminder({ id: `r-${category}`, category, audience: "all_active", title: "Title", body: "Body", automation_key: null, recap_snapshot: null }, [{ playerId: "p1", email: "p1@fixture.invalid" }]);
    }
    mock.restoreAll();
    assert.equal(sent.length, 2);
    for (const email of sent) {
      assert.deepEqual(email.sender, { name: "PickemJB", email: "verified@fixture.invalid" });
      assert.match(email.htmlContent, /Change your choices in Notifications/);
      assert.doesNotMatch(email.htmlContent, /You received this because you are active in the Bowl Pool/);
    }
  });

  test("the profile shows the sender address players will actually see, the public one when Brevo gives one", async () => {
    globalThis.emailRulesFixture.player = { id: "p1", first_name: "Dana", is_commissioner: false, clubhouse_access: false, notification_email: "dana@fixture.invalid" };
    const read = async () => (await (await profile.GET(new Request("http://localhost/api/profile", { headers: { authorization: "Bearer fixture" } }))).json()).senderEmail;
    delete process.env.BREVO_PUBLIC_SENDER_EMAIL;
    assert.equal(await read(), "verified@fixture.invalid");
    process.env.BREVO_PUBLIC_SENDER_EMAIL = "public@fixture.invalid";
    assert.equal(await read(), "public@fixture.invalid");
    delete process.env.BREVO_PUBLIC_SENDER_EMAIL;
  });
}
