/**
 * The clubhouse's springs (owner, 2026-12-12, after a video on why springs feel alive and flat easing feels cheap). A spring is drawn as a
 * CSS linear() curve sampled from a damped spring, so a moving piece carries a little weight past its mark and settles instead of easing to
 * a dead stop. The first springs started from a standstill and felt sluggish, then choppy (owner, 2026-12-12): at a tenth of their time
 * they had gone 21% of the way where the old curve had gone 49%. Every spring here now launches with speed, the way an iPhone sheet
 * does, and only the settle is soft.
 *
 * Two kinds:
 *  - launch: pop-ups rising, the save bar, the season picker, the Notifications folds, the ticket following a pull, a pop-up springing back.
 *    Ratio .85, stiffness 350, launched at 14/s: 46% of the way at a tenth of its time, about 1% past the mark, settled in about 0.38 s.
 *  - snap: the small pieces (segment and filter knobs, switch knobs, the forfeit slider's thumb, the ticket's arrow). Ratio .65, stiffness
 *    700, launched at 18/s: a quick move with a visible bounce (about 10% past), settled in about 0.36 s.
 * The same curves live in CSS as --spring-launch / --spring-snap (81h-clubhouse-page.css); the clubhouse room visual test keeps the two in step. Where
 * linear() cannot be drawn, the old curves stay. Things done many times a minute (switching pop-up tabs, Picks / Sheet) stay instant.
 */

export type Spring = { easing: string; duration: number };
type Params = { ratio: number; stiffness: number; launch: number };

export const LAUNCH: Params = { ratio: 0.85, stiffness: 350, launch: 14 };
export const SNAP: Params = { ratio: 0.65, stiffness: 700, launch: 18 };

/**
 * Steps a damped spring from 0 to 1 that starts at `launch` (progress per second) and samples it into a linear() curve. Its length is
 * the time it takes to come within `within` of the mark and nearly stop; past the mark it may go at most `cap`.
 */
export function drawSpring({ ratio, stiffness, launch }: Params, { within = 0.002, cap = 1.12, points = 48 } = {}): Spring {
  const w0 = Math.sqrt(stiffness), step = 1 / 2000;
  let x = 0, v = launch, settledAt = 0;
  const track = [0];
  for (let i = 1; i * step < 2; i += 1) {
    v += (w0 * w0 * (1 - x) - 2 * ratio * w0 * v) * step;
    x += v * step;
    track.push(x);
    if (Math.abs(1 - x) > within || Math.abs(v) > 0.05) settledAt = i;
  }
  const last = Math.max(settledAt, 1);
  const samples = Array.from({ length: points + 1 }, (_, k) => Math.min(cap, track[Math.round((last * k) / points)]));
  samples[points] = 1;
  return { easing: `linear(${samples.map((value) => +value.toFixed(3)).join(", ")})`, duration: Math.round(last * step * 1000) };
}

function supported() {
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("transition-timing-function", "linear(0, 1)");
}

/** The launch spring, or the fallback where the browser cannot draw linear(). */
export function launchSpring(fallback: Spring): Spring {
  return supported() ? drawSpring(LAUNCH) : fallback;
}

/**
 * Momentum (owner, 2026-12-12): a pop-up let go mid-pull springs back to rest from `distance` px away, starting at the finger's speed
 * (`velocity`, px/ms, toward rest positive) instead of from a standstill: a flick back up carries straight on. Past its mark it goes at
 * most a hair (2%), so a hard throw never lifts the pop-up off the bottom of the screen.
 */
export function springFrom(distance: number, velocity: number, fallback: Spring): Spring {
  if (!supported() || !(distance > 0.5)) return fallback;
  // The finger's speed as progress per second, never slower than the launch spring's own start.
  const launch = Math.max(LAUNCH.launch, (velocity * 1000) / distance);
  return drawSpring({ ...LAUNCH, launch: Math.min(launch, 60) }, { within: 0.5 / distance, cap: 1.02 });
}

/**
 * A slide off the screen that starts at the finger's speed: a flick hands its speed on, a slow drag gets the usual quick slide. Covers the
 * rest of `distance` in about 1.4 times what the flick's own speed would take (it eases a little), never under 140ms or over the fallback.
 */
export function slideFrom(distance: number, velocity: number, fallback: Spring): Spring {
  if (!(velocity > 0.3) || !(distance > 0)) return fallback;
  const duration = Math.round(Math.min(fallback.duration, Math.max(140, (1.4 * distance) / velocity)));
  const slope = Math.min(3, (velocity * duration) / distance);   // the curve's opening slope = the finger's speed
  return { easing: `cubic-bezier(.3, ${(0.3 * slope).toFixed(3)}, .7, 1)`, duration };
}
