"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import Link from "next/link";
import { formatAdminNumber } from "@/lib/format-admin-number.js";
import { Gauge, Gauges, Line, Plate, Switch, type Tone } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type AccountCapacity = {
  id: string;
  service: string;
  metric: string;
  used: number | null;
  limit: number | null;
  unit: string;
  period: string;
  observedAt: string | null;
  detail: string;
  connection: "live" | "estimated" | "awaiting_connection" | "not_reported";
  efficiency?: {
    windowDays: number;
    providerCalls: number;
    totalCredits: number;
    scoreCalls: number;
    scoreCredits: number;
    finalizedGames: number;
    productiveScoreCalls: number;
    productiveRate: number | null;
    creditsPerFinal: number | null;
    currentSevenDayCreditsPerFinal: number | null;
    previousSevenDayCreditsPerFinal: number | null;
    trend: "improving" | "worsening" | "steady" | "insufficient";
  };
  calendarMonth?: {
    monthLabel: string;
    daysInMonth: number;
    daysElapsed: number;
    sundaysInMonth: number;
    providerCalls: number;
    creditsTracked: number;
    scoreCredits: number;
    lineLockCredits: number;
    oddsCredits: number;
    forecastCredits: number;
    forecastTotal: number;
    providerUsed: number | null;
    providerRemaining: number | null;
    providerLimit: number | null;
    reportedAt: string | null;
  };
};

type StorageTableUsage = {
  relation_name: string;
  total_bytes: number;
  table_bytes: number;
  index_bytes: number;
  estimated_rows: number;
};

const serviceAccess: Record<string, { href: string; purpose: string; signIn: string }> = {
  "odds-api": { href: "https://the-odds-api.com/", purpose: "NFL odds source", signIn: "Start with Google" },
  brevo: { href: "https://app.brevo.com/", purpose: "Reminder email delivery", signIn: "Start with Google" },
  supabase: { href: "https://supabase.com/dashboard/project/qtuycmgjiizrahfchsxe", purpose: "Database, sign-in, and scheduled automation", signIn: "Start with GitHub" },
  "vercel-cpu": { href: "https://vercel.com/tsderrick/~/usage", purpose: "Live site and deployments", signIn: "Start with GitHub" },
  "vercel-storage": { href: "https://vercel.com/tsderrick/~/usage", purpose: "Live site and deployments", signIn: "Start with GitHub" },
  sentry: { href: "https://sentry.io/", purpose: "Application error reports", signIn: "Start with GitHub" },
  uptimerobot: { href: "https://dashboard.uptimerobot.com/", purpose: "External health alerts", signIn: "Start with Google" },
};

