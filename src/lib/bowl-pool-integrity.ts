import { assessBowlPoolIntegrity as assess, countMissingBowlTeamSlots as countMissing } from "./bowl-pool-integrity.js";

export type BowlIntegrityGame = {
  id: string;
  kickoff_at: string;
  line_lock_at?: string | null;
  order_index: number;
  status: string;
  away_team_id: string | null;
  home_team_id: string | null;
  bowl_name?: string | null;
  is_cfp?: boolean | null;
};

export type BowlIntegrityIssue = { kind: "structure" | "teams" | "line" | "lock" | "final"; message: string };

export type BowlIntegrityLine = { game_id: string };

/** Pure integrity checks shared by the readiness page and automation tests. */
export const assessBowlPoolIntegrity: (games: BowlIntegrityGame[], lines: BowlIntegrityLine[], now?: Date) => { healthy: boolean; problems: string[]; issues: BowlIntegrityIssue[]; warnings: string[]; missingLines: number; gameCount: number } = assess;
export const countMissingBowlTeamSlots: (games: BowlIntegrityGame[]) => number = countMissing;
