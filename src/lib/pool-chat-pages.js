// @ts-check

/**
 * Whether the pool chat belongs on a page. It is shared across the player-facing pool pages; sign-in, the
 * Commissioner's controls, the clubhouse (which has its own chat sign) and the profile page stay on their own jobs.
 * @param {string | null | undefined} pathname
 */
export function chatShownOn(pathname) {
  const path = pathname ?? "";
  return !(path === "/login" || path.startsWith("/admin") || path.startsWith("/clubhouse") || path.startsWith("/profile"));
}
