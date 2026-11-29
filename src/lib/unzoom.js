/**
 * Undoes a pinch zoom before a pop-up opens (owner, 2026-11-29: zoomed in on the room's boards, a tap opened the board far too big).
 * A phone's browser zooms back out when the page briefly says it may not be zoomed past 1; the page's own setting is put back a moment
 * later, so pinching to zoom still works everywhere.
 */
export function unzoom(win = window, doc = document) {
  const scale = win.visualViewport?.scale ?? 1;
  if (scale <= 1.01) return false;
  const meta = doc.querySelector('meta[name="viewport"]');
  if (!meta) return false;
  const was = meta.getAttribute("content") ?? "";
  const kept = was.split(",").map((part) => part.trim()).filter((part) => part && !/^(initial|maximum)-scale=/.test(part));
  meta.setAttribute("content", [...kept, "initial-scale=1", "maximum-scale=1"].join(", "));
  win.setTimeout(() => meta.setAttribute("content", was), 400);
  return true;
}
