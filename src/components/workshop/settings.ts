import { type CSSProperties, type ReactNode } from "react";
import { TOSS_DEFAULTS } from "@/components/survivor-poker-chip";
import { STROKE_JITTER_DEFAULTS } from "@/lib/stroke-jitter";

/**
 * The Workshop board's settings: every knob, choice and sample value a piece can be tuned with, their live values, and what a saved copy must
 * fit. A setting changes only the Workshop; nothing here reads or writes pool data.
 */


type Knob = { key: string; label: string; min: number; max: number; step: number; unit: string; live: number };

/** Every piece on the board, in the order they are listed below. */
const PIECE_IDS = ["chip", "submit", "highlight", "pennant", "tile", "football", "stamp", "crest", "pull", "banner"];

/** The three trophy banners hang in the pool's colour (red Pick'em, blue Bowl, green Survivor), given here as oklch lightness, chroma and hue. */
export const CLOTH = {
  pickem: { title: "Pick’em banner", base: [0.42, 0.18, 25], dark: [0.26, 0.12, 25], light: [0.56, 0.2, 25] },
  bowl: { title: "Bowl Pool banner", base: [0.4, 0.14, 255], dark: [0.25, 0.1, 255], light: [0.56, 0.15, 255] },
  survivor: { title: "Survivor banner", base: [0.36, 0.1, 160], dark: [0.24, 0.07, 160], light: [0.52, 0.12, 160] },
} as const;
export type Pool = keyof typeof CLOTH;
export const POOLS = Object.keys(CLOTH) as Pool[];
const bannerKnobs = (pool: Pool): Knob[] => [
  { key: `${pool}Hue`, label: "Turn the hue", min: -180, max: 180, step: 1, unit: "deg", live: 0 },
  { key: `${pool}Light`, label: "Lighter or darker", min: -0.2, max: 0.2, step: 0.01, unit: "", live: 0 },
  { key: `${pool}Strength`, label: "Colour strength", min: 0, max: 2, step: 0.05, unit: "x", live: 1 },
];

// The live value of every knob is the one the app uses today; the board starts there.
export const KNOBS: Record<string, Knob[]> = {
  "banner-pickem": bannerKnobs("pickem"),
  "banner-bowl": bannerKnobs("bowl"),
  "banner-survivor": bannerKnobs("survivor"),
  submit: [{ key: "--receipt-attention-cycle", label: "Sheen + press every", min: 2, max: 30, step: 0.5, unit: "s", live: 12 }],
  highlight: [
    { key: "--selection-sweep-ms", label: "Sweep length", min: 150, max: 2000, step: 10, unit: "ms", live: 600 },
    { key: "--selection-sweep-delay", label: "Delay", min: 0, max: 600, step: 5, unit: "ms", live: 0 },
    { key: "jitterX", label: "Wander sideways", min: 0, max: 0.5, step: 0.005, unit: "em", live: STROKE_JITTER_DEFAULTS.x },
    { key: "jitterY", label: "Wander up/down", min: 0, max: 0.5, step: 0.005, unit: "em", live: STROKE_JITTER_DEFAULTS.y },
    { key: "jitterTurn", label: "Wander turn", min: 0, max: 5, step: 0.05, unit: "deg", live: STROKE_JITTER_DEFAULTS.turn },
  ],
  chip: [
    { key: "leanMin", label: "Axis lean min", min: 0, max: 45, step: 0.5, unit: "deg", live: TOSS_DEFAULTS.leanMin },
    { key: "leanMax", label: "Axis lean max", min: 0, max: 45, step: 0.5, unit: "deg", live: TOSS_DEFAULTS.leanMax },
    { key: "msMin", label: "Toss length min", min: 200, max: 3000, step: 10, unit: "ms", live: TOSS_DEFAULTS.msMin },
    { key: "msMax", label: "Toss length max", min: 200, max: 3000, step: 10, unit: "ms", live: TOSS_DEFAULTS.msMax },
  ],
  pennant: [{ key: "--megaphone-raise-ms", label: "Raise length", min: 150, max: 2000, step: 10, unit: "ms", live: 620 }],
  tile: [{ key: "pace", label: "Time per flip", min: 40, max: 400, step: 5, unit: "ms", live: 140 }],
  wins: [{ key: "paceWins", label: "Time per flip", min: 40, max: 400, step: 5, unit: "ms", live: 140 }],
  football: [
    { key: "--football-spin-s", label: "Time per turn", min: 0.3, max: 6, step: 0.05, unit: "s", live: 1.8 },
    { key: "--football-tilt", label: "Tilt", min: 0, max: 90, step: 1, unit: "deg", live: 45 },
    { key: "--football-wobble", label: "Wobble size", min: 0, max: 10, step: 0.1, unit: "deg", live: 0 },
    { key: "--football-wobble-s", label: "Wobble pace", min: 0.3, max: 5, step: 0.1, unit: "s", live: 0.3 },
    { key: "--football-scale", label: "Size", min: 0.5, max: 2.5, step: 0.05, unit: "x", live: 1 },
  ],
  crest: [
    { key: "--crest-rule-ms", label: "Rule draw length", min: 150, max: 3000, step: 10, unit: "ms", live: 2840 },
    { key: "--crest-rule-delay", label: "Delay", min: 0, max: 1000, step: 10, unit: "ms", live: 1000 },
  ],
};
export type Values = Record<string, number>;
const ALL_KNOBS = Object.values(KNOBS).flat();
const cssValue = (knob: Knob, value: number) => `${value}${knob.unit === "x" ? "" : knob.unit}`;
/** The CSS variables of one piece, for its stage's style. */
export const cssVars = (group: string, values: Values) => Object.fromEntries(KNOBS[group].filter((knob) => knob.key.startsWith("--")).map((knob) => [knob.key, cssValue(knob, values[knob.key])])) as CSSProperties;

