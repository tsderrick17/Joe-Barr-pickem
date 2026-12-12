/**
 * The clubhouse's springs (owner, 2026-12-12, after a video on why springs feel alive and flat easing feels cheap). A spring is drawn as a
 * CSS linear() curve sampled from a damped spring (scripts: ratio and stiffness below), so a moving piece launches, carries a little
 * weight past its mark and settles, instead of easing to a dead stop. The same curves live in CSS as --spring-settle / --spring-bounce
 * (81m-clubhouse-finishing.css) for the pieces CSS moves; these are for the pieces script moves. A browser without linear() gets the old
 * curve. Things done many times a minute (switching pop-up tabs, Picks/Sheet) stay instant: the springs are for the bigger moments.
 */

/** Big things (pop-ups, the ticket folding, the save bar): damping ratio .82, stiffness 260. Settles in about half a second, 1% past its mark. */
export const SPRING_SETTLE = "linear(0, 0.018, 0.065, 0.131, 0.209, 0.292, 0.376, 0.458, 0.536, 0.608, 0.673, 0.731, 0.782, 0.826, 0.864, 0.896, 0.922, 0.944, 0.961, 0.975, 0.986, 0.994, 1, 1.005, 1.008, 1.01, 1.011, 1.011, 1.011, 1.01, 1.01, 1.009, 1.008, 1.007, 1.006, 1.005, 1.004, 1.004, 1.003, 1.003, 1)";
export const SPRING_SETTLE_MS = 500;

function supported(curve: string) {
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("transition-timing-function", curve);
}

/** The settle spring and its length, or the old curve and length where the browser cannot draw linear(). */
export function settleSpring(fallback: { easing: string; duration: number }) {
  return supported(SPRING_SETTLE) ? { easing: SPRING_SETTLE, duration: SPRING_SETTLE_MS } : fallback;
}
