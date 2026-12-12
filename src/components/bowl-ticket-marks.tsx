"use client";

import { useId, type CSSProperties } from "react";
import BowlScoreTile from "@/components/bowl-score-tile";
import type { BowlRowState } from "@/lib/bowl-ticket-view.js";

// The Bowl ticket's marks: each bowl's pennant (its logo, or its name) and the season gauge's moons. The ticket itself is src/components/bowl-ticket.tsx.

/**
 * The bowl's name pennant: a tapered felt pennant with a gold hoist, lettered with the bowl's short name. Gold while a pick is owed, navy once
 * picked, grey when the bowl kicked off without one.
 */
export function BowlFlag({ flag, state, small = false }: { flag: string; state: BowlRowState; small?: boolean }) {
  const size = flag.length > 7 ? 11 : flag.length > 4 ? 13 : 16;
  return (
    <span aria-hidden="true" className={`club-bowl-flag is-${state} ${small ? "is-small" : ""}`}>
      <svg focusable="false" viewBox="0 0 108 40">
        <path className="club-bowl-flag-cloth" d="M8 1L106 7.2V32.8L8 39Z" />
        <rect className="club-bowl-flag-hoist" height="40" rx="2" width="9" x="0" y="0" />
        <text className="club-bowl-flag-name" fontSize={small ? 22 : size} x={small ? 40 : 14} y="21" {...(flag.length > 7 ? { lengthAdjust: "spacingAndGlyphs", textLength: 66 } : {})}>{flag}</text>
      </svg>
    </span>
  );
}

/** A playoff game with no bowl of its own (a first-round game on campus) flies the College Football Playoff's logo, on black cloth (the logo's own ground). */
export const CFP_LOGO = "cfp";
/** Logos drawn in light lines (gold or white on dark) sit straight on their dark cloth: on the cream patch they would wash out. */
const BARE_LOGOS = new Set([CFP_LOGO, "las-vegas", "la"]);
/** Logos whose weight sits low (a thin flourish on top, a heavy plate below) look dropped when centred by their box: each is lifted and drawn
 *  a touch smaller so it looks centred on the cloth (owner, 2026-12-09: the Las Vegas Bowl's sat low). The box's y and height. */
const OPTICAL_FIT: Record<string, { y: number; height: number }> = { "las-vegas": { y: 1, height: 47 } };

/**
 * The bowl's banner: a tapered pennant (a trapezoid, full height at the hoist, narrower at the fly, no point) in the logo's own colours
 * with the real logo, in full colour, on a cream patch of the same taper so every logo reads, dark or light. The logo sits
 * toward the hoist, where the cloth is tallest, and fits inside it. It hangs still; it greys when the bowl kicked off without a pick.
 */
