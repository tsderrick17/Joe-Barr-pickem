import { ImageResponse } from "next/og";
import sharp from "sharp";
import type { CSSProperties, ReactNode } from "react";
import type { PlayoffDayRecapSnapshot, WeeklyRecapSnapshot } from "./weekly-recap";
import type { EarlyLockSnapshot, FreshSlateSnapshot, GameDaySlateSnapshot } from "./slate-snapshots";
import type { FeaturedWindowRevealSnapshot, PlayoffPublicRevealSnapshot, SundayRevealSnapshot } from "./reveal-snapshots";
import type { BowlDailyRecapSnapshot, BowlLineLockSnapshot } from "./bowl-pool-recap";
import { onlyPublicPickRows } from "./pool-action-visibility.js";
import { slateImagePresentation } from "./slate-image-order";
import { emailArtworkOptions, type EmailArtworkOptions } from "./email-artwork-options";

export type EmailArtworkSnapshot = WeeklyRecapSnapshot | PlayoffDayRecapSnapshot | SundayRevealSnapshot | PlayoffPublicRevealSnapshot | FeaturedWindowRevealSnapshot | FreshSlateSnapshot | GameDaySlateSnapshot | EarlyLockSnapshot | BowlDailyRecapSnapshot | BowlLineLockSnapshot;
const INK = "#171719";
const PAPER = "#fffdf8";
const TEAL = "#008c82";
const MUTED = "#596579";
const RULE = "#c8d8e3";
const BOWL_PAPER = "#f7fcf9";
const BOWL_ALT = "#eaf6ef";
const BOWL_TEAL = "#0f766e";
const BOWL_RULE = "#c7ddd4";
const WIDTH = 760;
const FIRST_CANVAS_HEIGHT = 1200;
const MAX_CANVAS_HEIGHT = 32_000;
// Flat colors and text compress to a 256-color palette with no visible change,
// about two thirds smaller, so email images load faster on a phone connection.
const ARTWORK_PNG_OPTIONS = { palette: true, quality: 90, effort: 7, compressionLevel: 9 } as const;
const column: CSSProperties = { display: "flex", flexDirection: "column", flexShrink: 0 };
const row: CSSProperties = { display: "flex", alignItems: "center", flexShrink: 0 };
type PublicRow = { playerId?: string; name: string; wins: number; picks: string[]; rank?: string };

function compactSlateDay(value: string) {
  const parts = value.replace(",", "").split(" ");
  if (parts.length !== 3) return value;
  const [weekday, month, day] = parts;
  return weekday.slice(0, 3) + ", " + month.slice(0, 3) + " " + day;
}

function safePublicRows(value: unknown): PublicRow[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === "object").map((item) => ({ playerId: typeof item.playerId === "string" ? item.playerId : undefined, name: String(item.name ?? ""), wins: Number(item.wins) || 0, rank: typeof item.rank === "string" ? item.rank : undefined, picks: Array.isArray(item.picks) ? item.picks.filter((pick: unknown): pick is string => typeof pick === "string") : [] }));
}

function Card({ title, subtitle, children, note, tone }: { title: string; subtitle: string; children: ReactNode; note?: string; tone?: "bowl" }) {
  const isBowl = tone === "bowl" || title === "NCAA Bowl Pool";
  return <div style={{ ...column, background: isBowl ? BOWL_PAPER : PAPER, color: INK, width: WIDTH, padding: 24, fontFamily: "sans-serif", fontSize: 24 }}>
    <div style={{ ...column, borderBottom: `3px solid ${isBowl ? BOWL_TEAL : INK}`, paddingBottom: 12 }}>
      <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>{title}</span>
      <span style={{ color: TEAL, fontSize: 20, marginTop: 4 }}>{subtitle}</span>
    </div>
    {children}
    {note ? <div style={{ ...row, color: MUTED, borderTop: `2px solid ${INK}`, fontSize: 18, lineHeight: 1.35, paddingTop: 12, marginTop: 12 }}>{note}</div> : null}
  </div>;
}

/** The side that covered (owner, 2026-12-16, as on the clubhouse Bowl ticket): a white brush-stroke check in a filled green circle. */
function CoveredCheck() {
  return <svg height={20} style={{ marginLeft: 8, flexShrink: 0 }} viewBox="0 0 20 20" width={20}>
    <circle cx="10" cy="10" fill="#22a05a" r="10" />
    <path d="M4.9 9.8Q6.6 10.6 8.3 12.4Q11 8 15.3 5.2Q15.7 5 15.5 5.5Q11.9 9.4 9.4 14.4Q8.8 15.4 8 14.6Q6.6 12.6 4.6 10.5Q4.4 10 4.9 9.8Z" fill="#ffffff" />
  </svg>;
}

