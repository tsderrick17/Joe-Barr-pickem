"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CreditUsage, EfficiencyPoint } from "@/components/commissioner/odds-types";
import { SCORE_RETRY_MINUTES } from "@/lib/score-retry-ladder.js";
import { Gauge, Gauges, Line, Plate, State, Switch, Tape, type Tone } from "@/components/commissioner/desk-kit";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { ChoiceChips, Stepper } from "@/components/commissioner/choice-chips";
import { dateFormat } from "@/lib/date-format";

type Dashboard = {
  checkedAt: string;
  creditUsage: CreditUsage;
  ladderCoverage?: { since: string | null; runs: number };
  ladderSummary: Array<{ rung: number; windowMinutes: number; newFinals: number; pickedUp: number; percentage: number; newFinalsPercentage: number }>;
  status: "healthy" | "attention";
  periods: Array<{ id: string; displayName: string; status: string; type: string }>;
  period: { id: string; displayName: string; type: string; status: string } | null;
  metrics: { games: number; live: number; settled: number; awaitingGrade: number; gradeEligibleGames: number; gradeCompleteGames: number; pendingGradeGames: number; attention: number; activePlayers: number; lastScoreSyncAt: string | null; lastScoreSyncAgeMinutes: number | null; latestScoreSyncStatus: string; providerAllowance: number | null; pickOutcomes: { win: number; loss: number; void: number; pending: number }; survivorEntries: { active: number; eliminated: number; complete: number }; reminders: { scheduled: number; sending: number; sent: number; cancelled: number; test: number }; efficiency: { totalCredits: number; scoreCredits: number; spreadCredits: number; finalizedGames: number; creditsPerFinal: number | null; productiveRate: number | null; trend: string; history: EfficiencyPoint[]; averagesSince?: string | null }; settlementLatency: { averageMinutes: number | null; slowestMinutes: number | null; samples: number; history: Array<{ label: string; shortLabel: string; minutes: number }> }; comparison: { previousPeriod: string | null; previousAverageMinutes: number | null; deltaMinutes: number | null; history: Array<{ id: string; label: string; shortLabel: string; averageMinutes: number | null; samples: number }> }; readiness: { scheduleLoaded: boolean; linesLocked: number; lineTotal: number; nextKickoffAt: string | null; nextLineLockAt: string | null } } | null;
  games: Array<{ id: string; away: string; home: string; awayName: string; homeName: string; kickoffAt: string; finalizedAt: string | null; gradedWindow?: { rung: number; windowMinutes: number } | null; status: string; state: string; score: string | null; needsAttention: boolean; picks: { total: number; pending: number; graded: number; visible: boolean }; survivor: { total: number; pending: number } }>;
  attention: Array<{ id: string; severity: string; title: string; detail: string }>;
  audit: Array<{ id: string; action: string; entityType: string; details: Record<string, unknown>; createdAt: string }>;
  workerRuns: Array<{ jobType: string; status: string; startedAt: string; completedAt: string | null; error: string | null }>;
  cadence: { firstCheckMinutesAfterKickoff: number; cronIntervalMinutes: number; regularRetryMinutes: number[]; playoffRetryMinutes: number[]; note: string };
  scorePolls: Array<{ startedAt: string; completedAt: string | null; status: string; eligibleGames: number; completedGamesFound: number; finalScoresImported: number; newFinals: number; requestsLast: number; pollingMode: string; quotaProtected: boolean }>;
  incidents: Array<{ id: string; title: string; severity: string; detectedAt: string; lastSeenAt: string; resolvedAt: string | null }>;
  reminders: Array<{ id: string; category: string; title: string; scheduledFor: string; status: string }>;
};

type Filter = "all" | "attention" | "live" | "settled";