export const CHIP_TEAMS: Array<[string, string]> = [
  ["ARI", "Arizona Cardinals"], ["ATL", "Atlanta Falcons"], ["BAL", "Baltimore Ravens"], ["BUF", "Buffalo Bills"], ["CAR", "Carolina Panthers"], ["CHI", "Chicago Bears"],
  ["CIN", "Cincinnati Bengals"], ["CLE", "Cleveland Browns"], ["DAL", "Dallas Cowboys"], ["DEN", "Denver Broncos"], ["DET", "Detroit Lions"], ["GB", "Green Bay Packers"],
  ["HOU", "Houston Texans"], ["IND", "Indianapolis Colts"], ["JAX", "Jacksonville Jaguars"], ["KC", "Kansas City Chiefs"], ["LV", "Las Vegas Raiders"], ["LAC", "Los Angeles Chargers"],
  ["LAR", "Los Angeles Rams"], ["MIA", "Miami Dolphins"], ["MIN", "Minnesota Vikings"], ["NE", "New England Patriots"], ["NO", "New Orleans Saints"], ["NYG", "New York Giants"],
  ["NYJ", "New York Jets"], ["PHI", "Philadelphia Eagles"], ["PIT", "Pittsburgh Steelers"], ["SEA", "Seattle Seahawks"], ["SF", "San Francisco 49ers"], ["TB", "Tampa Bay Buccaneers"],
  ["TEN", "Tennessee Titans"], ["WAS", "Washington Commanders"],
];
export const PENNANT_TEAMS = {
  ORE: { full_name: "Oregon Ducks", short_name: "Oregon", abbreviation: "ORE", primary_color: "154733", secondary_color: "fee123" },
  TROY: { full_name: "Troy Trojans", short_name: "Troy", abbreviation: "TROY", primary_color: "8a2432", secondary_color: "b1b3b3" },
  MRSH: { full_name: "Marshall Thundering Herd", short_name: "Marshall", abbreviation: "MRSH", primary_color: "00b140", secondary_color: "ffffff" },
  WKU: { full_name: "Western Kentucky Hilltoppers", short_name: "Western Kentucky", abbreviation: "WKU", primary_color: "c8102e", secondary_color: "ffffff" },
  BAMA: { full_name: "Alabama Crimson Tide", short_name: "Alabama", abbreviation: "BAMA", primary_color: "9e1b32", secondary_color: "ffffff" },
  MICH: { full_name: "Michigan Wolverines", short_name: "Michigan", abbreviation: "MICH", primary_color: "00274c", secondary_color: "ffcb05" },
  OSU: { full_name: "Ohio State Buckeyes", short_name: "Ohio State", abbreviation: "OSU", primary_color: "bb0000", secondary_color: "666666" },
  TEX: { full_name: "Texas Longhorns", short_name: "Texas", abbreviation: "TEX", primary_color: "bf5700", secondary_color: "ffffff" },
} as const;
/** The loading football has 108 frames in one turn. Paused, a frame is picked by hand; playing, it runs as it does for players. */
export const FOOTBALL_FRAMES = 108;

