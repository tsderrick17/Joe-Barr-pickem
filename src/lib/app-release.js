/**
 * An app left open on a phone keeps the build it first loaded, so a fix that went live since never reaches it (owner, 2026-12-13: the
 * room's ticker and the snapshot's bends showed the day before's look). Every API answer names the build that is live (X-App-Release);
 * when the room is read again on coming back to the app, a newer build than the one on screen loads the page fresh, once per build.
 */
export const RELEASE_HEADER = "X-App-Release";
const TRIED_KEY = "pickem-release-reload";

/**
 * The build to load fresh for, or null: only when both builds are known, they differ, and this build was not already tried (a reload
 * that still came back old never loops).
 * @param {string | undefined | null} own  the build on screen
 * @param {string | undefined | null} live  the build the server answered from
 * @param {string | undefined | null} tried  the build last reloaded for
 */
export function releaseToLoad(own, live, tried) {
  if (!own || !live || own === live || live === tried) return null;
  return live;
}

/**
 * Loads the page fresh when the answer came from a newer build. Returns whether it did.
 * @param {Response} response
 */
export function reloadForNewRelease(response) {
  try {
    const live = releaseToLoad(process.env.NEXT_PUBLIC_APP_RELEASE, response.headers.get(RELEASE_HEADER), window.sessionStorage.getItem(TRIED_KEY));
    if (!live) return false;
    window.sessionStorage.setItem(TRIED_KEY, live);
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