/** Which side covered a final bowl against its locked line ("-3.5", or "PK"); a push is neither. */
function bowlCoverer(game: { line: string; favoriteScore: number | null; underdogScore: number | null }) {
  const spread = game.line === "PK" ? 0 : Math.abs(Number.parseFloat(game.line));
  if (!Number.isFinite(spread) || game.favoriteScore === null || game.underdogScore === null) return null;
  const margin = game.favoriteScore - game.underdogScore;
  return margin > spread ? "favorite" : margin < spread ? "underdog" : null;
}

function PickChips({ picks, alignTwo }: { picks: string[]; alignTwo: boolean }) {
  const wrapColumns = picks.length >= 6 ? 3 : picks.length >= 4 ? 2 : picks.length;
  const chip = (pick: string, index: number) => {
    const won = /(?:^| )W$/.test(pick);
    const lost = /(?:^| )L$/.test(pick) || /NO PICK.*LOSS/.test(pick);
    return <span key={index} style={{ display: "flex", background: won ? "#e2f1e8" : lost ? "#f8e8e4" : "#eef0f3", color: won ? "#076449" : lost ? "#9d302a" : INK, borderRadius: 4, padding: "5px 8px", fontSize: 22 }}>{pick}</span>;
  };
  if (!picks.length) return <div style={{ ...row, flex: 1, padding: "8px 0" }}><span style={{ color: MUTED, fontSize: 20 }}>No selections</span></div>;
  if (alignTwo && picks.length === 2) return <div style={{ ...row, flex: 1, minWidth: 0, padding: "8px 0" }}>{picks.map((pick, index) => <span key={index} style={{ display: "flex", flex: "1 1 0%", minWidth: 0, paddingRight: index === 0 ? 6 : 0, overflow: "hidden" }}>{chip(pick, index)}</span>)}</div>;
  if (picks.length === 1) return <div style={{ ...row, flex: 1, padding: "8px 0" }}>{chip(picks[0], 0)}</div>;
  const rows = Array.from({ length: Math.ceil(picks.length / wrapColumns) }, (_, rowIndex) => picks.slice(rowIndex * wrapColumns, (rowIndex + 1) * wrapColumns));
  return <div style={{ ...column, flex: 1, width: "100%", minWidth: 0, padding: "8px 0", flexWrap: "wrap" }}>{rows.map((pickRow, rowIndex) => <div key={rowIndex} style={{ ...row, width: "100%", minWidth: 0, marginBottom: rowIndex < rows.length - 1 ? 6 : 0 }}>{pickRow.map((pick, columnIndex) => <span key={columnIndex} style={{ display: "flex", flex: "1 1 0%", minWidth: 0, paddingRight: columnIndex < wrapColumns - 1 ? 6 : 0 }}>{chip(pick, rowIndex * wrapColumns + columnIndex)}</span>)}</div>)}</div>;
}