const stateLabels: Record<string, string> = { scheduled: "Scheduled", live: "Live", settled: "Settled", needs_review: "Needs review", stale: "Stale", held: "Held" };
const filters: Array<[Filter, string]> = [["all", "All"], ["attention", "Attention"], ["live", "Live"], ["settled", "Settled"]];
const FAST_REFRESH_MS = 60_000;
const QUIET_REFRESH_MS = 15 * 60_000;
const KICKOFF_REFRESH_WINDOW_MS = 15 * 60_000;

function refreshInterval(data: Dashboard | null) {
  if (!data) return FAST_REFRESH_MS;
  if (data.metrics?.live || data.attention.length) return FAST_REFRESH_MS;
  const now = Date.now();
  const kickoffIsNear = data.games.some((game) => {
    if (game.state !== "scheduled") return false;
    const kickoffAt = Date.parse(game.kickoffAt);
    return Number.isFinite(kickoffAt) && Math.abs(kickoffAt - now) <= KICKOFF_REFRESH_WINDOW_MS;
  });
  return kickoffIsNear ? FAST_REFRESH_MS : QUIET_REFRESH_MS;
}

function local(value: string | null) { return value ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "-"; }
function shortTime(value: string) { return dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value)); }

/** A game's details, opened under its row: each fact a line, its value at the right. */
function GameInspector({ game }: { game: Dashboard["games"][number] }) {
  const facts: Array<[string, string]> = [
    ["Score", game.score ?? "Not final"],
    ["Kickoff", local(game.kickoffAt)],
    ["Finalized", local(game.finalizedAt)],
    ...(game.finalizedAt ? [["Graded", gradedLine(game)] as [string, string]] : []),
    ["Pick'em", `${game.picks.graded}/${game.picks.total} graded · ${game.picks.pending} pending`],
    ["Survivor", `${game.survivor.total - game.survivor.pending}/${game.survivor.total} graded · ${game.survivor.pending} pending`],
  ];
  return <dl aria-label={`${game.awayName} at ${game.homeName}`} className="cd-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

/** When and in which window a finished game was graded: "3h 41m after kickoff · check 4 of 12 (10-min window)". */
function gradedLine(game: { kickoffAt: string; finalizedAt: string | null; gradedWindow?: { rung: number; windowMinutes: number } | null }) {
  const minutes = Math.max(0, Math.round((new Date(game.finalizedAt ?? game.kickoffAt).getTime() - new Date(game.kickoffAt).getTime()) / 60000));
  const elapsed = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
  return `${elapsed} after kickoff${game.gradedWindow ? ` · check ${game.gradedWindow.rung} of ${SCORE_RETRY_MINUTES.length + 1} (${game.gradedWindow.windowMinutes ? `${game.gradedWindow.windowMinutes}-min window` : "last check"})` : ""}`;
}

export default function GradingDashboard({ view = "today" }: { view?: "today" | "log" }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [periodId, setPeriodId] = useState("");
  const [selectedGameId, setSelectedGameId] = useState("");
  const [copied, setCopied] = useState(false);
  const periodIdRef = useRef("");
  const requestSequenceRef = useRef(0);
  const inFlightRequestsRef = useRef(0);

  const refresh = useCallback(async (requestedPeriodId = periodIdRef.current) => {
    const requestSequence = ++requestSequenceRef.current;
    inFlightRequestsRef.current += 1;
    setLoading(true); setError("");
    try {
      const response = await fetchWithSession(requestedPeriodId ? `/api/admin/grading-dashboard?periodId=${encodeURIComponent(requestedPeriodId)}` : "/api/admin/grading-dashboard");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The grading dashboard could not load.");
      if (requestSequence !== requestSequenceRef.current) return;
      setData(payload);
      const resolvedPeriodId = payload.period?.id ?? "";
      periodIdRef.current = resolvedPeriodId;
      setPeriodId(resolvedPeriodId);
      setSelectedGameId((current) => current && payload.games.some((game: Dashboard["games"][number]) => game.id === current) ? current : payload.games.find((game: Dashboard["games"][number]) => game.needsAttention)?.id ?? "");   // a game to review opens by itself; the rest on a tap
    } catch (reason) {
      if (requestSequence !== requestSequenceRef.current) return;
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "The grading dashboard could not load.");
    } finally {
      inFlightRequestsRef.current = Math.max(0, inFlightRequestsRef.current - 1);
      if (requestSequence === requestSequenceRef.current) setLoading(false);
    }
  }, []);
  useEffect(() => { periodIdRef.current = periodId; }, [periodId]);
  // Fetch immediately once, then adapt the polling cadence to the live workload.
  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(initial);
  }, [refresh]);
  // Live games, attention items, and nearby kickoffs stay responsive. Quiet
  // periods poll less often; hidden tabs pause and refresh immediately on return.
  const pollingInterval = refreshInterval(data);
  useEffect(() => {
    const refreshIfIdle = () => {
      if (document.visibilityState === "visible" && inFlightRequestsRef.current === 0) void refresh();
    };
    const timer = window.setInterval(refreshIfIdle, pollingInterval);
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshOnReturn); };
  }, [pollingInterval, refresh]);

  const filteredGames = useMemo(() => [...(data?.games.filter((game) => filter === "all" || (filter === "attention" ? game.needsAttention : filter === game.state)) ?? [])].sort((left, right) => { const rank = (game: Dashboard["games"][number]) => game.needsAttention ? 0 : game.state === "live" ? 1 : game.picks.pending + game.survivor.pending > 0 ? 2 : game.state === "scheduled" ? 3 : 4; return rank(left) - rank(right) || new Date(left.kickoffAt).getTime() - new Date(right.kickoffAt).getTime(); }), [data, filter]);
  const metric = data?.metrics;
  const openIncidents = data?.incidents.filter((incident) => !incident.resolvedAt) ?? [];
  const resolvedIncidents = data?.incidents.filter((incident) => incident.resolvedAt) ?? [];
  const nextMessage = data?.reminders.find((reminder) => reminder.status === "scheduled");

  async function copySnapshot() {
    if (!data || !metric) return;
    const snapshot = [`Pick'em grading snapshot · ${data.period?.displayName ?? "No period"}`, `Status: ${data.status}`, `Games: ${metric.games} · live ${metric.live} · settled ${metric.settled}`, `Pending grades: ${metric.awaitingGrade} · attention: ${metric.attention}`, `Last score sync: ${local(metric.lastScoreSyncAt)}`, `Credits/final: ${metric.efficiency.creditsPerFinal ?? "-"}`, `Checked: ${local(data.checkedAt)}`].join("\n");
    try { await navigator.clipboard.writeText(snapshot); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  }

  // The Health page's activity log, on the numbers pages' cards: the workers' last runs, what happened lately, and the incidents.
  if (view === "log") {
    const audit = data?.audit ?? [];
    // Each line its name and one short time; the full times are behind its "i" (owner, 2026-11-29: less copy up front).
    return <Plate info={data ? `${data.workerRuns.length} worker runs, ${audit.length} events and ${openIncidents.length} open incident${openIncidents.length === 1 ? "" : "s"} on record.` : undefined} label="Activity log" title="Activity log">
      {error ? <p className="cd-error" role="alert">{error}</p> : null}
      {data ? <>
        <h4 className="cd-sub">Workers</h4>
        {data.workerRuns.length ? <ul className="cd-list">{data.workerRuns.map((run, index) => <Line key={`${run.jobType}-${run.startedAt}-${index}`} right={<State tone={run.status === "success" ? "ok" : run.status === "failed" ? "bad" : "warn"}>{run.status}</State>} sub={run.completedAt ? local(run.completedAt) : run.error ?? "Still running"} info={`Started ${local(run.startedAt)}${run.completedAt ? `, finished ${local(run.completedAt)}` : ""}.${run.error ? ` ${run.error}` : ""}`} title={run.jobType.replaceAll("_", " ")} tone={run.status === "failed" ? "bad" : undefined} />)}</ul> : <p className="cd-line-right">No score or line-lock worker runs recorded.</p>}
        <h4 className="cd-sub">Lately{audit.length > 3 ? <button aria-expanded={showAllAudit} className="cd-more" onClick={() => setShowAllAudit((current) => !current)} type="button">{showAllAudit ? "Show latest 3" : `Show all ${audit.length}`}</button> : null}</h4>
        {audit.length ? <ol className="cd-list">{audit.slice(0, showAllAudit ? audit.length : 3).map((entry) => <Line key={entry.id} right={<time dateTime={entry.createdAt}>{local(entry.createdAt)}</time>} title={entry.action.replaceAll("_", " ")} />)}</ol> : <p className="cd-line-right">No recent grading events.</p>}
        <h4 className="cd-sub">Incidents</h4>
        <ul aria-label="Incident posture" className="cd-list">
          {openIncidents.length ? openIncidents.map((incident) => <Line key={incident.id} right={<State tone="bad">{incident.severity}</State>} sub={`Last seen ${local(incident.lastSeenAt)}`} info={`Detected ${local(incident.detectedAt)}, last seen ${local(incident.lastSeenAt)}.`} title={incident.title} tone="bad" />) : <Line right={<State tone="ok">Clear</State>} title="No open watchdog incidents." />}
          {resolvedIncidents.slice(0, 5).map((incident) => <Line key={incident.id} right={<State tone="off">Resolved</State>} sub={`Cleared ${local(incident.resolvedAt)}`} title={incident.title} />)}
        </ul>
        {resolvedIncidents.length > 5 ? <p className="cd-line-right">{resolvedIncidents.length} resolved incidents · the latest 5 shown</p> : null}
      </> : null}
    </Plate>;
  }

  // Game day on the control desk (owner, 2026-11-30): the week's gauges, anything to review on ticker tape, every game as a line with its state
  // (tap one for its details), and what comes next. The same reads and the same polling as before.
  const stateTone = (game: Dashboard["games"][number]): Tone => (game.needsAttention ? "bad" : game.state === "live" ? "warn" : game.state === "settled" ? "ok" : "off");
  return <>
    <Plate
      actions={<>
        <Switch disabled={!data} onClick={() => void copySnapshot()}>{copied ? "Copied" : "Copy"}</Switch>
        <Switch busy={loading} lit onClick={() => void refresh()}>{loading ? "Checking…" : "Refresh"}</Switch>
      </>}
      info={data ? `Updated ${local(data.checkedAt)}. It checks again every minute while games are live or about to kick off, every fifteen minutes when it is quiet. Copy puts a short summary on your clipboard.` : undefined}
      label="Game day"
      title="This week"
    >
      <Stepper disabled={loading} items={(data?.periods ?? []).map((item) => ({ value: item.id, label: `${item.displayName} · ${item.status}` }))} label="Period" onChange={(id) => { setPeriodId(id); void refresh(id); }} value={periodId} />
      {error ? <p className="cd-error" role="alert">{error}</p> : null}
      {data?.period && metric ? <>
        <Gauges label="The week so far">
          <Gauge label="Settled" sub={metric.live ? `${metric.live} live now` : "Final and graded"} tone={metric.live ? "warn" : "ok"} value={`${metric.settled}/${metric.games}`} />
          <Gauge label="Graded" sub={`${metric.awaitingGrade} pick${metric.awaitingGrade === 1 ? "" : "s"} pending`} tone={metric.pendingGradeGames ? "warn" : "ok"} value={`${metric.gradeCompleteGames}/${metric.gradeEligibleGames}`} />
          <Gauge label="Lines locked" sub={metric.readiness.nextLineLockAt ? `Next ${shortTime(metric.readiness.nextLineLockAt)}` : "None to come"} tone="ok" value={`${metric.readiness.linesLocked}/${metric.readiness.lineTotal}`} />
          <Gauge label="Review" sub={`Score sync ${metric.lastScoreSyncAgeMinutes === null ? "has not run" : `${metric.lastScoreSyncAgeMinutes}m ago`}`} tone={metric.attention ? "bad" : "ok"} value={String(metric.attention)} />
        </Gauges>
        {data.attention.length ? <ul aria-label="Open issues" className="cd-list cd-tapes">{data.attention.slice(0, 6).map((item) => <Tape info={item.detail} key={item.id}>{item.title}</Tape>)}</ul> : null}
      </> : loading ? <p className="cd-line-right">Loading the week…</p> : null}
    </Plate>

    {data?.period && metric ? <>
      <Plate actions={<ChoiceChips label="Show games" onChange={setFilter} options={filters.map(([value, label]) => ({ value, label }))} value={filter} />} label="Game pipeline" title="Games">
        {filteredGames.length ? <ul className="cd-list">{filteredGames.map((game) => {
          const open = selectedGameId === game.id;
          return <li className="cd-game" key={game.id}>
            <button aria-current={open ? "true" : undefined} aria-expanded={open} className="cd-game-row" onClick={() => setSelectedGameId((current) => (current === game.id ? "" : game.id))} type="button">
              <span><b>{game.away} <i>at</i> {game.home}{game.score ? <em>{game.score}</em> : null}</b><small>{shortTime(game.kickoffAt)} · {game.picks.visible ? `${game.picks.graded}/${game.picks.total} Pick'em` : "Picks private"}{game.survivor.total ? ` · ${game.survivor.total - game.survivor.pending}/${game.survivor.total} Survivor` : ""}</small></span>
              <State tone={stateTone(game)}>{game.needsAttention ? "Review" : stateLabels[game.state] ?? game.state}</State>
            </button>
            {open ? <GameInspector game={game} /> : null}
          </li>;
        })}</ul> : <p className="cd-line-right">No games match this view.</p>}
      </Plate>

      <Plate label="At a glance" title="At a glance">
        <h4 className="cd-sub">Up next</h4>
        <ul className="cd-list">
          <Line right={local(metric.readiness.nextKickoffAt)} title="Next kickoff" />
          <Line right={local(metric.readiness.nextLineLockAt)} title="Next line lock" />
          <Line right={local(metric.lastScoreSyncAt)} sub={metric.latestScoreSyncStatus} title="Last score sync" />
        </ul>
        <h4 className="cd-sub">Players</h4>
        <ul className="cd-list">
          <Line right={`${metric.pickOutcomes.win}–${metric.pickOutcomes.loss}`} sub={`${metric.pickOutcomes.pending} pending · ${metric.pickOutcomes.void} void`} title="Pick'em" />
          <Line right={metric.survivorEntries.active === 0 && metric.survivorEntries.complete > 0 ? `Over · ${metric.survivorEntries.complete} ${metric.survivorEntries.complete === 1 ? "winner" : "winners"}` : `${metric.survivorEntries.active} alive`} sub={`${metric.survivorEntries.eliminated} out · ${metric.survivorEntries.complete} complete`} title="Survivor" />
          <Line right={String(metric.activePlayers)} title="Active players" />
        </ul>
        <h4 className="cd-sub">Messages</h4>
        <ul className="cd-list">
          <Line right={nextMessage ? local(nextMessage.scheduledFor) : "None"} sub={nextMessage?.title} title="Next message" />
          <Line right={`${metric.reminders.scheduled} · ${metric.reminders.sending}`} sub="Scheduled · sending" title="Queued" tone={metric.reminders.scheduled || metric.reminders.sending ? "warn" : undefined} />
          <Line right={String(metric.reminders.sent)} sub={`${metric.reminders.cancelled} cancelled · ${metric.reminders.test} test`} title="Delivered" />
        </ul>
      </Plate>
    </> : null}
  </>;
}
