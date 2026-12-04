/**
 * The id each production build carries so a phone still showing an old build is told on its next tap. Vercel refuses an id longer than
 * 32 characters (a whole commit hash is 40) and refuses an id it has seen before, so a redeploy of the same commit (as after adding a
 * secret) needs its own: the first twelve of the commit, then a piece of Vercel's own id for this deployment. None outside Vercel (tests,
 * local builds).
 * @param {string | undefined} commit
 * @param {string | undefined} [deployment] Vercel's id for this deployment ("dpl_…"), when Vercel gives one
 */
export function deploymentIdFor(commit, deployment) {
  const id = (commit ?? "").trim().slice(0, 12);
  if (!id) return undefined;
  const own = (deployment ?? "").trim().replace(/^dpl_/, "").replace(/[^A-Za-z0-9]/g, "");
  return own ? `${id}-${own}`.slice(0, 32) : id;
}
