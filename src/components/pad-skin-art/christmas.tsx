import { fixed, Gradient, Glow, type Point, type Ids } from "./shared";

/** The Christmas skin's art: fir garland and wreath needles, snowflakes, baubles and the gradients they use. Decoration only. */

/** Short needles along a run of points, both sides of the line, for fir garland and the wreath. */
function needles(points: Array<{ at: Point; angle: number }>, length: number, spreads: number[]) {
  let path = "";
  for (const { at: [x, y], angle } of points) {
    for (const side of [-1, 1]) {
      for (const spread of spreads) {
        const direction = angle + side * spread;
        path += `M${fixed(x)} ${fixed(y)}l${fixed(Math.cos(direction) * length)} ${fixed(Math.sin(direction) * length)}`;
      }
    }
  }
  return path;
}

/** Points along a quadratic swag, with the direction of the line at each. */
function swagPoints(start: Point, control: Point, end: Point, steps: number) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    const at: Point = [
      (1 - t) ** 2 * start[0] + 2 * t * (1 - t) * control[0] + t ** 2 * end[0],
      (1 - t) ** 2 * start[1] + 2 * t * (1 - t) * control[1] + t ** 2 * end[1],
    ];
    const dx = 2 * (1 - t) * (control[0] - start[0]) + 2 * t * (end[0] - control[0]);
    const dy = 2 * (1 - t) * (control[1] - start[1]) + 2 * t * (end[1] - control[1]);
    return { at, angle: Math.atan2(dy, dx) };
  });
}

export const SWAGS = Array.from({ length: 6 }, (_, index) => {
  const left = index * 80;
  return { start: [left, 4] as Point, control: [left + 40, 34] as Point, end: [left + 80, 4] as Point };
});
export const GARLAND_LINE = "M0 4" + SWAGS.map(({ control, end }) => `Q${control[0]} ${control[1]} ${end[0]} ${end[1]}`).join("");
const GARLAND_POINTS = SWAGS.flatMap(({ start, control, end }) => swagPoints(start, control, end, 16));
export const GARLAND_DARK = needles(GARLAND_POINTS, 6.5, [0.75, 1.3, 2.1]);
export const GARLAND_LIGHT = needles(GARLAND_POINTS.filter((_, index) => index % 2 === 0), 4.5, [1, 1.7]);
export const BEADS = "M0 6" + SWAGS.map(({ start }) => `Q${start[0] + 40} 40 ${start[0] + 80} 6`).join("");

const WREATH_POINTS = [9, 12.5, 16].flatMap((radius, ring) => Array.from({ length: 30 }, (_, index) => {
  const angle = (index / 30) * Math.PI * 2 + ring * 0.2;
  return { at: [22 + Math.cos(angle) * radius, 27 + Math.sin(angle) * radius] as Point, angle: angle + Math.PI / 2 };
}));
export const WREATH_DARK = needles(WREATH_POINTS, 5, [0.5, 1.2]);
export const WREATH_LIGHT = needles(WREATH_POINTS.filter((_, index) => index % 3 === 0), 3.5, [0.8]);

export function Snowflake({ x, y, r, opacity = 0.85 }: { x: number; y: number; r: number; opacity?: number }) {
  const arms = [0, 60, 120].map((degrees) => (degrees * Math.PI) / 180);
  const d = arms.map((angle) => `M${fixed(x - Math.cos(angle) * r)} ${fixed(y - Math.sin(angle) * r)}L${fixed(x + Math.cos(angle) * r)} ${fixed(y + Math.sin(angle) * r)}`).join("");
  return <path d={d} opacity={opacity} stroke="#fff" strokeLinecap="round" strokeWidth=".9" />;
}

export function ChristmasDefs({ ids }: { ids: Ids }) {
  return (
    <defs>
      <radialGradient cx="35%" cy="30%" id={ids("red")} r="70%"><stop offset="0" stopColor="#ff8a80" /><stop offset=".55" stopColor="#d62828" /><stop offset="1" stopColor="#7d0f14" /></radialGradient>
      <radialGradient cx="35%" cy="30%" id={ids("gold")} r="70%"><stop offset="0" stopColor="#fff2b8" /><stop offset=".55" stopColor="#f2c94c" /><stop offset="1" stopColor="#a97c14" /></radialGradient>
      <radialGradient cx="35%" cy="30%" id={ids("silver")} r="70%"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#bcd3e0" /><stop offset="1" stopColor="#6d8796" /></radialGradient>
      <Gradient id={ids("bow")} stops={["#ef4444", "#9d0208"]} />
      <Gradient id={ids("tree")} stops={["#4fae6d", "#1f5a30"]} />
      <Gradient id={ids("snow")} stops={["#ffffff", "#dfe9f0"]} />
      <Gradient id={ids("box-red")} stops={["#e63946", "#a4161a"]} x2="1" y2="0" />
      <Gradient id={ids("box-gold")} stops={["#f6d26b", "#c9971f"]} x2="1" y2="0" />
      <Gradient id={ids("box-white")} stops={["#ffffff", "#d7e3ea"]} x2="1" y2="0" />
      <Glow id={ids("starglow")} stops={[["#fff2b8", 0.7], ["#f2c94c", 0.15], ["#f2c94c", 0]]} />
    </defs>
  );
}

export function Bauble({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  return (
    <g>
      <path d={`M${x} ${y - r - 3}V${y - r}`} stroke="#c9a227" strokeWidth=".6" />
      <rect fill="#c9a227" height="2.2" rx=".5" width={r * 0.9} x={x - r * 0.45} y={y - r - 1.6} />
      <circle cx={x} cy={y} fill={fill} r={r} />
      <circle cx={x - r * 0.35} cy={y - r * 0.35} fill="#fff" opacity=".55" r={r * 0.22} />
    </g>
  );
}
