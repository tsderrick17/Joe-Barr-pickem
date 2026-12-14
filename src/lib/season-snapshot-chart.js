/**
 * @typedef {Array<{ scores: Array<{ playerId: string, wins: number }> }>} SnapshotWeeks
 * @typedef {(value: number) => number} Scale
 */

/**
 * Fit the timeline to the chart: baseline at the left, latest week at the right.
 * @param {number} weekIndex
 * @param {number} weekCount
 * @param {number} [width]
 * @param {number} [left]
 * @param {number} [right]
 */
export function snapshotX(weekIndex, weekCount, width = 700, left = 48, right = 18) {
  return left + weekIndex * ((width - left - right) / Math.max(1, weekCount));
}

/**
 * Stacking order for lines that share a path: top lane first.
 *
 * A line sits above another if it held the greater total more recently. For each
 * pair, look back from the latest week to the baseline and stop at the first week
 * their totals differ; whoever was higher then goes on top. Comparing each
 * player's totals from newest week to oldest is a single consistent ordering, so
 * lanes never swap mid-chart. Players whose histories are identical keep the
 * order they were given (current standings). A week a player has no score for
 * (an unfinished card) carries their previous total forward.
 *
 * @template {{ id: string }} T
 * @param {Array<{ scores: Array<{ playerId: string, wins: number }> }>} weeks
 * @param {T[]} players
 * @param {Record<string, number>} [baseline]
 * @returns {T[]}
 */
export function snapshotStackOrder(weeks, players, baseline = {}) {
  const timelines = new Map(players.map((player) => [player.id, [baseline[player.id] ?? 0]]));
  for (const week of weeks) {
    const scores = new Map(week.scores.map((score) => [score.playerId, score.wins]));
    for (const player of players) {
      const line = /** @type {number[]} */ (timelines.get(player.id));
      line.push(scores.get(player.id) ?? line[line.length - 1]);
    }
  }
  return players
    .map((player, index) => ({ player, index, line: /** @type {number[]} */ (timelines.get(player.id)) }))
    .sort((a, b) => {
      for (let week = a.line.length - 1; week >= 0; week -= 1) {
        if (a.line[week] !== b.line[week]) return b.line[week] - a.line[week];
      }
      return a.index - b.index;
    })
    .map((entry) => entry.player);
}

/**
 * What is written under a week's line: a regular week's number, or a playoff round's name in full, on one line or two
 * (WILD / CARD, DIVISIONAL, CONF / CHAMP, SUPER / BOWL) so four rounds sit side by side without a name
 * cut short or touching its neighbor.
 * @param {string} label  the scoring period's name
 * @returns {string[]}
 */
export function snapshotWeekLines(label) {
  const week = label.match(/week\s*(\d+)/i);
  if (week) return [week[1]];
  const words = label.replace(/\b(round|playoffs?)\b/gi, " ").replace(/\bconference\b/gi, "Conf").replace(/\bchampionships?\b/gi, "Champ").trim().split(/\s+/).filter(Boolean);
  return words.length ? words.slice(0, 2).map((word) => word.toUpperCase()) : [label.slice(0, 10).toUpperCase()];
}

/**
 * About how wide a word is in the 10px bold capitals under the chart, in pixels: enough to tell which names fit side by side.
 * @param {string} text
 */
const snapshotTextWidth = (text) => text.length * 6.8;

/**
 * The playoff game days that belong to one round, side by side: [{ label, first, last }] with the positions of its first and
 * last day. The round's name is written once under all of them.
 * @param {Array<{ label: string }>} weeks
 */
export function snapshotRoundGroups(weeks) {
  /** @type {Array<{ label: string, first: number, last: number }>} */
  const groups = [];
  weeks.forEach((week, index) => {
    const latest = groups.at(-1);
    if (latest && latest.label === week.label) latest.last = index;
    else groups.push({ label: week.label, first: index, last: index });
  });
  return groups;
}

/**
 * A round's name under its game days: on one line when it fits in the room its days give it (and, for the last round, in the
 * room left at the chart's edge, since its name is centered under its day), otherwise one word to a line.
 * @param {string} label  the scoring period's name
 * @param {number} room  the width of the round's days, in pixels
 * @param {number} [edgeRoom]  the room on either side of the name at the chart's edge
 * @returns {string[]}
 */
export function snapshotRoundLines(label, room, edgeRoom = Infinity) {
  const words = snapshotWeekLines(label);
  const width = snapshotTextWidth(words.join(" "));
  return words.length > 1 && width + 12 <= room && width / 2 <= edgeRoom ? [words.join(" ")] : words;
}

