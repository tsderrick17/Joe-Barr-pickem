import type { GameStatus } from "@/lib/db-statuses";
// Viewer-safe JSON returned by player routes. Keep database rows and private
// pre-kickoff picks out of these contracts; route shaping owns disclosure.

export type SlateScoringPeriod = {
  id: string;
  display_name: string;
  display_order: number;
  status: "upcoming" | "active" | "complete";
  period_type: "regular" | "playoff";
  max_picks: number;
};

export type SlateGame = {
  id: string;
  kickoffAt: string;
  lineLockAt: string;
  isInternational: boolean;
  /** Where a game abroad is played ("London", "England"); null at home. */
  venueCity?: string | null;
  venueCountry?: string | null;
  awayTeam: string;
  homeTeam: string;
  awayTeamAbbreviation: string;
  homeTeamAbbreviation: string;
  favoriteTeamId: string | null;
  awayTeamId: string;
  homeTeamId: string;
  officialSpread: number | null;
  preliminarySpread: number | null;
  spreadSource: string | null;
  spreadLockedAt: string | null;
  status: GameStatus;
  awayScore: number | null;
  homeScore: number | null;
  awayResult: "win" | "loss" | null;
  homeResult: "win" | "loss" | null;
  awayPickers: string[];
  homePickers: string[];
};

/** In season, or the off-season between the graded Super Bowl and August 1 (see season-phase.ts). */
export type SeasonPhase = "in_season" | "off_season";

export type SlateResponse = {
  serverTime: string;
  games: SlateGame[];
  myPicks: Array<{ gameId: string; teamId: string }>;
  /** Extra picks the Commissioner gave the viewer for this week, on top of the week's limit (optional to use). */
  extraPicks?: number;
  pickem: { playoffEliminated: boolean; forfeit?: { available: boolean; forfeited: boolean } };
  survivor: {
    available: boolean;
    chipsVisible: boolean;
    notice: string | null;
    status: "active" | "eliminated" | "complete";
    showOnReceipt?: boolean;
    pick: { game_id: string; selected_team_id: string } | null;
    usedTeamIds: string[];
  };
  showPoolAction: boolean;
  /** How the "How it works" instructions start (src/lib/how-it-works.js). */
  howItWorks?: "open" | "folded";
  /** Sent with the bootstrap request (the first load of the page). */
  seasonPhase?: SeasonPhase;
  bootstrap?: {
    weeks: SlateScoringPeriod[];
    nextWeekAvailableAt: string | null;
  } | null;
  error?: string;
};

type StandingsPick = {
  label: string | null;
  abbreviation?: string | null;
  isHidden: boolean;
  resultMark: string;
  spread?: string | null;
  isLineLocked?: boolean;
  kickoffAt?: string | null;
};

type StandingsRow = {
  id: string;
  firstName: string;
  wins: number;
  playoffEliminated?: boolean;
  /** Forfeited the Pick'em playoffs: the score stands, and the row says so. */
  forfeited?: boolean;
  trophies?: string[];
  /** True only for the Pick'em champion(s) of the latest season that has one. */
  holdsPickemTrophy?: boolean;
  picks: StandingsPick[];
  /** How many of this week's picks are not graded yet: tied players with one still open sit higher (they still share the place). */
  openPicks?: number;
};

export type StandingsResponse = {
  seasonPhase: SeasonPhase;
  serverTime: string;
  viewerPlayerId: string;
  isCommissioner: boolean;
  isTreasurer?: boolean;
  seasonSnapshotReleased?: boolean;
  showSurvivorStandings: boolean;
  showBowlCard: boolean;
  showPoolChat: boolean;
  /** A chat message from someone else since this player last had the chat open (the clubhouse envelope). */
  newChat?: boolean;
  hidePickemEliminatedRows: boolean;
  hideSurvivorEliminatedRows: boolean;
  isPlayoff: boolean;
  week: string;
  weekStatus: "upcoming" | "active" | "complete";
  maxPicks: number;
  /** Extra picks the Commissioner gave players for this week (player id -> how many; only players who have some). Optional on top of `maxPicks`. */
  extraPicks?: Record<string, number>;
  /** The holiday skin the Pick'em Pad wears this week (see src/lib/pad-skin.js), or null for the usual pad. */
  padSkin?: "halloween" | "thanksgiving" | "christmas" | null;
  nextRevealAt: string | null;
  rows: StandingsRow[];
  survivorAvailable: boolean;
  survivorNotice: string | null;
  survivorChampionPlayerId: string | null;
  survivorComplete: boolean;
  /** When Survivor was decided (the clubhouse calls the winner out for the week after). */
  survivorCrownedAt?: string | null;
  survivorChampionName: string | null;
  /** The season shown, and every season the pool has run (newest first): the Standings offer a season list once there is more than one. */
  seasonYear?: number;
  seasons?: number[];
  survivorRows: {
    id: string;
    playerId: string;
    firstName: string;
    trophies?: string[];
    /** True only for the reigning Survivor champion(s); earlier titles stay in `trophies` (the hover text). */
    holdsSurvivorTrophy?: boolean;
    status: "active" | "eliminated" | "complete";
    requiredThisPeriod: boolean;
    pick: (StandingsPick & { abbreviation?: string | null }) | null;
    picks: Array<(StandingsPick & { abbreviation: string | null }) | null>;
  }[];
  error?: string;
};

/** Mirrors the survivor_entries status CHECK; a future state needs a UI rule. */
export function survivorEntryStatus(value: string): "active" | "eliminated" | "complete" {
  if (value === "active" || value === "eliminated" || value === "complete") return value;
  throw new Error("Survivor entry has an unsupported status.");
}
