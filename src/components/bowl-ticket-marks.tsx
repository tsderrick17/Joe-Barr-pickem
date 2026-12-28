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
/** Logos whose weight sits low (a thin flourish on top, a heavy plate below) look dropped when centred by their box: each is lifted and drawn
 *  a touch smaller so it looks centred on the cloth (owner, 2026-12-09: the Las Vegas Bowl's sat low). The box's y and height. */
const OPTICAL_FIT: Record<string, { y: number; height: number }> = { "las-vegas": { y: 6.6, height: 37.6 } };

/**
 * A bowl's pennant (owner, 2026-12-11: the swallowtail, as revised): a swallowtail of the bowl's own cloth, no pole, its border the bowl's
 * second colour the same width all the way round (the stroke is clipped to the cloth, so the tail's points keep it too), and the logo sewn
 * straight onto the cloth with no patch behind it.
 */
const SWALLOWTAIL = "M3 5C40 1.5 82 9 133 4L117 28L133 52C82 47 40 54.5 3 51Z";

export function BowlLogoFlag({ logo, cloth, hoist, state }: { logo: string; cloth: string | null; hoist: string | null; state: BowlRowState }) {
  const id = `flag-${useId().replace(/:/g, "")}`;
  const fit = OPTICAL_FIT[logo];
  return (
    <span aria-hidden="true" className={`club-bowl-flag is-logo is-${state}`} style={{ "--flag-cloth": cloth ?? undefined, "--flag-hoist": hoist ?? undefined } as CSSProperties}>
      <svg focusable="false" viewBox="0 0 136 56">
        <defs>
          <clipPath id={`${id}-cloth`}><path d={SWALLOWTAIL} /></clipPath>
          {/* Felt catching the light, brighter at the top left; and soft folds across it. */}
          <linearGradient id={`${id}-felt`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="rgb(255 255 255)" stopOpacity=".14" />
            <stop offset=".5" stopColor="rgb(255 255 255)" stopOpacity="0" />
            <stop offset="1" stopColor="rgb(0 0 0)" stopOpacity=".2" />
          </linearGradient>
          <linearGradient id={`${id}-fold`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="rgb(0 0 0)" stopOpacity="0" />
            <stop offset=".35" stopColor="rgb(255 255 255)" stopOpacity=".07" />
            <stop offset=".6" stopColor="rgb(0 0 0)" stopOpacity=".08" />
            <stop offset=".85" stopColor="rgb(255 255 255)" stopOpacity=".06" />
            <stop offset="1" stopColor="rgb(0 0 0)" stopOpacity=".06" />
          </linearGradient>
          {/* Sewn on: a faint shadow just under the logo's own outline, nothing behind it. */}
          <filter height="120%" id={`${id}-sewn`} width="120%" x="-10%" y="-10%">
            <feGaussianBlur in="SourceAlpha" stdDeviation=".5" />
            <feOffset dy=".6" />
            <feComponentTransfer><feFuncA slope=".45" type="linear" /></feComponentTransfer>
            <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <path className="club-bowl-flag-cloth" d={SWALLOWTAIL} />
        <path d={SWALLOWTAIL} fill={`url(#${id}-fold)`} />
        <path d={SWALLOWTAIL} fill={`url(#${id}-felt)`} />
        <path className="club-bowl-flag-hoist" clipPath={`url(#${id}-cloth)`} d={SWALLOWTAIL} />
        <path className="club-bowl-flag-edge" d={SWALLOWTAIL} />
        <image filter={`url(#${id}-sewn)`} height={fit?.height ?? 40} href={`/bowl-logos/${logo}.webp`} preserveAspectRatio="xMidYMid meet" width="94" x="10" y={fit?.y ?? 8} />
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
      {bare ? null : <figcaption>{left ? <><BowlScoreTile label={`${left} left`} large once="games-left" settled value={left} /> {left === 1 ? "GAME" : "GAMES"} LEFT</> : "ALL PLAYED"}</figcaption>}
    </figure>
  );
}