/**
 * Lower-ranked colors are painted widest first; leaders remain visible inside.
 * @param {SnapshotWeeks} weeks
 * @param {Array<{ id: string }>} standings
 * @param {Record<string, number>} [startWinsById]
 */
export function snapshotLayers(weeks, standings, startWinsById = {}) {
  /** @type {Array<{ weekIndex: number, from: number, to: number, playerIds: string[] }>} */
  const segments = [];
  let previous = new Map(standings.map((player) => [player.id, startWinsById[player.id] ?? 0]));

  for (const [weekIndex, week] of weeks.entries()) {
    const current = new Map(week.scores.map((score) => [score.playerId, score.wins]));
    /** @type {Map<string, string[]>} */
    const bySegment = new Map();

    for (const player of standings) {
      if (!current.has(player.id)) continue;
      const from = previous.get(player.id);
      const to = current.get(player.id);
      if (from !== undefined) {
        const segmentKey = `${from}:${to}`;
        bySegment.set(segmentKey, [...(bySegment.get(segmentKey) ?? []), player.id]);
      }
    }

    for (const [key, playerIds] of bySegment) {
      const [from, to] = key.split(":").map(Number);
      segments.push({ weekIndex, from, to, playerIds: playerIds.reverse() });
    }
    previous = current;
  }

  return { segments };
}

/**
 * Each player's line as a ribbon, one lane wide. Lines on the same total stack side by side in touching lanes, so none hides another,
 * and the chart stays as straight as the scores (owner, 2026-11-22):
 *  - a flat week is perfectly flat: a player who wins nothing keeps one lane from the week's start to its end, and for as long as they
 *    stay on that total, however many others arrive or leave around them;
 *  - only lines that are really there are stacked: a lane is given among the players on that total at that week, and those already
 *    sitting there keep theirs, so a line passing through never nudges them;
 *  - a bundle keeps its order: lanes go in stacking order (current leaders above), and with nobody settled on a total the bundle is
 *    centered on it.
 * Each week is one straight band between the player's lane at the start and at the end, so a line bends only at week boundaries.
 * At `start`, the first week the chart shows, every line begins from its score as a single point, so players who share a score fan out
 * of one point (the whole season: everyone from zero).
 * @param {SnapshotWeeks} weeks
 * @param {Array<{ id: string }>} standings
 * @param {Record<string, number>} baseline
 * @param {Scale} x
 * @param {Scale} y
 * @param {number} [thickness]
 * @param {number} [start]
 */
