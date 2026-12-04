import { noteOperationalWarning } from "@/lib/operational-warnings";

/**
 * The longest an uptime probe waits for its own answer. UptimeRobot gives up after 30 seconds and records only "Connection Timeout",
 * which says nothing about why; a probe that stops itself first answers 503 and leaves the reason behind (owner, 2026-12-04: the
 * reminder-worker probe timed out for about seven minutes overnight and the one-hour Hobby log had nothing left to read).
 */
export const HEALTH_PROBE_LIMIT_MS = 20_000;

/** A probe slower than this still answers, but leaves a warning, so a database or provider growing slow is seen before it stalls. */
export const HEALTH_PROBE_SLOW_MS = 5_000;

export class HealthProbeTimeout extends Error {
  constructor(label: string, limitMs: number) {
    super(`${label} did not finish within ${Math.round(limitMs / 1000)} seconds.`);
    this.name = "HealthProbeTimeout";
  }
}

/**
 * Runs a probe's checks under the time limit. A check still waiting when the limit passes is abandoned (the route answers 503 from
 * its own catch); a slow but finished one answers as usual and is noted.
 */
export async function withinProbeLimit<T>(label: string, work: () => Promise<T>, { limitMs = HEALTH_PROBE_LIMIT_MS, slowMs = HEALTH_PROBE_SLOW_MS } = {}): Promise<T> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new HealthProbeTimeout(label, limitMs)), limitMs);
  });
  try {
    const result = await Promise.race([work(), limit]);
    const elapsedMs = Date.now() - started;
    if (elapsedMs >= slowMs) await noteOperationalWarning("pool_integrity", `${label} answered slowly.`, { elapsedMs });
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/** A probe that could not answer: saved under Commissioner → Automation and reported to Sentry, so the reason outlives the server log. */
export async function noteProbeFailure(label: string, error: unknown) {
  await noteOperationalWarning("pool_integrity", `${label} could not be completed.`, {
    name: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message : String(error),
  });
}