function PickemTable({ standings, selections, recap, minHeight, tone }: { standings: PublicRow[]; selections: PublicRow[]; recap: boolean; minHeight: number; tone?: "bowl" }) {
  const isBowl = tone === "bowl";
  const identity = (item: PublicRow) => item.playerId ?? item.name;
  const picksByPlayer = new Map(selections.map((item) => [identity(item), item]));
  // Keep everyone in the standings, including players with no selections.
  const rows = [...standings, ...selections.filter((item) => !standings.some((standing) => identity(standing) === identity(item)))].sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
  const alignTwoPicks = Math.max(0, ...rows.map((item) => (picksByPlayer.get(identity(item))?.picks ?? item.picks).length)) === 2;
  return <div style={column}>
    <div style={{ ...row, color: MUTED, fontSize: 16, fontWeight: 700, padding: "12px 0 8px", borderBottom: `1px solid ${INK}` }}>
      <span style={{ width: 52 }}>RK</span><span style={{ width: 168 }}>PLAYER</span><span style={{ width: 68 }}>TOTAL</span>{recap ? <span style={{ width: 64 }}>+WINS</span> : null}<span style={{ flex: 1 }}>SELECTIONS</span>
    </div>
    {rows.map((standing, index) => {
      const selection = picksByPlayer.get(identity(standing));
      // The rank saved with the receipt is the player's place in the whole pool; without one (an older receipt, a recap that
      // lists everyone) it is their place in the rows shown, with a T when someone else has the same total.
      const rank = standing.rank ?? `${rows.some((item) => item !== standing && item.wins === standing.wins) ? "T" : ""}${rows.findIndex((item) => item.wins === standing.wins) + 1}`;
      return <div key={`${standing.name}-${index}`} style={{ ...row, minHeight, borderBottom: `1px solid ${isBowl ? BOWL_RULE : RULE}`, background: index % 2 ? (isBowl ? BOWL_ALT : "#f5f2e9") : (isBowl ? BOWL_PAPER : PAPER) }}>
        <span style={{ width: 52, color: MUTED, fontSize: 20 }}>{rank}</span>
        <span style={{ width: 168, padding: "8px 10px 8px 0", fontWeight: 700, fontSize: 25 }}>{standing.name}</span>
        <span style={{ width: 68, fontWeight: 700, fontSize: 28 }}>{standing.wins}</span>
        {recap ? <span style={{ width: 64, color: TEAL, fontWeight: 700 }}>{selection?.wins ?? 0}</span> : null}
        <PickChips alignTwo={alignTwoPicks} picks={selection?.picks ?? standing.picks} />
      </div>;
    })}
    {!rows.length ? <div style={{ ...row, padding: "16px 0", color: MUTED }}>No public selections yet.</div> : null}
  </div>;
}

/** Survivor picks on the started games, as a short section under the Pick'em
 *  table in the same card: name and team side by side, three to a line. */
function SurvivorReveal({ picks }: { picks: Array<{ name: string; pick: string }> }) {
  const perRow = 3;
  const lines = Array.from({ length: Math.ceil(picks.length / perRow) }, (_, index) => picks.slice(index * perRow, (index + 1) * perRow));
  return <div style={{ ...column, marginTop: 18 }}>
    <div style={{ ...row, color: MUTED, fontSize: 16, fontWeight: 700, padding: "12px 0 8px", borderBottom: `1px solid ${INK}` }}>
      <span style={{ flex: 1 }}>SURVIVOR · STRAIGHT-UP</span>
    </div>
    {lines.map((line, lineIndex) => <div key={lineIndex} style={{ ...row, borderBottom: `1px solid ${RULE}`, background: lineIndex % 2 ? "#f5f2e9" : PAPER, padding: "8px 0" }}>
      {Array.from({ length: perRow }, (_, columnIndex) => {
        const item = line[columnIndex];
        if (!item) return <span key={columnIndex} style={{ display: "flex", flex: "1 1 0%" }} />;
        const won = / W$/.test(item.pick);
        const lost = / L$/.test(item.pick);
        return <span key={columnIndex} style={{ ...row, flex: "1 1 0%", minWidth: 0, paddingRight: 8 }}>
          <span style={{ display: "flex", fontWeight: 700, fontSize: 22, marginRight: 8 }}>{item.name}</span>
          <span style={{ display: "flex", background: won ? "#e2f1e8" : lost ? "#f8e8e4" : "#eef0f3", color: won ? "#076449" : lost ? "#9d302a" : INK, borderRadius: 4, padding: "5px 8px", fontSize: 20 }}>{item.pick}</span>
        </span>;
      })}
    </div>)}
  </div>;
}