export function snapshotRibbons(weeks, standings, baseline, x, y, thickness = 3, start = 0) {
  const order = standings.map((player) => player.id);
  /** A total or lane known to be there. @type {(map: Map<string, number>, id: string) => number} */
  const known = (map, id) => /** @type {number} */ (map.get(id));
  const totals = [new Map(order.map((id) => [id, baseline[id] ?? 0])), ...weeks.map((week) => new Map(week.scores.map((score) => [score.playerId, score.wins])))];
  const flat = (/** @type {number} */ k, /** @type {string} */ id) => k >= 0 && k < weeks.length && totals[k].has(id) && totals[k + 1].has(id) && totals[k].get(id) === totals[k + 1].get(id);
  // The lanes nearest the total that are still free, top first; with nobody settled there, centered on it.
  const allocate = (/** @type {number} */ count, /** @type {number[]} */ taken) => {
    if (count === 0) return [];
    if (taken.length === 0) return Array.from({ length: count }, (_, index) => index - (count - 1) / 2);
    /** @type {number[]} */
    const free = [];
    for (let step = -60; step <= 60; step++) {
      const lane = taken[0] + step;
      if (taken.every((other) => Math.abs(other - lane) > 1 - 1e-9)) free.push(lane);
    }
    return free.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b).slice(0, count).sort((a, b) => a - b);
  };
  /** @type {Map<string, number>} */
  const settled = new Map();   // a player's lane while they stay on one total
  const lanes = totals.map((total, k) => {
    /** @type {Map<number, string[]>} */
    const byWins = new Map();
    for (const id of order) if (total.has(id)) byWins.set(known(total, id), [...(byWins.get(known(total, id)) ?? []), id]);
    /** @type {Map<string, number>} */
    const lane = new Map();
    for (const ids of byWins.values()) {
      // Whoever has been sitting on this total keeps their lane; a player settling here makes room only for those staying on too
      // (one on their way out just crosses at this point), so a line settles on its total itself when nobody else stays there.
      const sitting = ids.filter((id) => flat(k - 1, id) && settled.has(id));
      sitting.forEach((id) => lane.set(id, known(settled, id)));
      const taken = sitting.filter((id) => flat(k, id)).map((id) => known(settled, id));
      const arriving = ids.filter((id) => !lane.has(id) && flat(k, id));
      allocate(arriving.length, taken).forEach((at, index) => { lane.set(arriving[index], at); settled.set(arriving[index], at); taken.push(at); });
      sitting.filter((id) => !flat(k, id)).forEach((id) => taken.push(known(settled, id)));
      const passing = ids.filter((id) => !lane.has(id));
      allocate(passing.length, taken).forEach((at, index) => lane.set(passing[index], at));
      for (const id of ids) if (!flat(k, id)) settled.delete(id);
    }
    return lane;
  });
  const at = (/** @type {number} */ k, /** @type {string} */ id) => {
    const middle = y(known(totals[k], id));
    if (k === start) return { top: middle, bottom: middle };
    const top = middle + known(lanes[k], id) * thickness - thickness / 2;
    return { top, bottom: top + thickness };
  };
  const ribbons = snapshotLayers(weeks, standings, baseline).segments.flatMap((segment) => [...segment.playerIds].reverse().map((playerId) => ({
    playerId,
    weekIndex: segment.weekIndex,
    /** @type {Array<{ x: number, top: number, bottom: number, slopeTop?: number, slopeBottom?: number }>} */
    points: [{ x: x(segment.weekIndex), ...at(segment.weekIndex, playerId) }, { x: x(segment.weekIndex + 1), ...at(segment.weekIndex + 1, playerId) }],
  })));
  // Each week is painted as its own piece, so each piece carries the slope its line has at either end, worked out over the player's
  // whole run of weeks: a rounded piece then meets the next one on the same curve, and the bend is rounded where the weeks join.
  /** @type {Map<string, typeof ribbons>} */
  const byPlayer = new Map();
  for (const ribbon of ribbons) byPlayer.set(ribbon.playerId, [...(byPlayer.get(ribbon.playerId) ?? []), ribbon]);
  for (const pieces of byPlayer.values()) {
    pieces.sort((a, b) => a.weekIndex - b.weekIndex);
    for (let first = 0; first < pieces.length;) {
      let last = first;
      while (last + 1 < pieces.length && pieces[last + 1].weekIndex === pieces[last].weekIndex + 1) last += 1;
      const run = pieces.slice(first, last + 1);
      const ends = [run[0].points[0], ...run.map((piece) => piece.points[1])];
      const tops = monotoneTangents(ends.map((point) => /** @type {[number, number]} */ ([point.x, point.top])));
      const bottoms = monotoneTangents(ends.map((point) => /** @type {[number, number]} */ ([point.x, point.bottom])));
      run.forEach((piece, index) => piece.points.forEach((point, end) => {
        point.slopeTop = tops[index + end];
        point.slopeBottom = bottoms[index + end];
      }));
      first = last + 1;
    }
  }
  return ribbons;
}

/**
 * A filled strip, including inset bevel strips that never extend outside it. Rounded, a strip whose points carry their line's slopes
 * (one week, from `snapshotRibbons`) curves to meet the weeks either side of it; one without them is rounded through its own points.
 * @param {Array<{ x: number, top: number, bottom: number, slopeTop?: number, slopeBottom?: number }>} points
 * @param {number} [upper]
 * @param {number} [lower]
 * @param {boolean} [round]
 */
export function snapshotRibbonPath(points, upper = 0, lower = 1, round = false) {
  const edge = (/** @type {number} */ fraction) => points.map((point) => /** @type {[number, number]} */ ([point.x, point.top + (point.bottom - point.top) * fraction]));
  if (round && points.length === 2 && points.every((point) => point.slopeTop !== undefined && point.slopeBottom !== undefined)) {
    const [a, b] = points, third = (b.x - a.x) / 3;
    const y = (/** @type {typeof a} */ point, /** @type {number} */ fraction) => point.top + (point.bottom - point.top) * fraction;
    const slope = (/** @type {typeof a} */ point, /** @type {number} */ fraction) => /** @type {number} */ (point.slopeTop) + (/** @type {number} */ (point.slopeBottom) - /** @type {number} */ (point.slopeTop)) * fraction;
    const ya = y(a, upper), yb = y(b, upper), za = y(a, lower), zb = y(b, lower);
    return `M${r2(a.x)},${r2(ya)} C${r2(a.x + third)},${r2(ya + slope(a, upper) * third)} ${r2(b.x - third)},${r2(yb - slope(b, upper) * third)} ${r2(b.x)},${r2(yb)}`
      + ` L${r2(b.x)},${r2(zb)} C${r2(b.x - third)},${r2(zb - slope(b, lower) * third)} ${r2(a.x + third)},${r2(za + slope(a, lower) * third)} ${r2(a.x)},${r2(za)} Z`;
  }
  if (round) return `${roundedEdge(edge(upper), "M")} ${roundedEdge(edge(lower).reverse(), "L")} Z`;
  const straight = (/** @type {Array<[number, number]>} */ pairs) => pairs.map(([x, y]) => `${x},${y}`);
  return `M${straight(edge(upper)).join(" L")} L${straight(edge(lower).reverse()).join(" L")} Z`;
}

