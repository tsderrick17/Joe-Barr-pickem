/**
 * How the Commissioner's clubhouse behaves as a place to live in, not just a page:
 *  - the light switch is a mode that is remembered on this device (switch up: opening the app lands in the clubhouse);
 *  - the pop-ups open over the room, each with its own address (#slate, #survivor...) so the phone's back gesture closes it,
 *    a reload comes back to it, and a link to another page opens its pop-up in place instead of leaving the screen.
 */

export const MODE_KEY = "pickem-clubhouse-mode";

/** The real page each pane shows, by its path. */
/** @type {Record<string, string>} */
// The Commissioner's wheel (/admin) drops down from the top of the room (owner, 2026-12-13); its pages (/admin/health...) still open on their own.
const PANE_PATHS = { "/": "standings", "/board": "slate", "/trophy-room": "trophies", "/bowl-pool": "bowl", "/profile": "notifications", "/admin": "commissioner" };
const PANES = ["standings", "slate", "survivor", "trophies", "bowl", "rules", "notifications", "snapshot", "app", "commissioner", "treasurer"];

/**
 * The pane a link opens in place (Notifications is the cloud's pop-up; /clubhouse#treasurer the pane its #hash names), or null when it is a
 * link out of the clubhouse (the Commissioner's own pages).
 * @param {string} href @param {string} origin
 */
export function paneForHref(href, origin) {
  if (String(href).startsWith("#")) return null;   // a jump within the open page (the rules' list of articles), never another page
  let url;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin) return null;
  if (url.pathname === "/clubhouse/rules") return "rules";
  if (url.pathname === "/clubhouse") return paneFromHash(url.hash);
  return PANE_PATHS[url.pathname] ?? null;
}

/**
 * The pane an address's #hash names (#slate), or null for the room itself.
 * @param {string | null | undefined} hash
 */
export function paneFromHash(hash) {
  const name = String(hash ?? "").replace(/^#/, "");
  return PANES.includes(name) ? name : null;
}

/** Whether the clubhouse is the remembered mode on this device. Storage can be blocked, so a failure reads as "classic". */
export function clubhouseModeOn() {
  try { return window.localStorage.getItem(MODE_KEY) === "on"; } catch { return false; }
}

/** @param {boolean} on */
export function setClubhouseMode(on) {
  try { window.localStorage.setItem(MODE_KEY, on ? "on" : "off"); } catch { /* the mode simply is not remembered */ }
  // The page's own mark (set before the first paint by nav-tabs.ts) follows at once, so signing out after a flip finds the right front door.
  if (on) document.documentElement.dataset.clubhouseMode = "1";
  else delete document.documentElement.dataset.clubhouseMode;
}
