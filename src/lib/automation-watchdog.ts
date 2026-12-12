import { checkAutomationHealth } from "@/lib/automation-health";
export { getWatchdogStatus } from "@/lib/watchdog-status";
import { recoverCriticalWorkerWork } from "@/lib/critical-worker-recovery";
import { getSeasonBootstrapStatus } from "@/lib/full-schedule-bootstrap";
import { runExternalConfigurationChecks, type LaunchPreflightCheck } from "@/lib/launch-preflight";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { finishSyncRun } from "@/lib/sync-run";
import { checkBowlPoolHealth } from "@/lib/bowl-pool-health";
import { recordAutomationWorkerHeartbeat } from "@/lib/critical-worker-heartbeat-recorder";
import { evaluateWatchdogSignals, isConfigurationDriftCheckDue, isCriticalReminderDue, isWatchdogRepeatNotificationDue, isWeeklyStoragePruneDue } from "@/lib/watchdog-rules";
import { noteOperationalWarning } from "@/lib/operational-warnings";
import { noteCommissioners, notifyCommissioners, type WatchdogSignal } from "@/lib/watchdog-notify";
import { weeklyNoteDue } from "@/lib/weekly-commissioner-note.js";
import { composeLimitWarning, freeLimitsDue, newWarnings } from "@/lib/free-limit-warnings.js";
import { loadAccountCapacity } from "@/lib/account-capacity";
import { sendWeeklyCommissionerNote, weeklyNoteActive } from "@/lib/weekly-commissioner-note-send";
import { checkNflDisruptions } from "@/lib/nfl-disruption-autopilot";
import { checkScoreCorrections } from "@/lib/score-correction-autopilot";
import { composeOpeningReadiness, firstLockAt, openingCheckDue, openingRunDue, openingSeason } from "@/lib/opening-readiness.js";
import { loadOpeningWeekChecklist } from "@/lib/opening-week-load";
import type { Json } from "@/lib/database.types";

type Signal = WatchdogSignal;
type AlertRow = { id: string; signal_key: string; notified_at: string | null; notification_attempted_at: string | null };
type ConfigurationRun = {
  id?: string;
  status: string;
  started_at: string;
  details?: { checks?: LaunchPreflightCheck[] } | null;
};

async function checkConfigurationDrift(now: Date, latestRun: ConfigurationRun | null) {
  if (!isConfigurationDriftCheckDue(latestRun, now)) {
    return Array.isArray(latestRun?.details?.checks) ? latestRun.details.checks : [];
  }
  const { data: run, error: runError } = await supabaseAdmin.from("sync_runs")
    .insert({ provider: "internal", job_type: "configuration_drift", status: "started", started_at: now.toISOString() })
    .select("id").single();
  if (runError || !run) throw new Error("The configuration-drift check could not be recorded.");
  try {
    const checks = await runExternalConfigurationChecks();
    const healthy = checks.every((item) => item.passed);
    const { error: completionError } = await supabaseAdmin.from("sync_runs").update({
      status: healthy ? "success" : "failed",
      completed_at: new Date().toISOString(),
      details: { checks, status: healthy ? "healthy" : "attention" },
      error_message: healthy ? null : "One or more external configuration checks need attention.",
    }).eq("id", run.id);
    if (completionError) throw new Error("The configuration-drift receipt could not be completed.");
    return checks;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Configuration drift could not be checked.";
    const checks: LaunchPreflightCheck[] = [{
      check_id: "configuration-drift-run",
      label: "Daily configuration drift check",
      passed: false,
      detail: message,
      group: "providers",
    }];
    const { error: failureError } = await supabaseAdmin.from("sync_runs").update({
      status: "failed", completed_at: new Date().toISOString(), error_message: message, details: { checks, status: "attention" },
    }).eq("id", run.id);
    if (failureError) throw new Error(`${message} The failed configuration-drift receipt could not be saved.`);
    return checks;
  }
}