function artworkTree(snapshot: EmailArtworkSnapshot, kind: string, options: EmailArtworkOptions) {
  // Keep the two presets visibly distinct after email clients scale the PNG:
  // compact is a tight ledger, while comfortable gives each record room to
  // breathe instead of differing by only a few rendered pixels.
  const minHeight = options.density === "comfortable" ? 68 : 48;
  if (kind === "summary" && (snapshot.kind === "weekly_recap" || snapshot.kind === "playoff_day_recap")) {
    const champions = snapshot.kind === "playoff_day_recap" ? snapshot.championsCrowned : [];
    return <Card title="Pick'em Pad" subtitle={`${snapshot.kind === "weekly_recap" ? snapshot.week : snapshot.day} · Final results`}>
      {champions.length ? <div style={{ ...row, background: "#e2f1e8", color: TEAL, padding: 12, marginTop: 12 }}>Champion{champions.length > 1 ? "s" : ""}: {champions.join(" & ")}</div> : null}
      <PickemTable standings={safePublicRows(snapshot.standings)} selections={safePublicRows(snapshot.weeklySummary)} recap minHeight={minHeight} />
    </Card>;
  }
  if (kind === "reveal" && (snapshot.kind === "sunday_reveal" || snapshot.kind === "featured_window_reveal" || snapshot.kind === "playoff_public_reveal")) {
    const rows = onlyPublicPickRows(safePublicRows(snapshot.rows));
    return <Card title="Pick'em Pad" subtitle={`${snapshot.kind === "playoff_public_reveal" ? snapshot.round : snapshot.week} · ${snapshot.window} picks`} note="TOTAL = season wins · Only started games are shown. Later picks remain private.">
      <PickemTable standings={rows} selections={rows} recap={false} minHeight={minHeight} />
      {snapshot.kind !== "playoff_public_reveal" && snapshot.survivor?.length ? <SurvivorReveal picks={snapshot.survivor} /> : null}
    </Card>;
  }
  if (kind === "survivor" && snapshot.kind === "weekly_recap") {
    const rows = snapshot.survivor.rows.filter((item) => item.status === "IN" || item.eliminatedInRecapWeek);
    const lastWeek = Math.min(snapshot.weekNumber, snapshot.survivor.visibleWeeks);
    const firstWeek = Math.max(1, lastWeek - 5);
    const weeks = Array.from({ length: lastWeek - firstWeek + 1 }, (_, i) => firstWeek + i);
    const survivorFooter = `${snapshot.survivor.in} ${snapshot.survivor.in === 1 ? "entry remains" : "entries remain"}.${firstWeek > 1 ? " Earlier weeks are on the website." : ""}`;
    return <Card title="Survivor" subtitle={`${snapshot.week} · ${snapshot.survivor.championCrownedInRecapWeek ? `Champion: ${snapshot.survivor.championName}` : "The remaining field"}`} note={survivorFooter}>
      <div style={{ ...row, color: MUTED, fontSize: 16, padding: "12px 0 8px" }}><span style={{ width: 196 }}>PLAYER / STATUS</span>{weeks.map((week) => <span key={week} style={{ display: "flex", flex: 1, justifyContent: "center" }}>WK {week}</span>)}</div>
      {rows.map((item, index) => <div key={index} style={{ ...row, minHeight, borderBottom: `1px solid ${RULE}` }}><div style={{ ...column, width: 196, padding: "8px 8px 8px 0" }}><span style={{ fontWeight: 700 }}>{item.name}</span><span style={{ fontSize: 16, color: item.status === "IN" ? TEAL : "#9d302a" }}>{item.status === "IN" ? "STILL IN" : "ELIMINATED"}</span></div>{weeks.map((week) => { const pick = item.picks[week - 1] ?? "-"; const lost = / L$/.test(pick); const empty = pick === "-"; return <span key={week} style={{ display: "flex", flex: 1, justifyContent: "center", textAlign: "center", fontSize: 18 }}><span style={{ background: empty ? "transparent" : lost ? "#f8e8e4" : "#e2f1e8", borderRadius: 4, color: empty ? MUTED : lost ? "#9d302a" : "#076449", padding: empty ? 0 : "5px 8px" }}>{pick}</span></span>; })}</div>)}
    </Card>;
  }
  if ((kind === "fresh" && snapshot.kind === "fresh_slate") || (kind === "gameday" && snapshot.kind === "game_day") || (kind === "earlylock" && snapshot.kind === "early_lock")) {
    const official = snapshot.kind !== "fresh_slate";
    return <Card title="The Slate" subtitle={`${snapshot.kind === "fresh_slate" ? snapshot.week : snapshot.day} · ${official ? "Official lines" : "Preliminary lines"}`} note={`${official ? "Teal lines are locked." : "Preliminary lines may change."} Favorites left; home team ALL CAPS. Picks close at kickoff.`}>
      {snapshot.games.map((game, index) => {
        const presentation = slateImagePresentation({ ...game, home: game.home.toUpperCase() });
        return <div key={index} style={{ ...row, minHeight: Math.max(minHeight, 72), padding: "10px 0", borderBottom: `1px solid ${RULE}`, background: index % 2 ? "#f5f2e9" : PAPER }}>
          <div style={{ ...column, width: 110, fontSize: 17, color: MUTED, paddingRight: 12 }}>{"day" in game ? <span>{compactSlateDay(String(game.day))}</span> : null}<span>{game.time}</span></div>
          <span style={{ display: "flex", flex: 1, fontWeight: 700 }}>{presentation.leftTeam}</span>
          <span style={{ display: "flex", width: 110, justifyContent: "center", fontSize: game.spread == null ? 16 : 26, color: official ? TEAL : INK, fontWeight: 700 }}>{presentation.line}</span>
          <span style={{ display: "flex", flex: 1, fontWeight: 700 }}>{presentation.rightTeam}</span>
        </div>;
      })}
    </Card>;
  }
  if ((kind === "bowl" && snapshot.kind === "bowl_daily_recap") || (kind === "bowl-lines" && snapshot.kind === "bowl_line_lock")) {
    return <Card title="NCAA Bowl Pool" subtitle={`${snapshot.day} · ${snapshot.kind === "bowl_daily_recap" ? "Final results" : "Official lines"}`} note={snapshot.kind === "bowl_line_lock" ? "Teal lines are locked. Favorites left. Picks close at kickoff." : undefined}>
      {/* Laid out like the NFL Slate (owner, 2026-12-15): kickoff time on the left, the bowl's name over bold teams, the line between them, shaded rows. */}
      {snapshot.games.map((game, index) => {
        const recap = "favoriteScore" in game;
        const final = recap && game.status === "final";
        const coverer = final ? bowlCoverer(game) : null;
        return <div key={index} style={{ ...row, minHeight: Math.max(minHeight, 72), padding: "10px 0", borderBottom: `1px solid ${BOWL_RULE}`, background: index % 2 ? BOWL_ALT : BOWL_PAPER }}>
          <div style={{ ...column, width: 110, fontSize: 17, color: MUTED, paddingRight: 12 }}>{final ? <span>Final</span> : game.time ? <span>{game.time}</span> : null}</div>
          <div style={{ ...column, flex: 1 }}>
            <span style={{ fontSize: 16, color: MUTED, marginBottom: 4 }}>{game.name}</span>
            <div style={row}>
              <span style={{ display: "flex", flex: 1, alignItems: "center", fontWeight: 700 }}>{game.favorite}{recap ? ` ${game.favoriteScore ?? "—"}` : ""}{coverer === "favorite" ? <CoveredCheck /> : null}</span>
              <span style={{ display: "flex", width: 110, justifyContent: "center", fontSize: 26, color: TEAL, fontWeight: 700 }}>{game.line}</span>
              <span style={{ display: "flex", flex: 1, alignItems: "center", fontWeight: 700 }}>{game.underdog}{recap ? ` ${game.underdogScore ?? "—"}` : ""}{coverer === "underdog" ? <CoveredCheck /> : null}</span>
            </div>
          </div>
        </div>;
      })}
      {snapshot.kind === "bowl_daily_recap" ? <PickemTable standings={snapshot.rows.map((item) => ({ ...item, picks: item.results }))} selections={snapshot.rows.map((item) => ({ ...item, picks: item.results }))} recap={false} minHeight={minHeight} /> : null}
    </Card>;
  }
  throw new Error("This message does not contain that image.");
}

