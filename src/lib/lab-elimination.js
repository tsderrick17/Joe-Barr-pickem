// The Lab's elimination view: who can still catch the leader in the playoffs, drawn as reach bars. Plain data and arithmetic, no React,
// so the rule the picture shows can be checked on its own. Sample players only (the horse race's season). Nothing here is pool data.
import { LAB_RACE_DAYS, LAB_RACE_FRAMES, LAB_RACE_LANES, LAB_RACE_WEEKS } from "./lab-race.js";

/**
 * The playoff round a game day belongs to, by its name.
 * @param {string} day
 */
function roundOf(day) {
  if (day.startsWith("Wild Card")) return "Wild Card round";
  if (day.startsWith("Divisional")) return "Divisional round";
  if (day.startsWith("Conference")) return "Conference round";
  return "Super Bowl";
}

/**
 * The moments the view can be set to: the start of each playoff game day (the playoffs' rule is measured from the start of the day, so
 * nobody drops out halfway through a slate that could still tie the lead that morning), until the pool is decided.
 */
function buildMoments() {
  const moments = [];
  for (let index = LAB_RACE_WEEKS; index <= LAB_RACE_FRAMES.length; index++) {
    const frame = LAB_RACE_FRAMES[index - 1];
    const day = LAB_RACE_DAYS[index - LAB_RACE_WEEKS];
    const decided = frame.decided || !day;
    const top = Math.max(...Object.values(frame.wins));
    moments.push({
      label: decided ? "Decided" : day.short,
      round: decided ? "Pool decided" : roundOf(day.name),
      left: frame.left,
      leader: top,
      winner: decided ? frame.leaders[0] : null,
      players: LAB_RACE_LANES
        .map((name) => ({ name, wins: frame.wins[name], out: frame.wins[name] + frame.left < top }))
        .sort((a, b) => b.wins - a.wins || LAB_RACE_LANES.indexOf(a.name) - LAB_RACE_LANES.indexOf(b.name)),
    });
    if (decided) break;
  }
  return moments;
}

/** Each moment: its label, its round, the playoff picks still to play, the leader's wins, the winner once decided, and every player (most wins first). */
export const LAB_ELIMINATION_MOMENTS = buildMoments();

/** One scale for every moment, so stepping through the days shows the bars filling and the reach shrinking: the most anyone could reach. */
export const LAB_ELIMINATION_SCALE = Math.max(...LAB_ELIMINATION_MOMENTS[0].players.map((player) => player.wins)) + LAB_ELIMINATION_MOMENTS[0].left;
