// An email picture's stored name carries its size (…/summary-760x963.png), so the email can say how tall the picture will be before it arrives:
// the mail app keeps the space for it and the text below does not jump when it loads (owner, 2026-12-15: the pictures seemed slow to load).

/**
 * @param {string} kind
 * @param {number} width
 * @param {number} height
 */
export function artworkFileName(kind, width, height) {
  return `${kind}-${width}x${height}.png`;
}

/**
 * The size a picture's address carries, or null (an older picture, or one drawn on request).
 * @param {string | null | undefined} address
 * @returns {{ width: number, height: number } | null}
 */
export function artworkSizeFrom(address) {
  const match = /-(\d{2,5})x(\d{2,5})\.png(?:$|\?)/.exec(String(address ?? ""));
  if (!match) return null;
  const width = Number(match[1]), height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * The height attribute for a picture shown `shownWidth` wide, or null when its size is unknown.
 * @param {string | null | undefined} address
 * @param {number} shownWidth
 */
export function artworkShownHeight(address, shownWidth) {
  const size = artworkSizeFrom(address);
  return size ? Math.round((shownWidth * size.height) / size.width) : null;
}