/** Preview and delivery both call this renderer. The card has intrinsic height;
 * the transparent working canvas is removed, rather than guessing the final height.
 *
 * Drawing costs grow with the canvas, not the card (a 4,000-pixel canvas took 3 seconds for an 800-pixel recap; 1,200 pixels, 0.4).
 * So the first canvas is one nearly every email fits. A card that reaches the canvas's bottom edge may have been cut off there, so it
 * is drawn again on a taller one. No row count caps the height. */
export async function renderEmailArtwork(snapshot: EmailArtworkSnapshot, kind: string, value?: unknown) {
  const tree = artworkTree(snapshot, kind, emailArtworkOptions(value));
  // The second canvas is the generous bound from the whole snapshot (wrapped names and picks, long playoff cards); then it doubles.
  const roomy = 600 + JSON.stringify(snapshot).length * 2;
  let canvasHeight = FIRST_CANVAS_HEIGHT;
  for (;;) {
    const response = new ImageResponse(<div style={{ display: "flex", alignItems: "flex-start", width: WIDTH, height: "100%" }}>{tree}</div>, { width: WIDTH, height: canvasHeight });
    const { data: png, info } = await sharp(Buffer.from(await response.arrayBuffer())).trim({ background: "#00000000", threshold: 0 }).png(ARTWORK_PNG_OPTIONS).toBuffer({ resolveWithObject: true });
    const bottom = -(info.trimOffsetTop ?? 0) + info.height;
    if (bottom < canvasHeight || canvasHeight >= MAX_CANVAS_HEIGHT) return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
    canvasHeight = Math.min(MAX_CANVAS_HEIGHT, Math.max(canvasHeight * 2, roomy));
  }
}
