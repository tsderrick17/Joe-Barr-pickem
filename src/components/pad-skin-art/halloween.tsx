import { fixed, Gradient, Glow, type Point, type Ids } from "./shared";

/** The Halloween skin's art: the corner web and its dew, jack-o'-lanterns, bats and the gradients they use. Decoration only. */

/** A corner web: seven threads out from the corner and six sagging rings, with a few drops of dew. */
export const WEB_SIZE = 54;
const WEB_ANGLES = Array.from({ length: 7 }, (_, index) => (index * 15 * Math.PI) / 180);
const webAt = (radius: number, angle: number): Point => [radius * Math.cos(angle), radius * Math.sin(angle)];
export const WEB_PATH = WEB_ANGLES.map((angle) => `M0 0L${webAt(WEB_SIZE, angle).map(fixed).join(" ")}`).join("")
  + [0.2, 0.36, 0.52, 0.68, 0.84, 0.98].map((share) => WEB_ANGLES.slice(0, -1).map((angle, index) => {
    const radius = WEB_SIZE * share;
    const from = webAt(radius, angle).map(fixed).join(" ");
    const bend = webAt(radius * 0.86, (angle + WEB_ANGLES[index + 1]) / 2).map(fixed).join(" ");
    const to = webAt(radius, WEB_ANGLES[index + 1]).map(fixed).join(" ");
    return `M${from}Q${bend} ${to}`;
  }).join("")).join("");
export const DEW: Point[] = [webAt(WEB_SIZE * 0.52, WEB_ANGLES[2]), webAt(WEB_SIZE * 0.84, WEB_ANGLES[4]), webAt(WEB_SIZE * 0.36, WEB_ANGLES[5]), webAt(WEB_SIZE * 0.68, WEB_ANGLES[1])];

export function JackOLantern({ x, y, r, ids, glow = true }: { x: number; y: number; r: number; ids: Ids; glow?: boolean }) {
  const h = r * 0.82;
  return (
    <g>
      {glow ? <circle cx={x} cy={y} fill={`url(#${ids("halo")})`} r={r * 1.9} /> : null}
      <path d={`M${x} ${y - h - 1}q1 -5 4 -6.5`} fill="none" stroke="#4d6b1f" strokeLinecap="round" strokeWidth={Math.max(2, r * 0.18)} />
      <ellipse cx={x - r * 0.45} cy={y} fill={`url(#${ids("pumpkin")})`} rx={r * 0.6} ry={h} />
      <ellipse cx={x + r * 0.45} cy={y} fill={`url(#${ids("pumpkin")})`} rx={r * 0.6} ry={h} />
      <ellipse cx={x} cy={y} fill={`url(#${ids("pumpkin")})`} rx={r * 0.58} ry={h * 1.02} />
      <path d={`M${x - r * 0.12} ${y - h}Q${x - r * 0.3} ${y} ${x - r * 0.12} ${y + h}M${x + r * 0.12} ${y - h}Q${x + r * 0.3} ${y} ${x + r * 0.12} ${y + h}`} fill="none" stroke="#a8480c" strokeOpacity=".55" strokeWidth=".8" />
      <path d={`M${x - r * 0.55} ${y - r * 0.12}l${r * 0.2} ${-r * 0.32}l${r * 0.2} ${r * 0.32}zM${x + r * 0.15} ${y - r * 0.12}l${r * 0.2} ${-r * 0.32}l${r * 0.2} ${r * 0.32}zM${x - r * 0.08} ${y + r * 0.05}l${r * 0.08} ${-r * 0.14}l${r * 0.08} ${r * 0.14}zM${x - r * 0.55} ${y + r * 0.22}q${r * 0.55} ${r * 0.5} ${r * 1.1} 0l${-r * 0.16} ${r * 0.08}l${-r * 0.1} ${-r * 0.1}l${-r * 0.12} ${r * 0.14}l${-r * 0.12} ${-r * 0.14}l${-r * 0.12} ${r * 0.14}l${-r * 0.1} ${-r * 0.12}z`} fill={`url(#${ids("candle")})`} />
      <ellipse cx={x - r * 0.62} cy={y - h * 0.45} fill="#fff" opacity=".22" rx={r * 0.14} ry={h * 0.3} />
    </g>
  );
}

export function Bat({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 2C3-3 7-3 9 1C10-1 11-1 11.5 0.5C12-1 13-1 14 1C16-3 20-3 23 2C20 1.5 18 3 17.5 5C16 3.5 14 4 12.5 6.5L11.5 7.5L10.5 6.5C9 4 7 3.5 5.5 5C5 3 3 1.5 0 2Z" fill="#0a0710" />
      <circle cx="10.6" cy="2.4" fill="#f6c453" r=".45" /><circle cx="12.4" cy="2.4" fill="#f6c453" r=".45" />
    </g>
  );
}

export function HalloweenDefs({ ids }: { ids: Ids }) {
  return (
    <defs>
      <radialGradient cx="45%" cy="40%" id={ids("pumpkin")} r="70%"><stop offset="0" stopColor="#ffb54d" /><stop offset=".6" stopColor="#ef7a1a" /><stop offset="1" stopColor="#a8480c" /></radialGradient>
      <Gradient id={ids("candle")} stops={["#fff6c2", "#ffc233", "#ff8a00"]} />
      <Glow id={ids("halo")} stops={[["#ff9a1f", 0.5], ["#ff9a1f", 0.12], ["#ff9a1f", 0]]} />
      <Glow id={ids("moon")} stops={[["#fffdf0", 1], ["#f8e6a8", 1], ["#e9c86a", 1]]} />
      <Glow id={ids("moonglow")} stops={[["#f8e6a8", 0.35], ["#f8e6a8", 0.08], ["#f8e6a8", 0]]} />
      <Gradient id={ids("stone")} stops={["#7d6c9a", "#4b3d66"]} />
      <Gradient id={ids("body")} stops={["#4d3a6b", "#0a0710"]} />
      <Gradient id={ids("fog")} stops={["#cdb8f0", "#cdb8f0"]} x2="1" y2="0" />
    </defs>
  );
}
