"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { dateFormat } from "@/lib/date-format.js";
import { Gauge, Gauges, Line, Plate, State, Switch, Tool, type Tone } from "@/components/commissioner/desk-kit";

const EmailArtworkStudio = dynamic(
  () => import("@/components/email-artwork-studio").then((module) => module.EmailArtworkStudio),
  { ssr: false, loading: () => <Plate title="Email image studio"><p className="cd-line-right">Loading the studio…</p></Plate> },
);

type Reminder = { id: string; category: string; audience: string; title: string; body: string; scheduledFor: string; status: string; suppressionReason: string | null; emailDelivered: number; emailFailed: number; emailSuppressed: number };

const easternTimeZone = "America/New_York";
/** How many sent emails show before "Show all". */
const SENT_SHOWN = 5;

function easternDateTime(value: string) {
  return dateFormat("en-US", { day: "numeric", hour: "numeric", minute: "2-digit", month: "short", timeZone: easternTimeZone, weekday: "short" }).format(new Date(value));
}
const words = (value: string) => value.replaceAll("_", " ");
const statusTone = (reminder: Reminder): Tone => (reminder.status === "failed" || reminder.emailFailed > 0 ? "bad" : reminder.status === "sent" ? "ok" : reminder.status === "sending" ? "warn" : "off");

/**
 * Messages on the control desk (owner, 2026-11-30): three gauges (scheduled, delivery problems this week, not needed), the two tests to send
 * yourself, the email image studio behind one switch, then every scheduled and sent message as a line (the wording and the counts behind its
 * "i"). The same reads, cancels and tests as before.
 */
