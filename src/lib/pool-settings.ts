import { supabaseAdmin } from "@/lib/supabase-admin";

export { CLUBHOUSE_OPENS_AT, clubhouseOpenUnder } from "@/lib/clubhouse-opens.js";
import { clubhouseOpenUnder } from "@/lib/clubhouse-opens.js";

/** The Commissioner's override: null follows the date (src/lib/clubhouse-opens.js), true opens it now, false holds it closed after the date. */
export type ClubhouseSetting = boolean | null;

/** The stored override, or undefined when it cannot be read. */
export async function clubhouseSetting(): Promise<ClubhouseSetting | undefined> {
  try {
    const { data, error } = await supabaseAdmin.from("pool_settings").select("clubhouse_open").eq("id", true).maybeSingle();
    return error ? undefined : data?.clubhouse_open ?? null;
  } catch {
    return undefined;
  }
}

/**
 * Whether the clubhouse (the light switch in the header and /clubhouse) is open to every player: the Commissioner's override if set, else
 * whether its day has come. If the setting cannot be read it reads as closed, so a fault never opens it by accident.
 */
export async function clubhouseOpenToAll(at: Date = new Date()): Promise<boolean> {
  const setting = await clubhouseSetting();
  return setting === undefined ? false : clubhouseOpenUnder(setting, at);
}