/**
 * @param {number} value
 */
const r2 = (value) => Math.round(value * 100) / 100;

/**
 * One edge of a ribbon with its bends rounded (monotone cubic, Fritsch-Carlson): the curve passes through every week's point and
 * never swings above or below the totals on either side of a bend, so a rounded line never shows a score nobody had. Flat
 * stretches stay flat. Works in either direction along x (the ribbon's lower edge is drawn back to front).
 * @param {Array<[number, number]>} pairs  the edge's points, in drawing order
 * @param {"M" | "L"} lead  how the edge starts: a move (the ribbon's first edge) or a line on from the other edge
 */
export function roundedEdge(pairs, lead) {
  const n = pairs.length;
  if (n === 0) return "";
  const start = `${lead}${r2(pairs[0][0])},${r2(pairs[0][1])}`;
  if (n < 3) return [start, ...pairs.slice(1).map(([x, y]) => `L${r2(x)},${r2(y)}`)].join(" ");
  const tangent = monotoneTangents(pairs);
  const parts = [start];
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pairs[i], [x1, y1] = pairs[i + 1], third = (x1 - x0) / 3;
    parts.push(`C${r2(x0 + third)},${r2(y0 + tangent[i] * third)} ${r2(x1 - third)},${r2(y1 - tangent[i + 1] * third)} ${r2(x1)},${r2(y1)}`);
  }
  return parts.join(" ");
}

/**
 * The slope at each point of a line rounded through them (Fritsch-Carlson): zero at a peak, a dip or the end of a flat stretch, and never
 * so steep that the curve swings past the points either side.
 * @param {Array<[number, number]>} pairs
 * @returns {number[]}
 */
function monotoneTangents(pairs) {
  const n = pairs.length;
  if (n < 2) return pairs.map(() => 0);
  /** @type {number[]} */
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pairs[i + 1][0] - pairs[i][0]);
    slope.push(dx[i] === 0 ? 0 : (pairs[i + 1][1] - pairs[i][1]) / dx[i]);
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i += 1) tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue; }
    const a = tangent[i] / slope[i], b = tangent[i + 1] / slope[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); tangent[i] = t * a * slope[i]; tangent[i + 1] = t * b * slope[i]; }
  }
  return tangent;
}

/**
 * How many columns the player key uses so its rows come out even: as many as fit across, then the fewest that still
 * need the same number of rows. Eleven names that would fit eight to a row go six and five, not eight and three.
 * @param {number} count  names in the key
 * @param {number} width  room across, in pixels
 * @param {number} minItem  the narrowest a name's box may be
 * @param {number} gap  space between boxes
 */
export function snapshotKeyColumns(count, width, minItem, gap) {
  const fit = Math.max(1, Math.floor((width + gap) / (minItem + gap)));
  const rows = Math.max(1, Math.ceil(count / fit));
  return Math.max(1, Math.ceil(count / rows));
}

/**
 * Where a drag of the graph settles the 6-week view: the week boundary nearest the pointer, never past either end.
 * @param {number} target  the wanted scroll position, in pixels
 * @param {number} step  pixels per week
 * @param {number} furthest  the most the chart can scroll
 */
export function snapshotRailStop(target, step, furthest) {
  if (!(step > 0)) return 0;
  return Math.min(Math.max(0, furthest), Math.max(0, Math.round(target / step) * step));
}

/**
 * The lowest and highest totals the shown players reach between two points of the timeline, measured in weeks from the
 * baseline (0) and allowed to fall between weeks: where a line crosses an edge of the view counts, so the range moves
 * smoothly as the view scrolls. A week a player has no score for carries their previous total forward.
 * @param {Array<{ scores: Array<{ playerId: string, wins: number }> }>} weeks
 * @param {Array<{ id: string }>} players
 * @param {Record<string, number>} baseline
 * @param {number} from
 * @param {number} to
 */