function label(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

function megabytes(value: number) {
  return `${(value / (1024 * 1024)).toFixed(value >= 10 * 1024 * 1024 ? 1 : 2)} MB`;
}

/** The lamp: green, amber from 70% used, red from 90%; unlit when there is no reading. Always with the percentage beside it. */
const lamp = (ratio: number | null): Tone => (ratio === null ? "off" : ratio >= 0.9 ? "bad" : ratio >= 0.7 ? "warn" : "ok");

/** One account on the desk: its name (opens its own dashboard), a brass meter with the month-end pace tick, the reading, and the share used. */
function AccountLine({ account }: { account: AccountCapacity }) {
  const access = serviceAccess[account.id];
  const ratio = account.used !== null && account.limit !== null && account.limit > 0 ? Math.min(1, account.used / account.limit) : null;
  const pace = account.calendarMonth && account.calendarMonth.providerLimit ? account.calendarMonth.forecastTotal / account.calendarMonth.providerLimit : null;
  const reading = account.used === null
    ? (account.connection === "awaiting_connection" ? "Setup needed" : "No reading yet")
    : `${label(account.used)}${account.limit !== null ? ` of ${label(account.limit)}` : ""} ${account.unit}`;
  const clamp = (value: number) => Math.max(0, Math.min(100, value * 100));
  return <Line
    info={account.used === null ? `${account.detail}${access ? ` Sign in: ${access.signIn}.` : ""}` : undefined}
    right={<span className="cd-limit-pc">{ratio !== null ? `${Math.round(ratio * 100)}%` : account.used !== null ? label(account.used) : "—"}</span>}
    sub={<>
      <span aria-label={ratio !== null ? `${reading} used${pace !== null ? `; month-end forecast ${Math.round(pace * 100)}%` : ""}` : reading} className={`cd-meter is-${lamp(ratio)}`} role="img">
        <u style={{ width: `${clamp(ratio ?? 0)}%` }} />
        {pace !== null ? <s style={{ left: `${clamp(pace)}%` }} /> : null}
      </span>
      {account.metric} · {reading} · {account.period}
    </>}
    title={access ? <a className="cd-limit-name" href={access.href} rel="noreferrer" target="_blank">{account.service} <span aria-hidden="true">↗</span></a> : account.service}
    tone={lamp(ratio)}
  />;
}

/**
 * Free limits on the control desk (owner, 2026-12-02): every account the site runs on, one lamp-lit line each against its free allowance, a
 * brass meter with the month-end pace tick; then what uses the database space, the total on flip cards and the largest tables as lines. Live
 * readings use existing pool records and never make an extra Odds API request.
 */
export default function AccountCapacityPanel() {
  const [accounts, setAccounts] = useState<AccountCapacity[] | null>(null);
  const [storageTables, setStorageTables] = useState<StorageTableUsage[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetchWithSession("/api/admin/account-capacity");
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Account capacity could not be loaded.");
      setAccounts(data.accounts ?? []);
      setStorageTables(data.storageTables ?? []);
      setCheckedAt(data.checkedAt ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Account capacity could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, []);

  const tables = [...storageTables].sort((a, b) => b.total_bytes - a.total_bytes);
  const totalBytes = tables.reduce((sum, table) => sum + table.total_bytes, 0);
  const rest = tables.slice(5).reduce((sum, table) => sum + table.total_bytes, 0);
  const parts = [
    ...tables.slice(0, 5).map((table) => ({ name: table.relation_name, bytes: table.total_bytes, rows: table.estimated_rows as number | null })),
    ...(rest ? [{ name: "Everything else", bytes: rest, rows: null }] : []),
  ];
  const checked = checkedAt ? ` Checked ${dateFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(checkedAt))} ET.` : "";

  return <div className="cd-page">
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {!accounts && !error ? <p className="cd-line-right">Reading the accounts…</p> : null}
    {accounts ? <>
      <Plate
        actions={<Switch busy={loading} onClick={() => void load()}>{loading ? "Checking…" : "Refresh"}</Switch>}
        info={<>How much of each free allowance is used. The tick marks the month-end pace. A plan limit that is not known shows a live count instead of a made-up percentage.{checked} <Link className="cd-link" href="/admin/odds">Odds credits</Link> has the month in detail.</>}
        title="Free allowances"
      >
        <ul className="cd-list">{accounts.map((account) => <AccountLine account={account} key={account.id} />)}</ul>
      </Plate>
      {parts.length ? <Plate info="Read-only. Pool history is never removed by the weekly clean-up." label="What uses database space" title="Database space">
        <Gauges label="Database space">
          <Gauge label="In the largest tables" tone="ok" value={megabytes(totalBytes)} wide />
        </Gauges>
        <ul className="cd-list">{parts.map((part) => <Line
          key={part.name}
          right={megabytes(part.bytes)}
          sub={`${Math.round((part.bytes / (totalBytes || 1)) * 100)}% of the space${part.rows === null ? "" : ` · ${formatAdminNumber(part.rows)} rows`}`}
          title={part.name}
        />)}</ul>
      </Plate> : null}
    </> : null}
  </div>;
}