export async function runAutomationWatchdog(now = new Date()) {
  const { data: run, error: runError } = await supabaseAdmin.from("sync_runs")
    .insert({ provider: "internal", job_type: "watchdog", status: "started" }).select("id").single();
  if (runError || !run) throw new Error("The watchdog run could not be recorded.");

  // The public heartbeat is a liveness contract: an authenticated, leased
  // watchdog invocation reached the database and durably recorded its run.
  // Keep that proof independent from later diagnostic work (provider checks,
  // Bowl readiness, alerts, and cleanup), which can need attention without
  // making the scheduler itself unavailable. A failure before this point still
  // fails closed because there is no fresh pulse.
  await recordAutomationWorkerHeartbeat("watchdog", "success");
  try {
    const [initialHealth, bootstrap, preflight, lastPrune, configurationRun, bowlHealth] = await Promise.all([
      checkAutomationHealth(now), getSeasonBootstrapStatus(now), supabaseAdmin.rpc("automation_preflight"),
      // The watchdog's own run record keeps the result of each cleanup (details.storagePruned), so the newest one that has it is the last cleanup.
      supabaseAdmin.from("sync_runs").select("started_at").eq("job_type", "watchdog").not("details->storagePruned", "is", null)
        .order("started_at", { ascending: false }).limit(1).maybeSingle(),
      supabaseAdmin.from("sync_runs").select("status, started_at, details")
        .eq("job_type", "configuration_drift").order("started_at", { ascending: false }).limit(1).maybeSingle(),
      checkBowlPoolHealth(),
    ]);
    if (preflight.error) throw new Error("Automation preflight could not be evaluated.");
    // If the last cleanup cannot be looked up, run it: it only deletes what is past retention, so doing it early is harmless.
    const storagePrune = isWeeklyStoragePruneDue(lastPrune.error ? null : lastPrune.data?.started_at, now)
      ? await supabaseAdmin.rpc("prune_operational_storage", { reference_time: now.toISOString() })
      : { data: null, error: null };
    if (storagePrune.error) throw new Error("The weekly operational storage cleanup could not be completed.");
    if (configurationRun.error) throw new Error("The latest configuration-drift check could not be loaded.");
    const criticalWorkerRecovery = await recoverCriticalWorkerWork(initialHealth);
    // Re-read after any attempted recovery so the incident state reflects the
    // saved worker receipt and remaining real work, never a hopeful attempt.
    const health = criticalWorkerRecovery.length ? await checkAutomationHealth(new Date()) : initialHealth;
    const configurationChecks = await checkConfigurationDrift(now, configurationRun.data as ConfigurationRun | null);
    const signals = evaluateWatchdogSignals({
      health,
      bootstrap,
      bowlHealth,
      preflightChecks: [...(preflight.data ?? []), ...configurationChecks],
      now,
    }) as Signal[];
    const { data: recentAlerts, error: alertsError } = await supabaseAdmin.from("automation_alerts")
      .select("id, signal_key, notified_at, notification_attempted_at, resolved_at")
      .order("detected_at", { ascending: false }).limit(100);
    if (alertsError) throw new Error("Open watchdog incidents could not be loaded.");
    // A failed bookkeeping write on one incident must not stop the others from
    // being opened or sent, so it is counted and reported rather than thrown.
    let bookkeepingFailures = 0;
    const activeKeys = new Set(signals.map((signal) => signal.key));
    const openAlerts = (recentAlerts ?? []).filter((alert) => !alert.resolved_at);
    const resolvedIds = (openAlerts ?? []).filter((alert) => !activeKeys.has(alert.signal_key)).map((alert) => alert.id);
    if (resolvedIds.length) {
      const { error: resolveError } = await supabaseAdmin.from("automation_alerts").update({ resolved_at: now.toISOString(), last_seen_at: now.toISOString() }).in("id", resolvedIds);
      if (resolveError) {
        bookkeepingFailures += 1;
        await noteOperationalWarning("watchdog", "Recovered watchdog incidents could not be closed.");
      }
    }
    const openByKey = new Map((openAlerts ?? []).map((alert) => [alert.signal_key, alert as AlertRow]));
    const lastNotifiedByKey = new Map<string, string>();
    for (const alert of recentAlerts ?? []) {
      if (!alert.notified_at || lastNotifiedByKey.has(alert.signal_key)) continue;
      lastNotifiedByKey.set(alert.signal_key, alert.notified_at);
    }
    let opened = 0;
    let notified = 0;
    for (const signal of signals) {
      let alert = openByKey.get(signal.key);
      const wasAlreadyOpen = Boolean(alert);
      if (!alert) {
        const { data: inserted, error } = await supabaseAdmin.from("automation_alerts").insert({
          signal_key: signal.key, severity: signal.severity, title: signal.title, detail: signal.detail,
          detected_at: now.toISOString(), last_seen_at: now.toISOString(), details: signal,
        }).select("id, signal_key, notified_at, notification_attempted_at").single();
        if (error || !inserted) throw new Error("A watchdog incident could not be recorded.");
        alert = inserted as AlertRow;
        opened += 1;
      } else {
        const { error: refreshError } = await supabaseAdmin.from("automation_alerts").update({ last_seen_at: now.toISOString(), severity: signal.severity, title: signal.title, detail: signal.detail, details: signal }).eq("id", alert.id);
        if (refreshError) {
          bookkeepingFailures += 1;
          await noteOperationalWarning("watchdog", "An open watchdog incident could not be refreshed.", { signalKey: signal.key });
        }
      }
      const repeatQuiet = !wasAlreadyOpen && !isWatchdogRepeatNotificationDue(lastNotifiedByKey.get(signal.key), now);
      const retryDue = !alert.notification_attempted_at || now.getTime() - new Date(alert.notification_attempted_at).getTime() >= 30 * 60 * 1000;
      // A critical incident still open is sent again after 1 and 3 hours (audit D3); its first send time stays as it was.
      const reminder = Boolean(alert.notified_at) && isCriticalReminderDue({ severity: signal.severity, notified_at: alert.notified_at, notification_attempted_at: alert.notification_attempted_at }, now);
      if (reminder) {
        const { error: attemptError } = await supabaseAdmin.from("automation_alerts").update({ notification_attempted_at: now.toISOString() }).eq("id", alert.id);
        if (attemptError) {
          bookkeepingFailures += 1;
          await noteOperationalWarning("watchdog", "A watchdog reminder attempt could not be recorded, so the reminder was not sent.", { signalKey: signal.key });
          continue;
        }
        try {
          await notifyCommissioners(signal, { reminder: true });
          notified += 1;
        } catch (error) {
          await noteOperationalWarning("watchdog", "A watchdog reminder could not be sent.", { signalKey: signal.key, reason: error instanceof Error ? error.message : "Alert delivery failed." });
        }
        continue;
      }
      if (!alert.notified_at && !repeatQuiet && retryDue) {
        // The attempt time is what limits alerts to one every 30 minutes. If it
        // cannot be saved, do not send: an unrecorded send would repeat on every run.
        const { error: attemptError } = await supabaseAdmin.from("automation_alerts").update({ notification_attempted_at: now.toISOString() }).eq("id", alert.id);
        if (attemptError) {
          bookkeepingFailures += 1;
          await noteOperationalWarning("watchdog", "A watchdog alert attempt could not be recorded, so the alert was not sent.", { signalKey: signal.key });
          continue;
        }
        try {
          const recipients = await notifyCommissioners(signal);
          notified += 1;
          const { error: receiptError } = await supabaseAdmin.from("automation_alerts").update({ notified_at: now.toISOString(), notification_recipients: recipients, notification_error: null }).eq("id", alert.id);
          if (receiptError) await noteOperationalWarning("watchdog", "A sent watchdog alert receipt could not be saved.", { signalKey: signal.key });
        } catch (error) {
          const { error: failureRecordError } = await supabaseAdmin.from("automation_alerts").update({ notification_error: error instanceof Error ? error.message : "Alert delivery failed." }).eq("id", alert.id);
          if (failureRecordError) await noteOperationalWarning("watchdog", "A watchdog alert delivery failure could not be saved.", { signalKey: signal.key });
        }
      }
    }
    const weeklyNote = await maybeSendWeeklyNote(run.id, now, health.providerAllowance ?? null);
    const nflDisruptions = await maybeCheckNflDisruptions(now);
    const freeLimits = await maybeWarnFreeLimits(run.id, now, weeklyNote);
    const openingReadiness = await maybeRunOpeningReadiness(run.id, now, { ...(weeklyNote ? { weeklyNote } : {}), ...(freeLimits ? { freeLimits } : {}) });
    const details = {
      ...(openingReadiness ? { openingReadiness } : {}),
      ...(freeLimits ? { freeLimits } : {}),
      ...(weeklyNote ? { weeklyNote } : {}),
      ...(nflDisruptions ? { nflDisruptions } : {}),
      signals: signals.length,
      opened,
      resolved: resolvedIds.length,
      notified,
      bookkeepingFailures,
      criticalWorkerRecovery,
      configurationChecks: configurationChecks.length,
      storagePruned: storagePrune.data ?? undefined,
    };
    await finishSyncRun(run.id, { status: "success", completed_at: new Date().toISOString(), details });
    return details;
  } catch (error) {
    const message = error instanceof Error ? error.message : "The watchdog failed.";
    await finishSyncRun(run.id, { status: "failed", completed_at: new Date().toISOString(), error_message: message });
    throw error;
  }
}

