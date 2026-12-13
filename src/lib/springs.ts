/**
 * The clubhouse's springs (owner, 2026-12-12, after a video on why springs feel alive and flat easing feels cheap). A spring is drawn as a
 * CSS linear() curve sampled from a damped spring, so a moving piece carries a little weight past its mark and settles instead of easing to
 * a dead stop. The first springs started from a standstill and felt sluggish, then choppy (owner, 2026-12-12): at a tenth of their time
 * they had gone 21% of the way where the old curve had gone 49%. Every spring here now launches with speed, the way an iPhone sheet
 * does, and only the settle is soft.
 *
 * Two kinds:
 *  - launch: the save bar, the Notifications folds, the ticket following a pull, a pop-up springing back.
 *    Ratio .85, stiffness 350, launched at 14/s: 46% of the way at a tenth of its time, about 1% past the mark, settled in about 0.38 s.
 *  - snap: the small pieces (segment and filter knobs, switch knobs, the forfeit slider's thumb, the ticket's arrow). Ratio .65, stiffness
 *    700, launched at 18/s: a quick move with a visible bounce (about 10% past), settled in about 0.36 s.
 * Pop-ups open on the bounce (OPEN_BOUNCE, below). The same curves live in CSS as --spring-launch / --spring-snap / --spring-open (81h-clubhouse-page.css); the clubhouse room visual test keeps the two in step. Where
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
 * The Commissioner's switch for the bounce past rest (the name menu's "Pop-up bounce"; owner, 2026-12-12: "toggle it off so I can see it
 * again without it"). Off, a throw settles with the plain launch spring and a pop-up opens on it too. Kept on this device; on by default.
 */
export const BOUNCE_KEY = "pickem-bounce";
export function bounceOn(): boolean {
  try { return window.localStorage.getItem(BOUNCE_KEY) !== "off"; } catch { return true; }
}
/** Marks the page so the pop-up's opening (CSS) follows the switch: html[data-bounce="off"]. */
export function showBounce(on = bounceOn()) {
  document.documentElement.dataset.bounce = on ? "on" : "off";
}
export function setBounce(on: boolean) {
  try { window.localStorage.setItem(BOUNCE_KEY, on ? "on" : "off"); } catch { /* kept for this visit only */ }
  showBounce(on);
}

/**
 * Momentum (owner, 2026-12-12): a pop-up let go mid-pull goes back to rest from `distance` px away, starting at the finger's speed
 * (`velocity`, px/ms, toward rest positive). Let go gently, it settles on the launch spring. Thrown back up, it keeps going past where
 * it rests, further the harder the throw, and springs back down to finish (owner, 2026-12-12: a throw slammed to a dead stop at the top):
 * about 8px past for an easy throw, 15px for a firm one, never more than 36px however hard, then a quick spring home with one small
 * dip below. The run up to the peak starts at the finger's speed and slows evenly to a stop there, so nothing jumps.
 */
export function springFrom(distance: number, velocity: number, fallback: Spring): Spring {
  if (!supported() || !(distance > 0.5)) return fallback;
  if (!(velocity > 0.4) || !bounceOn()) return drawSpring({ ...LAUNCH, launch: Math.max(LAUNCH.launch, (velocity * 1000) / distance) }, { within: 0.5 / distance, cap: 1.02 });
  const past = 36 * Math.tanh(velocity / 2.2);   // px past rest: grows with the throw, eases off toward 36
  const up = Math.min(260, Math.max(110, (2 * (distance + past)) / velocity));   // ms to the peak: starting at the finger's speed, slowing evenly
  return drawBounce(past / distance, up, 0.4 / distance);
}

/**
 * The bounce, as a linear() curve from 0 to 1: a run to `past` beyond the mark (a share of the whole move) that starts fast and slows evenly
 * to a stop there over `up` ms, then a quick spring home (stiffness 700, ratio .55: one small dip, then still, to within `within`).
 */
export function drawBounce(past: number, up: number, within = 0.002): Spring {
  const w0 = Math.sqrt(700), step = 1 / 2000, home: number[] = [];
  let x = past, v = 0, settledAt = 0;   // share of the move beyond the mark
  for (let i = 1; i * step < 1; i += 1) {
    v += (-700 * x - 2 * 0.55 * w0 * v) * step;
    x += v * step;
    home.push(x);
    if (Math.abs(x) > within || Math.abs(v) > 50 * within) settledAt = i;
  }
  const back = Math.max(settledAt, 1) * step * 1000;   // ms
  const total = up + back, points = 72;
  const at = (ms: number) => {
    if (ms <= up) { const u = ms / up; return (1 + past) * (1 - (1 - u) * (1 - u)); }
    return 1 + home[Math.min(home.length - 1, Math.round((ms - up) / (step * 1000)))];
  };
  const samples = Array.from({ length: points + 1 }, (_, k) => at((total * k) / points));
  samples[points] = 1;
  return { easing: `linear(${samples.map((value) => +value.toFixed(4)).join(", ")})`, duration: Math.round(total) };
}

/** A pop-up opening (owner, 2026-12-12: the same bounce as a throw): it rises fast, carries 3% of its rise past where it rests (about
 *  18px for a tall pop-up, 10px for a short one) and springs back, the whole move about half a second. */
export const OPEN_BOUNCE = { past: 0.03, up: 280 };

/**
 * Pushed up past where it rests (owner, 2026-12-12: like an iPhone sheet), a pop-up gives less and less the further the finger goes: the
 * rubber band of an iPhone's scroll view, (1 - 1 / (x × 0.55 / 140 + 1)) × 140. The first 100px of finger lift it about 40px, 200px about
 * 60px, and it never goes past 140px however far. unstretch is the other way round: the finger travel a stretch needs.
 */
export const STRETCH = 140;
export function stretch(travel: number) {
  return (1 - 1 / ((Math.max(0, travel) * 0.55) / STRETCH + 1)) * STRETCH;
}
export function unstretch(lift: number) {
  const share = Math.min(0.99, Math.max(0, lift) / STRETCH);
  return ((1 / (1 - share) - 1) * STRETCH) / 0.55;
}

/**
 * Let go while stretched up `distance` px past its rest, a pop-up settles back down to it: quick, smooth, no bounce below (ratio 1,
 * stiffness 380), starting at the finger's speed (`velocity`, px/ms, downward positive) when it was already on its way down.
 */
export function springUp(distance: number, velocity: number, fallback: Spring): Spring {
  if (!supported() || !(distance > 0.5)) return fallback;
  return drawSpring({ ratio: 1, stiffness: 380, launch: Math.min(40, Math.max(0, (velocity * 1000) / distance)) }, { within: 0.5 / distance, cap: 1.01 });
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