export function BowlLogoFlag({ logo, cloth, hoist, state }: { logo: string; cloth: string | null; hoist: string | null; state: BowlRowState }) {
  const medal = `medal-${useId().replace(/:/g, "")}`;
  return (
    <span aria-hidden="true" className={`club-bowl-flag is-logo is-${state}`} style={{ "--flag-cloth": cloth ?? undefined, "--flag-hoist": hoist ?? undefined } as CSSProperties}>
      <svg focusable="false" viewBox="0 0 136 56">
        <defs>
          {/* Felt catching the light: a little brighter up by the pole, falling off toward the fly and the lower edge. */}
          <linearGradient id={`${medal}-felt`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="rgb(255 255 255)" stopOpacity=".16" />
            <stop offset=".45" stopColor="rgb(255 255 255)" stopOpacity="0" />
            <stop offset="1" stopColor="rgb(0 0 0)" stopOpacity=".22" />
          </linearGradient>
          {/* The pole: round, lit down its left side. */}
          <linearGradient id={`${medal}-pole`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="rgb(255 255 255)" stopOpacity=".38" />
            <stop offset=".45" stopColor="rgb(255 255 255)" stopOpacity="0" />
            <stop offset="1" stopColor="rgb(0 0 0)" stopOpacity=".3" />
          </linearGradient>
        </defs>
        <path className="club-bowl-flag-cloth" d="M10 1.5L135 11.6V44.4L10 54.5Z" strokeLinejoin="round" />
        <path d="M10 1.5L135 11.6V44.4L10 54.5Z" fill={`url(#${medal}-felt)`} />
        {/* Stitched round the edge, just inside it. */}
        <path className="club-bowl-flag-stitch" d="M13 4.6L132 14.2V41.8L13 51.4Z" strokeLinejoin="round" />
        <rect className="club-bowl-flag-hoist" height="56" rx="3" width="10" x="1" y="0" />
        <rect fill={`url(#${medal}-pole)`} height="56" rx="3" width="10" x="1" y="0" />
        {BARE_LOGOS.has(logo) ? null : <path className="club-bowl-flag-patch" d="M17 7L128 16V40L17 49Z" strokeLinejoin="round" />}
        {/* The logo struck like a silver medallion: a fine bright rim round its outline, a darker silver edge just below it for its
            thickness, and a soft shadow on the cloth. */}
        <filter colorInterpolationFilters="sRGB" height="140%" id={medal} width="140%" x="-20%" y="-20%">
          <feMorphology in="SourceAlpha" operator="dilate" radius="0.7" result="rim" />
          <feOffset dy="1.2" in="rim" result="edgeShape" />
          <feFlood floodColor="rgb(120 128 140)" />
          <feComposite in2="edgeShape" operator="in" result="edge" />
          <feFlood floodColor="rgb(226 230 236)" />
          <feComposite in2="rim" operator="in" result="rimLit" />
          <feGaussianBlur in="edgeShape" result="blurred" stdDeviation="1.1" />
          <feOffset dy="1" in="blurred" result="dropShape" />
          <feFlood floodColor="rgba(0, 0, 0, .35)" />
          <feComposite in2="dropShape" operator="in" result="drop" />
          <feMerge><feMergeNode in="drop" /><feMergeNode in="edge" /><feMergeNode in="rimLit" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <image filter={`url(#${medal})`} height={OPTICAL_FIT[logo]?.height ?? 50} href={`/bowl-logos/${logo}.webp`} preserveAspectRatio="xMidYMid meet" width="104" x="9" y={OPTICAL_FIT[logo]?.y ?? 3} />
      </svg>
    </span>
  );
}

/** The moon at a phase (0 new, 1/2 half, 1 full), waxing: the lit part on the right, its inner edge an ellipse. */
function moonLight(cx: number, cy: number, r: number, lit: number) {
  if (lit >= 1) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}Z`;
  const edge = Math.abs(1 - 2 * lit) * r;
  return `M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}A${edge.toFixed(2)} ${r} 0 0 ${lit < 0.5 ? 0 : 1} ${cx} ${cy - r}Z`;
}

const PHASES = [0, 0.25, 0.5, 0.75, 1];

/**
 * How much of bowl season is decided, as the moon waxing over the night sky: a half-dial from a new moon to a full one, its marks the
 * moon's phases (new, crescent, half, gibbous, full) in place of fractions (no stars: up close they read as specks); each moon lights as the season passes it, the needle points
 * at the share decided, and the bowls left are read out beneath.
 */
export function BowlGauge({ played, total, bare = false, plain = false }: { played: number; total: number; /** no games-left caption (the ticket's heading counts them) */ bare?: boolean; /** quarter ticks only, no small ones (owner, 2026-12-11: the header's dial a little simpler) */ plain?: boolean }) {
  const id = useId().replace(/:/g, "");
  const share = total ? Math.min(1, played / total) : 0;
  const point = (fraction: number, radius: number) => {
    const angle = Math.PI * (1 - fraction);
    return { x: 60 + radius * Math.cos(angle), y: 58 - radius * Math.sin(angle) };
  };
  const end = point(share, 36);
  const left = Math.max(0, total - played);
  // The needle: a tapered blade from the hub to the dial, with a short counterweight behind the hub, as an instrument's has.
  const angle = Math.PI * (1 - share);
  const along = (radius: number, side: number) => ({ x: 60 + radius * Math.cos(angle) - side * Math.sin(angle), y: 58 - radius * Math.sin(angle) - side * Math.cos(angle) });
  const needle = [along(30, 0), along(0, 1.7), along(-7, 1.1), along(-7, -1.1), along(0, -1.7)].map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
  return (
    <figure aria-label={left ? `${left} of ${total} games left` : `All ${total} games played`} className={`club-bowl-gauge${bare ? " is-bare" : ""}`} role="img">
      <svg aria-hidden="true" focusable="false" viewBox="0 0 120 66">
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="rgb(150 110 50)" />
            <stop offset="1" stopColor="rgb(240 200 110)" />
          </linearGradient>
          <radialGradient id={`${id}-hub`} cx=".35" cy=".35" r=".8">
            <stop offset="0" stopColor="rgb(255 236 180)" />
            <stop offset="1" stopColor="rgb(160 118 52)" />
          </radialGradient>
        </defs>
        {/* the dial's face: solid navy under the whole arc, so the cloth never shows through it (owner, 2026-11-29) */}
        <path className="club-bowl-gauge-face" d="M17 58A43 43 0 0 1 103 58Z" />
        {/* the dial's bezel: a fine gold rim outside the track and a fainter one inside it */}
        <path className="club-bowl-gauge-bezel" d="M17 58A43 43 0 0 1 103 58" />
        <path className="club-bowl-gauge-bezel is-inner" d="M29 58A31 31 0 0 1 91 58" />
        {/* the scale: a tick every 1/24 of the season, longer at each quarter */}
        {Array.from({ length: 25 }, (_, index) => {
          const fraction = index / 24, major = index % 6 === 0;
          if (plain && !major) return null;
          const outer = point(fraction, 41.5), inner = point(fraction, major ? 38.6 : 39.8);
          return <line className={`club-bowl-gauge-tick${fraction <= share ? " is-passed" : ""}${major ? " is-major" : ""}`} key={index} x1={outer.x.toFixed(2)} x2={inner.x.toFixed(2)} y1={outer.y.toFixed(2)} y2={inner.y.toFixed(2)} />;
        })}
        <path className="club-bowl-gauge-track" d="M24 58A36 36 0 0 1 96 58" />
        {share > 0 ? <path className="club-bowl-gauge-fill" d={`M24 58A36 36 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`} stroke={`url(#${id}-fill)`} /> : null}
        {PHASES.map((phase) => {
          const at = point(phase, 50);
          const reached = share >= phase - 0.001 && (phase > 0 || share > 0);
          return (
            <g className={`club-bowl-moon${reached ? " is-reached" : ""}`} key={phase}>
              <circle className="club-bowl-moon-dark" cx={at.x} cy={at.y} r="5.4" />
              {phase > 0 ? <path className="club-bowl-moon-lit" d={moonLight(at.x, at.y, 5.4, phase)} /> : null}
            </g>
          );
        })}
        <polygon className="club-bowl-gauge-needle" points={needle} />
        <circle className="club-bowl-gauge-hub" cx="60" cy="58" fill={`url(#${id}-hub)`} r="3.6" />
        <circle className="club-bowl-gauge-pin" cx="60" cy="58" r="1.2" />
      </svg>
      {bare ? null : <figcaption>{left ? <><BowlScoreTile label={`${left} left`} large settled value={left} /> {left === 1 ? "GAME" : "GAMES"} LEFT</> : "ALL PLAYED"}</figcaption>}
    </figure>
  );
}
