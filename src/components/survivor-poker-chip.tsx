"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { teamChipAccents } from "@/lib/nfl-helmet-colors";
import { teamLogoScale } from "@/lib/team-logo-scale.js";

type Props = {
  abbreviation: string;
  teamName: string;
  selected?: boolean;
  official?: boolean;
  /** The pill under a chosen chip. The Slate says SURVIVOR on a pick not yet sent; the clubhouse ticket says YOUR PICK, sent or not. */
  pickMark?: string;
  animate?: boolean;
  idleSpin?: boolean;
  unavailable?: boolean;
  size?: "wire" | "summary" | "ticket" | "slate";
  tooltip?: string;
  /** The randomness of a toss (defaults to TOSS_DEFAULTS). */
  tossRange?: TossRange;
  /** Build the 3D rim even when the chip is still. Off by default: a chip seen head on has no visible edge, and a Slate shows dozens of them. */
  showEdge?: boolean;
};

// The chip is a real cylinder: two identical faces a chip's thickness apart and
// a band of flat edge segments around the rim. Each quarter of the rim has one
// 16-degree insert segment (the same colored spot printed on the face, carried
// over the edge) and seven plain segments. Each segment is darkened a little
// by how far it faces away from the light above, shaded smoothly from one end
// to the other so neighbors meet at the same tone and the edge reads as one
// continuous round band rather than flat steps.
const EDGE_INSERT = 16;
const EDGE_PLAIN = (90 - EDGE_INSERT) / 7;
const edgeDark = (angle: number) => (0.22 * (1 - Math.cos((angle * Math.PI) / 180)) / 2).toFixed(3);
const edgeSegments = Array.from({ length: 4 }, (_, quarter) => [
  { angle: quarter * 90, span: EDGE_INSERT, insert: true },
  ...Array.from({ length: 7 }, (_, step) => ({ angle: quarter * 90 + EDGE_INSERT / 2 + EDGE_PLAIN * (step + 0.5), span: EDGE_PLAIN, insert: false })),
]).flat().map(({ angle, span, insert }) => ({
  insert,
  style: {
    "--seg-a": `${angle.toFixed(3)}deg`,
    // A chord of `span` degrees, as a share of the diameter.
    "--seg-w": `${(Math.sin((span * Math.PI) / 360) * 100).toFixed(3)}%`,
    "--seg-dark-a": edgeDark(angle - span / 2),
    "--seg-dark-b": edgeDark(angle + span / 2),
  } as CSSProperties,
}));

const CHIP_LOGO_BOOST = 1.18;

/** How random each toss is: the spin axis leans between leanMin and leanMax degrees, either way, and the flip lasts
 *  between msMin and msMax. */
type TossRange = { leanMin: number; leanMax: number; msMin: number; msMax: number };
export const TOSS_DEFAULTS: TossRange = { leanMin: 0, leanMax: 0, msMin: 900, msMax: 900 };

/** Each toss is a little different, like a real one: the spin axis leans a few degrees either way and the flip runs a bit faster or slower. */
function randomToss(range: TossRange = TOSS_DEFAULTS) {
  const between = (low: number, high: number) => low + Math.random() * (high - low);
  const lean = between(range.leanMin, range.leanMax) * (Math.random() < 0.5 ? -1 : 1);
  return { "--toss-axis": `${lean.toFixed(1)}deg`, "--toss-ms": `${Math.round(between(range.msMin, range.msMax))}ms` } as CSSProperties;
}

export default function SurvivorPokerChip({ abbreviation, teamName, selected = false, official = false, animate = false, idleSpin = false, unavailable = false, size = "wire", tooltip, showEdge = false, tossRange, pickMark }: Props) {
  // Display abbreviations may use scorepad casing (for example `Sea`), but
  // the public logo assets use the canonical uppercase team key (`SEA`).
  // Normalize at the asset boundary so presentation casing can never break a
  // chip image.
  const logoAbbreviation = abbreviation.trim().toUpperCase();
  const accent = teamChipAccents(logoAbbreviation);
  // Every logo is scaled so its inked area reads at one size (src/lib/team-logo-scale.js).
  // Chips show the mark 18% larger than the Pad does, so it fills the chip face.
  const logoScale = teamLogoScale(logoAbbreviation) * CHIP_LOGO_BOOST;
  const state = official ? "official" : selected ? "picked" : "available";
  // The rim is only seen while the chip turns, so only a turning chip builds it.
  const renderEdge = showEdge || animate || idleSpin;
  // Chosen once per toss (a new toss remounts the chip), and only when there is one.
  const [toss] = useState(() => (animate ? randomToss(tossRange) : undefined));
  const face = (
    <span className="survivor-poker-chip-face" style={{ "--chip-logo-scale": logoScale } as CSSProperties}>
      <Image alt="" className="object-contain" height={44} loading="eager" src={`/team-logos/${logoAbbreviation}.png`} width={44} />
    </span>
  );

  return (
    <span aria-hidden="true" className={`survivor-poker-chip-wrap survivor-poker-chip-wrap-${size}`} data-animate={animate ? "toss" : undefined} data-state={state} style={{ "--chip-primary": accent.primary, "--chip-secondary": accent.secondary, ...toss } as CSSProperties} title={tooltip ?? teamName}>
      <span className="survivor-poker-chip-ground-shadow" />
      <span className={`survivor-poker-chip survivor-poker-chip-${size}${idleSpin ? " is-idle-spinning" : ""}${unavailable ? " is-unavailable" : ""}`} data-animate={animate ? "toss" : undefined} data-state={state}>
        {renderEdge ? edgeSegments.map((segment, index) => <span className={`survivor-poker-chip-edge-seg${segment.insert ? " is-insert" : ""}`} key={index} style={segment.style} />) : null}
        <span className="survivor-poker-chip-side survivor-poker-chip-front">{face}</span>
        <span className="survivor-poker-chip-side survivor-poker-chip-back">{face}</span>
      </span>
      {selected && (pickMark || !official) ? <span className="survivor-poker-chip-pick-mark">{pickMark ?? "SURVIVOR"}</span> : null}
      {official ? <span className="survivor-poker-chip-seal">{"★"}</span> : null}
    </span>
  );
}