export const CHIP_STATES = [["available", "Available"], ["picked", "Picked"], ["official", "Official"], ["unavailable", "Unavailable"]] as const;
export const CHIP_SIZES = [["summary", "Small"], ["slate", "Slate"], ["ticket", "Ticket"]] as const;

/** How an animation eases, for the three pieces whose easing is a setting: what they do today ("live") or another curve. */
export const EASES = [["live", "Live"], ["even", "Even"], ["soft", "Soft"], ["snappy", "Snappy"], ["bouncy", "Bouncy"]] as const;
type EaseKey = (typeof EASES)[number][0];
const EASE_CURVES: Record<Exclude<EaseKey, "live">, string> = { even: "linear", soft: "ease-in-out", snappy: "cubic-bezier(.05, .9, .1, 1)", bouncy: "cubic-bezier(.34, 1.56, .64, 1)" };
const EASE_TARGETS = {
  highlight: { label: "Pick highlight", variable: "--selection-sweep-ease", live: "cubic-bezier(.18, .72, .18, 1)" },
  pennant: { label: "Bowl Pool megaphone", variable: "--megaphone-raise-ease", live: "cubic-bezier(.18, .8, .2, 1)" },
  crest: { label: "Bowl crest", variable: "--crest-rule-ease", live: "cubic-bezier(.22, .61, .36, 1)" },
} as const;
export type EaseTarget = keyof typeof EASE_TARGETS;
const easeTargets = Object.keys(EASE_TARGETS) as EaseTarget[];
export const liveEase = (): Record<EaseTarget, EaseKey> => ({ highlight: "live", pennant: "live", crest: "live" });
/** The CSS variable for a chosen easing; nothing at all while it is the live one, so the page's own curve is used. */
export const easeVars = (target: EaseTarget, settings: Settings): CSSProperties => {
  const choice = settings.ease[target];
  return choice === "live" ? {} : ({ [EASE_TARGETS[target].variable]: EASE_CURVES[choice] } as CSSProperties);
};

/** Everything the Commissioner can set on the board. Every copy of a piece shows the same settings. */
export type Settings = {
  ease: Record<EaseTarget, EaseKey>;
  banners: Record<Pool, { tag: string; name: string; years: string }>;
  /** The pool whose banner hangs on the board (one at a time). */
  bannerPool: Pool;
  /** How far the pull-to-refresh chain is pulled when it is at rest (0 to 1.3; the chain is planted from 0.5 and armed at 1). */
  pullAt: number;
  /** Showing a piece larger or smaller in its tile; only the Workshop's view, never a setting to copy. */
  zoom: Record<string, number>;
  knobs: Values;
  chip: { team: string; state: (typeof CHIP_STATES)[number][0]; size: (typeof CHIP_SIZES)[number][0]; spinning: boolean };
  stamp: { result: "win" | "loss"; variant: "ticket" | "mark"; tilted: "yes" | "no" };
  pennantTeam: keyof typeof PENNANT_TEAMS;
  strokeText: string;
  submitState: "unsaved" | "saved";
  tiles: { remaining: string; wins: string };
  /** Which split-flap counter the tile shows: the large games-left one or a player's small wins one, chosen in its settings. */
  flapStyle: "large" | "small";
  crest: { title: string; season: string; suffix: string };
  football: { paused: boolean; frame: number };
  /** Show names labels every piece; Play by itself runs the board's clock (on unless turned off). Neither is a setting to copy. */
  view: { labels: boolean; autoplay: boolean };
};