/**
 * The Commissioner's Tuesday note (autopilot, owner 2026-11-29), sent from the watchdog's own run: due once each Tuesday from 7:30 AM Eastern
 * while the season or the Bowl Pool is on. The send is written to this run's record before it goes out, so a run that stops halfway can never
 * send it twice; a note that cannot be sent is a warning, and the next one comes the following Tuesday. It never stops the watchdog.
 */
async function maybeSendWeeklyNote(runId: string, now: Date, creditsLeft: number | null) {
  try {
    const last = await supabaseAdmin.from("sync_runs").select("details").eq("job_type", "watchdog").not("details->weeklyNote", "is", null)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return null;
    const lastSentAt = (last.data?.details as { weeklyNote?: { sentAt?: string } } | null)?.weeklyNote?.sentAt;
    if (!weeklyNoteDue({ now, lastSentAt, active: true }) || !(await weeklyNoteActive(now))) return null;
    const attempt = { sentAt: now.toISOString() };
    const { error: markError } = await supabaseAdmin.from("sync_runs").update({ details: { weeklyNote: attempt } }).eq("id", runId);
    if (markError) return null;   // not recorded, so not sent: the next run tries again
    try {
      return { ...attempt, ...(await sendWeeklyCommissionerNote(now, creditsLeft)) };
    } catch (error) {
      await noteOperationalWarning("watchdog", "The Commissioner's weekly note could not be sent.", { reason: error instanceof Error ? error.message : String(error) });
      return { ...attempt, failed: true };
    }
  } catch {
    return null;
  }
}