export function snapshotWindowRange(weeks, players, baseline, from, to) {
  const last = weeks.length;
  const start = Math.max(0, Math.min(from, to, last));
  const end = Math.min(last, Math.max(from, to, 0));
  let min = Infinity;
  let max = -Infinity;
  for (const player of players) {
    const line = [baseline[player.id] ?? 0];
    for (const week of weeks) {
      const score = week.scores.find((entry) => entry.playerId === player.id);
      line.push(score ? score.wins : line[line.length - 1]);
    }
    const at = (/** @type {number} */ point) => {
      const below = Math.floor(point);
      const above = Math.min(last, below + 1);
      return line[below] + (line[above] - line[below]) * (point - below);
    };
    for (const value of [at(start), at(end), ...line.slice(Math.ceil(start), Math.floor(end) + 1)]) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  return min === Infinity ? { min: 0, max: 0 } : { min, max };
}

/**
 * The six-week stretch the 6 Wk axis is for, from how far the chart is scrolled. The stretch is always a full window
 * inside the season: pulling past either end (the bounce on a phone) still counts as the first or the latest six
 * weeks, never a shorter piece. Between the ends it follows the scroll to a twentieth of a week.
 * @param {number} scrollLeft
 * @param {number} step  pixels per week
 * @param {number} weekCount
 * @param {number} windowWeeks
 */
export function snapshotStretch(scrollLeft, step, weekCount, windowWeeks) {
  const latest = Math.max(0, weekCount - windowWeeks);
  const from = Math.min(latest, Math.max(0, Math.round((scrollLeft / step) * 20) / 20));
  return { from, to: from + windowWeeks };
}

/** How many even gaps an axis may split into, most first: never more than six lines. */
const GAP_COUNTS = [5, 4, 3, 2, 1];
/**
 * @param {number} span
 */
const gapsFor = (span) => GAP_COUNTS.find((gaps) => span % gaps === 0) ?? 1;

/**
 * The wins axis. The bottom line is the lowest score shown (zero for the whole regular season, where everyone starts)
 * and the top line is one or two wins over the leader, never on it. Every line is numbered and evenly spaced in whole
 * wins, six lines at most: of the two possible tops, the one that splits into more lines (the nearer one on a tie).
 * @param {number} min
 * @param {number} max
 * @param {boolean} fromZero
 */
export function snapshotAxis(min, max, fromZero) {
  const low = fromZero ? 0 : Math.max(0, Math.floor(min));
  const near = Math.floor(max) + 1 - low;
  const span = gapsFor(near + 1) > gapsFor(near) ? near + 1 : near;
  return { low, ceiling: low + span, tickStep: span / gapsFor(span) };
}

/**
 * The wins axis with room for the chalkboard's legend (owner, 2026-12-13: it still covered lines when no clear spot was left). The axis
 * as `snapshotAxis` draws it when the legend fits clear of every line; otherwise a little more room over the leader (or, when the axis
 * does not start at zero, under the lowest line), a win at a time, until it does, giving up at about half as much again. With no fit,
 * the axis as drawn.
 * @param {number} min
 * @param {number} max
 * @param {boolean} fromZero
 * @param {(axis: { low: number, ceiling: number, tickStep: number }) => boolean} fits
 */
export function snapshotAxisWithRoom(min, max, fromZero, fits) {
  const base = snapshotAxis(min, max, fromZero);
  if (fits(base)) return base;
  const tried = new Set([`${base.low}:${base.ceiling}`]);
  const most = Math.ceil((base.ceiling - base.low) / 2);
  for (let extra = 1; extra <= most; extra += 1) {
    const choices = [snapshotAxis(min, max + extra, fromZero)];
    if (!fromZero && Math.floor(min) - extra >= 0) choices.push(snapshotAxis(min - extra, max, fromZero));
    for (const axis of choices) {
      const key = `${axis.low}:${axis.ceiling}`;
      if (tried.has(key)) continue;
      tried.add(key);
      if (fits(axis)) return axis;
    }
  }
  return base;
}

/** A pool this size or smaller opens its Season Snapshot with everyone on it; a bigger one opens on you and the top five. */
export const SNAPSHOT_ALL_UP_TO = 8;

/**
 * Who a quick choice over the Season Snapshot's key shows. Top 5 is the top five and anyone tied with fifth (owner, 2026-11-25), so a
 * tie is never split by the order the key happens to list them in.
 * @param {"top5" | "me-top5" | "all" | "none"} preset
 * @param {string[]} ranked  every player's id, best first
 * @param {string | null | undefined} viewerId  you (added to the top five by "me-top5")
 * @param {Map<string, number> | Record<string, number>} [totals]  each player's total, to find the ties at fifth
 * @returns {Set<string>}
 */
export function snapshotPreset(preset, ranked, viewerId, totals) {
  if (preset === "all") return new Set(ranked);
  if (preset === "none") return new Set();
  const totalOf = (/** @type {string} */ id) => (totals instanceof Map ? totals.get(id) : totals?.[id]);
  const fifth = ranked.length > 5 ? totalOf(ranked[4]) : undefined;
  const top = new Set(fifth === undefined ? ranked.slice(0, 5) : ranked.filter((id, index) => index < 5 || totalOf(id) === fifth));
  if (preset === "me-top5" && viewerId && ranked.includes(viewerId)) top.add(viewerId);
  return top;
}

/** How far from a line a finger can land and still pick it (px): about a fingertip (owner, 2026-12-02: hitting a 3px line took dozens of taps). */
export const SNAPSHOT_TAP_REACH = 24;

/**
 * The line a tap is for: the one passing nearest the tapped point, measured straight up or down at the tapped spot (where the line is at
 * that x), within reach. Lines drawn later sit on top, so on a tie the later one wins, as the eye would pick it. Null when none is near.
 * @param {Array<{ playerId: string, points: Array<{ x: number, top: number, bottom: number }> }>} ribbons in the order they are drawn
 * @param {number} px @param {number} py @param {number} [reach]
 * @returns {string | null}
 */
export function snapshotNearestLine(ribbons, px, py, reach = SNAPSHOT_TAP_REACH) {
  let best = null, bestDistance = reach;
  for (const ribbon of ribbons) {
    const [a, b] = ribbon.points;
    const span = b.x - a.x;
    // A tap just past either end of a segment still counts for it (the first and last weeks, and a tap between two segments' ends).
    if (px < Math.min(a.x, b.x) - reach / 2 || px > Math.max(a.x, b.x) + reach / 2) continue;
    const t = span === 0 ? 0 : Math.min(1, Math.max(0, (px - a.x) / span));
    const middle = (a.top + a.bottom) / 2 + t * ((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2);
    const distance = Math.hypot(Math.abs(py - middle), Math.max(0, Math.min(a.x, b.x) - px, px - Math.max(a.x, b.x)));
    if (distance <= bestDistance) { best = ribbon.playerId; bestDistance = distance; }
  }
  return best;
}

/**
 * The 6 Wk view's "Start at 0" (owner, 2026-12-09): every player's line starts at zero at the stretch's first week, so the chart shows who
 * won the most in those six weeks. Each total becomes its wins less the player's total at week `start` (the baseline when `start` is 0,
 * else their last known total at or before that week); weeks before the stretch go below zero, off the left of the view.
 * @param {Array<{ scores: Array<{ playerId: string, wins: number }> }>} weeks
 * @param {Record<string, number>} baseline
 * @param {number} start  whole weeks from the baseline
 */
export function snapshotFromZero(weeks, baseline, start) {
  /** @type {Map<string, number>} */
  const base = new Map(Object.entries(baseline));
  for (const week of weeks.slice(0, Math.max(0, start))) for (const score of week.scores) base.set(score.playerId, score.wins);
  const less = (/** @type {string} */ id, /** @type {number} */ wins) => wins - (base.get(id) ?? 0);
  const ids = new Set([...Object.keys(baseline), ...weeks.flatMap((week) => week.scores.map((score) => score.playerId))]);
  return {
    baseline: Object.fromEntries([...ids].map((id) => [id, less(id, baseline[id] ?? 0)])),
    weeks: weeks.map((week) => ({ ...week, scores: week.scores.map((score) => ({ ...score, wins: less(score.playerId, score.wins) })) })),
  };
}

/** The corners the chalkboard's legend may sit in, in the order it prefers them when several are clear. */
export const LEGEND_CORNERS = /** @type {const} */ (["top-left", "top-right", "bottom-right", "bottom-left"]);

/**
 * Where the chalkboard's legend goes, and in which shape (owner, 2026-12-13: it covered lines in the 6 Wk view, and must never go away).
 * Each shape in turn (one column, then two): the first corner of the plot no line runs through, else the open spot with the most room
 * around it (the nearest a corner when several have the same). With no open room for any shape, the last shape (two columns) wherever it
 * covers the least line.
 * Given where it is now (`held`), it stays put, in the same shape, while that spot is still clear; failing that it tries its own shape
 * first. So sliding the 6 Wk view week to week does not flip it between one column and two (owner, 2026-12-13: "strange behavior").
 * @param {{ left: number, top: number, right: number, bottom: number }} plot  the plot's area, in the same pixels as the points
 * @param {Array<{ width: number, height: number }>} shapes  the legend's size in each shape, the preferred first
 * @param {Array<[number, number]>} points  points along the lines on screen
 * @param {number} [gap]  room kept around the box: a line that close counts as covered
 * @param {{ shape: number, left: number, top: number } | null} [held]  where the legend is now, and in which shape
 * @returns {{ shape: number, corner: typeof LEGEND_CORNERS[number] | null, left: number, top: number, clear: boolean }}
 */
export function snapshotLegendSpot(plot, shapes, points, gap = 4, held = null) {
  // The points binned into a grid of small cells, summed so any box's count is four lookups.
  const cell = 2, columns = Math.max(1, Math.ceil((plot.right - plot.left) / cell) + 1), rows = Math.max(1, Math.ceil((plot.bottom - plot.top) / cell) + 1);
  const sums = new Float64Array((columns + 1) * (rows + 1));
  for (const [x, y] of points) {
    const column = Math.floor((x - plot.left) / cell), row = Math.floor((y - plot.top) / cell);
    if (column >= 0 && column < columns && row >= 0 && row < rows) sums[(row + 1) * (columns + 1) + column + 1] += 1;
  }
  for (let row = 1; row <= rows; row += 1) for (let column = 1; column <= columns; column += 1) {
    const at = row * (columns + 1) + column;
    sums[at] += sums[at - 1] + sums[at - columns - 1] - sums[at - columns - 2];
  }
  /** Points within a box (and `room` around it), counting only those inside the plot. */
  const count = (/** @type {number} */ left, /** @type {number} */ top, /** @type {{ width: number, height: number }} */ size, /** @type {number} */ room) => {
    const clamp = (/** @type {number} */ value, /** @type {number} */ most) => Math.max(0, Math.min(most, value));
    const c0 = clamp(Math.floor((left - room - plot.left) / cell), columns), c1 = clamp(Math.ceil((left + size.width + room - plot.left) / cell), columns);
    const r0 = clamp(Math.floor((top - room - plot.top) / cell), rows), r1 = clamp(Math.ceil((top + size.height + room - plot.top) / cell), rows);
    return sums[r1 * (columns + 1) + c1] - sums[r0 * (columns + 1) + c1] - sums[r1 * (columns + 1) + c0] + sums[r0 * (columns + 1) + c0];
  };
  const corners = (/** @type {{ width: number, height: number }} */ size) => LEGEND_CORNERS.map((corner) => ({
    corner, left: corner.endsWith("left") ? plot.left : Math.max(plot.left, plot.right - size.width), top: corner.startsWith("top") ? plot.top : Math.max(plot.top, plot.bottom - size.height),
  }));
  const step = 6;
  const keeps = held && held.shape >= 0 && held.shape < shapes.length ? held : null;
  if (keeps) {
    const size = shapes[keeps.shape];
    const inside = keeps.left >= plot.left - 0.5 && keeps.top >= plot.top - 0.5 && keeps.left + size.width <= plot.right + 0.5 && keeps.top + size.height <= plot.bottom + 0.5;
    if (inside && count(keeps.left, keeps.top, size, gap) === 0) {
      const corner = corners(size).find((spot) => Math.abs(spot.left - keeps.left) < 0.5 && Math.abs(spot.top - keeps.top) < 0.5)?.corner ?? null;
      return { shape: keeps.shape, corner, left: keeps.left, top: keeps.top, clear: true };
    }
  }
  const order = keeps ? [keeps.shape, ...shapes.map((_, index) => index).filter((index) => index !== keeps.shape)] : shapes.map((_, index) => index);
  for (const shape of order) {
    const size = shapes[shape];
    const clear = corners(size).find((spot) => count(spot.left, spot.top, size, gap) === 0);
    if (clear) return { shape, ...clear, clear: true };
    // Anywhere else in the plot, every few pixels: the open spot with the most room around it.
    const maxLeft = plot.right - size.width, maxTop = plot.bottom - size.height;
    /** @type {{ left: number, top: number, room: number, edge: number } | null} */
    let best = null;
    for (let top = plot.top; top <= maxTop; top += step) for (let left = plot.left; left <= maxLeft; left += step) {
      if (count(left, top, size, gap) > 0) continue;
      let room = gap;
      while (room < 40 && count(left, top, size, room + 4) === 0) room += 4;
      const edge = Math.min(left - plot.left, maxLeft - left) + Math.min(top - plot.top, maxTop - top);
      if (!best || room > best.room || (room === best.room && edge < best.edge)) best = { left, top, room, edge };
    }
    if (best) return { shape, corner: null, left: best.left, top: best.top, clear: true };
  }
  // No open room for any shape: the last shape where it covers the least line (a corner first when it ties).
  const shape = shapes.length - 1, size = shapes[shape];
  let least = corners(size).map((spot) => ({ ...spot, covered: count(spot.left, spot.top, size, gap) })).reduce((a, b) => (b.covered < a.covered ? b : a));
  for (let top = plot.top; top <= plot.bottom - size.height; top += step) for (let left = plot.left; left <= plot.right - size.width; left += step) {
    const covered = count(left, top, size, gap);
    if (covered < least.covered) least = { corner: /** @type {typeof least.corner} */ (/** @type {unknown} */ (null)), left, top, covered };
  }
  return { shape, corner: least.corner, left: least.left, top: least.top, clear: false };
}

/**
 * Points along both edges of every ribbon, every few pixels across, as the ribbons are drawn (a rounded piece is the same curve
 * `snapshotRibbonPath` draws): what the chalkboard's legend keeps clear of, worked out from the lines' places rather than read
 * off the screen, so the legend can move the moment the lines start to.
 * @param {Array<{ points: Array<{ x: number, top: number, bottom: number, slopeTop?: number, slopeBottom?: number }> }>} ribbons
 * @param {number} from  the leftmost x wanted
 * @param {number} to  the rightmost x wanted
 * @param {boolean} [round]
 * @param {number} [every]  pixels between points
 * @returns {Array<[number, number]>}
 */
export function snapshotRibbonSamples(ribbons, from, to, round = false, every = 5) {
  /** @type {Array<[number, number]>} */
  const out = [];
  for (const { points } of ribbons) {
    for (let index = 0; index + 1 < points.length; index += 1) {
      const a = points[index], b = points[index + 1];
      if (Math.max(a.x, b.x) < from || Math.min(a.x, b.x) > to) continue;
      const curved = round && points.length === 2 && a.slopeTop !== undefined && a.slopeBottom !== undefined && b.slopeTop !== undefined && b.slopeBottom !== undefined;
      const third = (b.x - a.x) / 3, count = Math.max(1, Math.ceil(Math.abs(b.x - a.x) / every));
      for (const [ya, yb, sa, sb] of /** @type {Array<[number, number, number, number]>} */ ([[a.top, b.top, a.slopeTop ?? 0, b.slopeTop ?? 0], [a.bottom, b.bottom, a.slopeBottom ?? 0, b.slopeBottom ?? 0]])) {
        for (let step = 0; step <= count; step += 1) {
          const t = step / count, x = a.x + (b.x - a.x) * t;
          if (x < from || x > to) continue;
          const u = 1 - t;
          const y = curved ? u * u * u * ya + 3 * u * u * t * (ya + sa * third) + 3 * u * t * t * (yb - sb * third) + t * t * t * yb : ya + (yb - ya) * t;
          out.push([x, y]);
        }
      }
    }
  }
  return out;
}

/**
 * A ribbon's points part way from one shape to another (\`t\` from 0 to 1), for the lines gliding to their new places when a switch
 * changes the chart (owner, 2026-12-13). Both shapes have a point for each end of the week.
 * @param {Array<{ x: number, top: number, bottom: number, slopeTop?: number, slopeBottom?: number }>} from
 * @param {Array<{ x: number, top: number, bottom: number, slopeTop?: number, slopeBottom?: number }>} to
 * @param {number} t
 */
export function snapshotMixPoints(from, to, t) {
  const mix = (/** @type {number | undefined} */ a, /** @type {number | undefined} */ b) => (a === undefined || b === undefined ? b : a + (b - a) * t);
  return to.map((end, index) => {
    const start = from[index] ?? end;
    return { x: /** @type {number} */ (mix(start.x, end.x)), top: /** @type {number} */ (mix(start.top, end.top)), bottom: /** @type {number} */ (mix(start.bottom, end.bottom)), slopeTop: mix(start.slopeTop, end.slopeTop), slopeBottom: mix(start.slopeBottom, end.slopeBottom) };
  });
}