export const liveKnobs = (): Values => Object.fromEntries(ALL_KNOBS.map((knob) => [knob.key, knob.live]));
export const defaultSettings = (): Settings => ({
  knobs: liveKnobs(),
  ease: liveEase(),
  banners: {
    pickem: { tag: "Pick’em champion", name: "Tyler", years: "2025, 2023" },
    bowl: { tag: "Bowl Pool champion", name: "Connor", years: "2024" },
    survivor: { tag: "Survivor champion", name: "Gary", years: "2025, 2022" },
  },
  bannerPool: "pickem",
  pullAt: 1,
  zoom: Object.fromEntries(PIECE_IDS.map((id) => [id, 1])),
  chip: { team: "KC", state: "available", size: "ticket", spinning: false },
  stamp: { result: "win", variant: "ticket", tilted: "no" },
  pennantTeam: "ORE",
  strokeText: "Chiefs",
  submitState: "unsaved",
  tiles: { remaining: "12", wins: "7" },
  flapStyle: "large",
  crest: { title: "BOWL CARD", season: "2026", suffix: "Special" },
  football: { paused: false, frame: 1 },
  view: { labels: false, autoplay: true },
});
/** The settings changed from their live values, as the text the Commissioner copies and sends. */
export function changedSummary(settings: Settings) {
  const lines = ALL_KNOBS.filter((knob) => settings.knobs[knob.key] !== knob.live).map((knob) => `${knob.label} (${knob.key}): ${cssValue(knob, settings.knobs[knob.key])}, live ${cssValue(knob, knob.live)}`);
  for (const target of easeTargets) {
    const { label, variable, live } = EASE_TARGETS[target];
    const choice = settings.ease[target];
    if (choice !== "live") lines.push(`${label} easing (${variable}): ${EASE_CURVES[choice]}, live ${live}`);
  }
  return { count: lines.length, text: lines.length ? lines.join("\n") : "Every setting is at its live value." };
}

export type Update = (change: (current: Settings) => Settings) => void;
/** What a piece is given to draw one copy of itself: the shared settings, how many times this copy has been played, and its own name. */
type Draw = { settings: Settings; update: Update; plays: number; play: () => void; copy: string };

export type Piece = {
  id: string;
  title: string;
  note: string;
  /** Shown larger than live inside its tile so its detail is easy to see. */
  zoom?: number;
  dark?: boolean;
  /** A tap on the tile plays it; a piece with its own button (the chip) leaves this off. */
  tapToPlay?: boolean;
  /** Its knobs: one group, or the group for what it is showing now (the banner's pool, the counter's style). */
  knobGroup?: string | ((settings: Settings) => string);
  /** The piece's easing is a setting too (its choice reads and resets with the rest). */
  easeTarget?: EaseTarget;
  style?: (settings: Settings) => CSSProperties;
  draw: (draw: Draw) => ReactNode;
  controls?: (settings: Settings, update: Update) => ReactNode;
  /** Extra buttons in its settings panel (the football's play and step). */
  actions?: (settings: Settings, update: Update) => ReactNode;
};

/** What a saved copy of the settings must fit to be used (see mergeSaved). */
export const SAVED_RULES = {
  limits: {
    ...Object.fromEntries(ALL_KNOBS.map((knob) => [`knobs.${knob.key}`, [knob.min, knob.max]])),
    ...Object.fromEntries(PIECE_IDS.map((id) => [`zoom.${id}`, [0.4, 2.5]])),
    "football.frame": [1, FOOTBALL_FRAMES],
    pullAt: [0, 1.3],
  },
  choices: {
    "chip.team": CHIP_TEAMS.map(([key]) => key),
    "chip.state": CHIP_STATES.map(([key]) => key),
    "chip.size": CHIP_SIZES.map(([key]) => key),
    "stamp.result": ["win", "loss"],
    "stamp.variant": ["ticket", "mark"],
    "stamp.tilted": ["yes", "no"],
    pennantTeam: Object.keys(PENNANT_TEAMS),
    submitState: ["unsaved", "saved"],
    bannerPool: POOLS,
    flapStyle: ["large", "small"],
    ...Object.fromEntries(easeTargets.map((target) => [`ease.${target}`, EASES.map(([key]) => key)])),
  },
} as { limits: Record<string, [number, number]>; choices: Record<string, string[]> };
