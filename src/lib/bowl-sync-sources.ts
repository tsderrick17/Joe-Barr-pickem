import { normalizeHexColor } from "@/lib/bowl-pennant.js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { providerSignal } from "@/lib/execution-context";
import { ProviderUnavailable } from "@/lib/provider-unavailable";
import type { EspnEvent } from "@/lib/bowl-pool-espn-schedule.js";
import { noteOperationalWarning } from "@/lib/operational-warnings";

// Where the Bowl sync's facts come from: ESPN's postseason list, the Odds API (when enabled), and the team rows a school is saved as.

type ProviderEvent = { id: string; commence_time: string; home_team: string; away_team: string; completed?: boolean; scores?: Array<{ name: string; score: string | number | null }>; bookmakers?: Array<{ markets?: Array<{ key: string; outcomes?: Array<{ name: string; point?: number }> }> }> };
export async function providerEvents(path: string, query: Record<string, string>) {
  // The Odds API's free plan does not include college-football markets. Keep
  // Bowl Pool automation from silently consuming paid credits; bowl lines
  // must come from the free schedule/import path or commissioner entry.
  if (path.includes("americanfootball_ncaaf") && process.env.BOWL_POOL_ODDS_API_ENABLED !== "true") return [] as ProviderEvent[];
  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey) return [] as ProviderEvent[];
  const response = await fetch(`https://api.the-odds-api.com/v4/${path}?${new URLSearchParams({ apiKey, ...query })}`, { signal: providerSignal(12_000), cache: "no-store" });
  if (!response.ok) return [] as ProviderEvent[];
  const payload = await response.json();
  return Array.isArray(payload) ? payload as ProviderEvent[] : [];
}

export function normalizedTeamName(value: string) { return value.toLowerCase().replace(/[^a-z0-9]/g, ""); }
export function joinedTeamName(value: { display_name?: string } | Array<{ display_name?: string }> | null | undefined) { return Array.isArray(value) ? value[0]?.display_name ?? "" : value?.display_name ?? ""; }

export async function teamIdFor(name: string, providerId: string, abbreviation?: string | null, colors?: { color?: string; alternateColor?: string; shortName?: string | null }) {
  const primaryColor = normalizeHexColor(colors?.color);
  const secondaryColor = normalizeHexColor(colors?.alternateColor);
  const { data: existing, error: existingError } = await supabaseAdmin.from("bowl_pool_teams").select("id, short_name, primary_color, secondary_color").eq("display_name", name).maybeSingle();
  if (existingError) throw new Error("Bowl Pool teams could not be loaded.");
  if (existing?.id) {
    // Teams saved before school colors existed pick them up on the next import.
    if ((primaryColor && primaryColor !== existing.primary_color) || (secondaryColor && secondaryColor !== existing.secondary_color)) {
      const { error: colorError } = await supabaseAdmin.from("bowl_pool_teams").update({ primary_color: primaryColor ?? existing.primary_color, secondary_color: secondaryColor ?? existing.secondary_color }).eq("id", existing.id);
      if (colorError) await noteOperationalWarning("bowl_scores", "Bowl Pool school colors could not be saved.", { teamId: existing.id });
    }
    // A team still carrying its long provider name gets the school's short name;
    // a name anyone has already edited is left alone.
    const schoolName = colors?.shortName?.trim();
    if (schoolName && existing.short_name === name && schoolName !== name) {
      const { error: nameError } = await supabaseAdmin.from("bowl_pool_teams").update({ short_name: schoolName }).eq("id", existing.id);
      if (nameError) await noteOperationalWarning("bowl_scores", "Bowl Pool school name could not be saved.", { teamId: existing.id });
    }
    return existing.id;
  }
  const { data, error } = await supabaseAdmin.from("bowl_pool_teams").upsert({ provider_team_id: providerId, display_name: name, short_name: colors?.shortName?.trim() || name, abbreviation: abbreviation ?? null, primary_color: primaryColor, secondary_color: secondaryColor }, { onConflict: "provider_team_id" }).select("id").single();
  return error || !data ? null : data.id;
}

/**
 * ESPN's postseason scoreboard for a season. When ESPN cannot be read, or answers with something unreadable, this throws ProviderUnavailable
 * (rather than returning no games) so the run is recorded as failed with the reason instead of as a success that did nothing.
 */
export async function espnPostseasonEvents(seasonYear: number, purpose: string) {
  const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?${new URLSearchParams({ limit: "500", seasontype: "3", dates: String(seasonYear) })}`, { signal: providerSignal(12_000), cache: "no-store" }).catch(() => null);
  if (!response?.ok) throw new ProviderUnavailable("ESPN", `ESPN's ${purpose} could not be read.`);
  const payload = await response.json().catch(() => null) as { events?: EspnEvent[] } | null;
  if (!payload || !Array.isArray(payload.events)) throw new ProviderUnavailable("ESPN", `ESPN's ${purpose} came back unreadable.`);
  return payload.events;
}
