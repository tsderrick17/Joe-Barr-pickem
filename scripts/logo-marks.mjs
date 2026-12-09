// The yearly logo clean-up's trademark step (owner, 2026-12-09), used by fit-bowl-logos.mjs: a small ®, ™ or © standing apart from a logo is
// cleared before the logo is trimmed and fitted. Kept in its own file so it can be tested without fitting every logo.

/**
 * Clears the small trademark marks (®, ™, ©) a logo carries apart from itself (owner, 2026-12-09: part of the yearly logo clean-up). The
 * drawing is split into pieces (pixels joined to each other). A mark is a tiny piece, or a few tiny pieces close together (the R inside a
 * ®'s ring, the T and M of a ™), with nothing else drawn within a clear gap of it. Only when one or two such marks turn up: more than that
 * is small lettering (a ring of letters), never cleared. A mark sitting on the logo's own backing is part of the drawing and stays.
 * Returns what it cleared, for the log.
 */
export function dropMarks({ data, info }) {
  const { width, height } = info;
  const solid = (p) => data[p * 4 + 3] > 24;
  const label = new Int32Array(width * height).fill(-1);
  const pieces = [];
  for (let start = 0; start < width * height; start++) {
    if (label[start] !== -1 || !solid(start)) continue;
    const piece = { pixels: [], left: width, top: height, right: 0, bottom: 0, ink: 0 };
    const id = pieces.length;
    const stack = [start];
    label[start] = id;
    while (stack.length) {
      const p = stack.pop();
      piece.pixels.push(p);
      piece.ink += data[p * 4 + 3] / 255;
      const x = p % width;
      const y = (p - x) / width;
      piece.left = Math.min(piece.left, x); piece.right = Math.max(piece.right, x);
      piece.top = Math.min(piece.top, y); piece.bottom = Math.max(piece.bottom, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const q = ny * width + nx;
        if (label[q] === -1 && solid(q)) { label[q] = id; stack.push(q); }
      }
    }
    pieces.push(piece);
  }
  if (pieces.length < 2) return [];
  const all = pieces.reduce((box, piece) => ({ left: Math.min(box.left, piece.left), top: Math.min(box.top, piece.top), right: Math.max(box.right, piece.right), bottom: Math.max(box.bottom, piece.bottom), ink: box.ink + piece.ink }), { left: width, top: height, right: 0, bottom: 0, ink: 0 });
  const across = Math.max(all.right - all.left, all.bottom - all.top) + 1;
  const reach = Math.max(2, Math.round(across * 0.012));   // tiny pieces this close are one mark (a ®'s ring and its R)
  const clear = Math.max(1, Math.round(across * 0.004));   // the gap that sets a mark apart from the logo (a hair's breadth: a mark on the logo's backing touches it)
  const tiny = (piece) => piece.ink <= all.ink * 0.005 && Math.max(piece.right - piece.left, piece.bottom - piece.top) + 1 <= across * 0.055;
  // What other pieces lie within reach of a piece (its pixels' neighbourhoods; only ever asked of tiny pieces).
  const neighbours = (index, reach) => {
    const found = new Set();
    const piece = pieces[index];
    for (let y = Math.max(0, piece.top - reach); y <= Math.min(height - 1, piece.bottom + reach); y++) {
      for (let x = Math.max(0, piece.left - reach); x <= Math.min(width - 1, piece.right + reach); x++) {
        const other = label[y * width + x];
        if (other === -1 || other === index || found.has(other)) continue;
        // Within reach of one of this piece's pixels? (Checked against the nearest edge of its box first, then pixel by pixel.)
        if (piece.pixels.some((p) => { const px = p % width; const py = (p - px) / width; return Math.abs(px - x) <= reach && Math.abs(py - y) <= reach; })) found.add(other);
      }
    }
    return found;
  };
  const marks = [];
  const placed = new Set();
  pieces.forEach((piece, index) => {
    if (placed.has(index) || !tiny(piece)) return;
    // Gather the tiny pieces within reach of each other; one big piece within reach makes it part of the drawing.
    const group = [index];
    let attached = false;
    placed.add(index);
    for (let i = 0; i < group.length; i++) {
      for (const other of neighbours(group[i], clear)) if (!tiny(pieces[other])) attached = true;
      for (const other of neighbours(group[i], reach)) if (tiny(pieces[other]) && !placed.has(other)) { placed.add(other); group.push(other); }
    }
    if (attached || group.length > 3) return;
    const box = group.reduce((b, i) => ({ left: Math.min(b.left, pieces[i].left), top: Math.min(b.top, pieces[i].top), right: Math.max(b.right, pieces[i].right), bottom: Math.max(b.bottom, pieces[i].bottom) }), { left: width, top: height, right: 0, bottom: 0 });
    if (Math.max(box.right - box.left, box.bottom - box.top) + 1 > across * 0.06) return;
    marks.push({ group, box });
  });
  // Specks of a pixel or two are not marks; nothing at all is cleared when more than two marks turn up (that is small lettering).
  const real = marks.filter(({ group }) => group.reduce((sum, i) => sum + pieces[i].pixels.length, 0) >= 12);
  if (!real.length || real.length > 2) return [];
  for (const { group } of real) for (const i of group) for (const p of pieces[i].pixels) data[p * 4 + 3] = 0;
  return real.map(({ box }) => ({ left: box.left, top: box.top, width: box.right - box.left + 1, height: box.bottom - box.top + 1 }));
}