/**
 * Autopilot 4 (owner, 2026-12-02): the free limits read every six hours, and the Commissioner warned once a month about any account past 80%,
 * with the figures. The month's warned accounts are kept on the watchdog run (details.freeLimits.warned) and written before the warning goes out,
 * so a run that stops halfway never sends it twice. A failed read or send is a warning and never stops the watchdog.
 */
async function maybeWarnFreeLimits(runId: string, now: Date, weeklyNote: Awaited<ReturnType<typeof maybeSendWeeklyNote>>) {
  let previous: { checkedAt?: string; warned?: string[] } | undefined;
  try {
    const last = await supabaseAdmin.from("sync_runs").select("details").eq("job_type", "watchdog").not("details->freeLimits", "is", null)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return null;
    previous = (last.data?.details as { freeLimits?: { checkedAt?: string; warned?: string[] } } | null)?.freeLimits;
    if (!freeLimitsDue(previous?.checkedAt, now)) return null;
    const accounts = await loadAccountCapacity(now);
    const { fresh, keys } = newWarnings(accounts, previous?.warned ?? [], now);
    const record: { checkedAt: string; warned: string[]; sent?: string[] } = { checkedAt: now.toISOString(), warned: keys };
    if (fresh.length) record.sent = fresh.map((account) => account.id);
    if (!fresh.length) return record;
    const { error: markError } = await supabaseAdmin.from("sync_runs").update({ details: { ...(weeklyNote ? { weeklyNote } : {}), freeLimits: record } }).eq("id", runId);
    if (markError) return null;   // not recorded, so not sent: the next run tries again
    try {
      await noteCommissioners({ ...composeLimitWarning(fresh), kind: "limits" });
    } catch (error) {
      await noteOperationalWarning("watchdog", "The free-limit warning could not be sent.", { reason: error instanceof Error ? error.message : String(error) });
      return { ...record, failed: true };
    }
    return record;
  } catch (error) {
    await noteOperationalWarning("watchdog", "The free limits could not be read.", { reason: error instanceof Error ? error.message : String(error) });
    return { checkedAt: now.toISOString(), warned: previous?.warned ?? [], failed: true };   // the month's warnings are kept, so none is sent twice
  }
}