export default function ReminderAdminPage() {
  const [previewReminderId, setPreviewReminderId] = useState<string>();
  const [studioOpen, setStudioOpen] = useState(false);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [recentIssueCutoff, setRecentIssueCutoff] = useState(0);
  const [allSent, setAllSent] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const response = await fetchWithSession("/api/admin/reminders");
      const data = await response.json() as { reminders?: Reminder[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Reminder history could not be loaded.");
      setReminders(data.reminders ?? []);
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "Reminder history could not be loaded.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    window.queueMicrotask(() => {
      setRecentIssueCutoff(Date.now() - 7 * 24 * 60 * 60 * 1000);
      void load();
    });
  }, []);

  async function cancel(id: string) {
    setSaving(true); setMessage(""); setError("");
    try {
      const response = await fetchWithSession(`/api/admin/reminders/${id}`, { method: "PATCH" });
      const data = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Reminder could not be cancelled.");
      setMessage(data.message ?? "Reminder cancelled."); await load();
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "Reminder could not be cancelled.");
    } finally { setSaving(false); }
  }

  async function test(template?: "selections") {
    setSaving(true); setMessage(""); setError("");
    try {
      const response = await fetchWithSession("/api/admin/reminders/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(template ? { template } : {}),
      });
      const data = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Test reminder could not be sent.");
      setMessage(data.message ?? "Test sent."); await load();
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "Test reminder could not be sent.");
    } finally { setSaving(false); }
  }

  const scheduledCount = reminders.filter((reminder) => reminder.status === "scheduled").length;
  const attentionCount = reminders.filter((reminder) => (reminder.status === "failed" || reminder.emailFailed > 0) && new Date(reminder.scheduledFor).getTime() >= recentIssueCutoff).length;
  const suppressedCount = reminders.reduce((total, reminder) => total + reminder.emailSuppressed, 0);
  const scheduledReminders = reminders
    .filter((reminder) => reminder.status === "scheduled" || reminder.status === "sending")
    .sort((left, right) => {
      const leftTime = new Date(left.scheduledFor).getTime();
      const rightTime = new Date(right.scheduledFor).getTime();
      return (Number.isFinite(leftTime) ? leftTime : Number.POSITIVE_INFINITY) - (Number.isFinite(rightTime) ? rightTime : Number.POSITIVE_INFINITY);
    });
  const sentReminders = reminders.filter((reminder) => reminder.status !== "scheduled" && reminder.status !== "sending");

  function openEmailStudio(reminderId?: string) {
    setPreviewReminderId(reminderId);
    setStudioOpen(true);
    window.setTimeout(() => document.getElementById("email-artwork-studio")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function reminderLine(reminder: Reminder, canCancel: boolean) {
    return <Line
      info={<>{words(reminder.category)} · {words(reminder.audience)}. {reminder.body}{reminder.suppressionReason ? ` No email needed: ${reminder.suppressionReason}.` : ""} {reminder.emailDelivered} delivered · {reminder.emailFailed} failed · {reminder.emailSuppressed} suppressed.</>}
      key={reminder.id}
      right={<>
        {canCancel ? <Switch disabled={saving} label={`Cancel ${reminder.title}`} onClick={() => void cancel(reminder.id)}>Cancel</Switch> : <State tone={statusTone(reminder)}>{reminder.emailFailed > 0 && reminder.status === "sent" ? "Some failed" : words(reminder.status)}</State>}
        <button aria-label={`View email images for ${reminder.title}`} className="cd-more" onClick={() => openEmailStudio(reminder.id)} type="button">Images</button>
      </>}
      sub={`${easternDateTime(reminder.scheduledFor)}${reminder.status === "sent" ? ` · ${reminder.emailDelivered} delivered` : ""}`}
      title={reminder.title}
      tone={reminder.emailFailed > 0 || reminder.status === "failed" ? "bad" : undefined}
    />;
  }

  const sentShown = allSent ? sentReminders : sentReminders.slice(0, SENT_SHOWN);
  return <div className="cd-page">
    <Plate info="Scheduled: player messages still to go out. Delivery problems: failed sends in the past seven days. Not needed: reveal emails skipped because nobody was in the window." label="Messages at a glance" title="Messages">
      <Gauges label="Messages at a glance">
        <Gauge label="Scheduled" sub="Still to go out" tone={scheduledCount ? "warn" : "ok"} value={String(scheduledCount)} />
        <Gauge label="Delivery problems" sub="Past 7 days" tone={attentionCount ? "bad" : "ok"} value={String(attentionCount)} />
        <Gauge label="Not needed" sub="Empty reveal windows" tone="off" value={String(suppressedCount)} />
      </Gauges>
    </Plate>
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {message ? <p className="cd-note" role="status">{message}</p> : null}

    <Plate info="Both go only to your own email address, never the pool." title="Send yourself a test">
      <ul className="cd-list">
        <Tool action={<Switch busy={saving} onClick={() => void test()}>Send delivery test</Switch>} info="A short email that proves delivery works end to end." title="Delivery test" />
        <Tool action={<Switch busy={saving} lit onClick={() => void test("selections")}>Preview selections email</Switch>} info="This week's selections email, exactly as the pool would get it." title="Selections email" />
      </ul>
    </Plate>

    {studioOpen ? <EmailArtworkStudio key={previewReminderId ?? "templates"} reminderId={previewReminderId} onCloseReceipt={() => setPreviewReminderId(undefined)} onSaved={() => void load()} />
      : <Plate actions={<Switch label="Open email image studio" onClick={() => openEmailStudio()}>Open</Switch>} info="Preview, or change, an email's wording and its images before it goes out." title="Email image studio"><span id="email-artwork-studio" /></Plate>}

    <Plate info="A scheduled message can be cancelled until it starts sending." title={`Scheduled · ${scheduledReminders.length}`}>
      {loading ? <p className="cd-line-right">Loading…</p> : scheduledReminders.length ? <ul className="cd-list commissioner-email-list">{scheduledReminders.map((reminder) => reminderLine(reminder, true))}</ul> : <ul className="cd-list"><Line title="Nothing is scheduled" /></ul>}
    </Plate>

    <Plate info="Every receipt stays here for good, failed and suppressed sends included." title={`Sent · ${sentReminders.length}`}>
      {loading ? <p className="cd-line-right">Loading…</p> : sentReminders.length ? <>
        <ul className="cd-list commissioner-email-list">{sentShown.map((reminder) => reminderLine(reminder, false))}</ul>
        {sentReminders.length > SENT_SHOWN ? <button aria-expanded={allSent} className="cd-more" onClick={() => setAllSent((was) => !was)} type="button">{allSent ? `Show the latest ${SENT_SHOWN}` : `Show all ${sentReminders.length}`}</button> : null}
      </> : <ul className="cd-list"><Line title="No sent emails yet" /></ul>}
    </Plate>
  </div>;
}