type OpeningRecord = { checkedAt: string; season?: number; sent?: string[]; status?: string; firstLock?: string | null; failed?: boolean };

/**
 * Autopilot 3 (owner, 2026-12-02): the opening-week checklist (season readiness and the live launch preflight folded in) runs by itself a week
 * before Week 1's first line lock and sends the Commissioner one result; when that found something to fix, it runs once more a day before the
 * lock. Looked at every six hours in August and September only. What was sent is kept on the watchdog run (details.openingReadiness) and written
 * before the note goes out, so a run that stops halfway never sends it twice. A failed read or send is a warning and never stops the watchdog.
 */
async function maybeRunOpeningReadiness(runId: string, now: Date, carried: { [key: string]: Json | undefined }) {
  if (!openingSeason(now)) return null;
  let previous: OpeningRecord | undefined;
  try {
    const last = await supabaseAdmin.from("sync_runs").select("details").eq("job_type", "watchdog").not("details->openingReadiness", "is", null)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return null;
    previous = (last.data?.details as { openingReadiness?: OpeningRecord } | null)?.openingReadiness;
    if (!openingCheckDue(previous?.checkedAt, now)) return null;
    const checklist = await loadOpeningWeekChecklist();
    const firstLock = firstLockAt(checklist.periods, checklist.games);
    const sameSeason = previous?.season === checklist.season ? previous : undefined;
    const due = openingRunDue({ firstLock, now, season: checklist.season, previous: sameSeason });
    const record: OpeningRecord = { checkedAt: now.toISOString(), season: checklist.season, sent: sameSeason?.sent ?? [], status: sameSeason?.status, firstLock: firstLock?.toISOString() ?? null };
    if (!due || !firstLock) return record;
    record.sent = [...(record.sent ?? []), due];
    record.status = checklist.status;
    const { error: markError } = await supabaseAdmin.from("sync_runs").update({ details: { ...carried, openingReadiness: record } }).eq("id", runId);
    if (markError) return null;   // not recorded, so not sent: the next run tries again
    try {
      await noteCommissioners({ ...composeOpeningReadiness(checklist, firstLock, { followUp: due === "follow-up", automationAvailable: checklist.automationAvailable }), kind: "readiness" });
    } catch (error) {
      await noteOperationalWarning("watchdog", "The Week 1 readiness note could not be sent.", { reason: error instanceof Error ? error.message : String(error) });
      return { ...record, failed: true };
    }
    return record;
  } catch (error) {
    await noteOperationalWarning("watchdog", "The Week 1 readiness checks could not be run.", { reason: error instanceof Error ? error.message : String(error) });
    return { ...(previous ?? {}), checkedAt: now.toISOString(), failed: true };   // what was sent is kept, so nothing is sent twice
  }
}

/**
 * Autopilot 2: ESPN's word on postponed, cancelled and rescheduled NFL games, read every 30 minutes (the watchdog runs every fifteen; reading ESPN
 * on every run would cost the server for nothing). The time of the last read is kept on the watchdog run (details.nflDisruptions.checkedAt).
 * A failed read is a warning and never stops the watchdog.
 */
async function maybeCheckNflDisruptions(now: Date) {
  try {
    const last = await supabaseAdmin.from("sync_runs").select("details").eq("job_type", "watchdog").not("details->nflDisruptions", "is", null)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    const checkedAt = (last.data?.details as { nflDisruptions?: { checkedAt?: string } } | null)?.nflDisruptions?.checkedAt;
    if (last.error || (checkedAt && now.getTime() - Date.parse(checkedAt) < 30 * 60 * 1000)) return null;
    const result = await checkNflDisruptions(now);
    // Autopilot 5: the same 30-minute look compares the last few days' finals with ESPN's; a failure there never hides the disruptions.
    const corrections = await checkScoreCorrections(now).catch(async (error) => {
      await noteOperationalWarning("watchdog", "ESPN's finals could not be compared with the saved ones.", { reason: error instanceof Error ? error.message : String(error) });
      return { failed: true };
    });
    return { checkedAt: now.toISOString(), ...result, corrections };
  } catch (error) {
    await noteOperationalWarning("watchdog", "ESPN could not be read for postponed or cancelled NFL games.", { reason: error instanceof Error ? error.message : String(error) });
    return { checkedAt: now.toISOString(), failed: true };
  }
}
