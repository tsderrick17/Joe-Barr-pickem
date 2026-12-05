import { fixed, useIds } from "./pad-skin-art/shared";
import { Bauble, BEADS, ChristmasDefs, GARLAND_DARK, GARLAND_LIGHT, GARLAND_LINE, Snowflake, SWAGS, WREATH_DARK, WREATH_LIGHT } from "./pad-skin-art/christmas";
import { Bat, DEW, HalloweenDefs, JackOLantern, WEB_PATH, WEB_SIZE } from "./pad-skin-art/halloween";
import { Acorn, Bough, CLOUDS, FAR_RIDGE, FAR_WOODS, FURROWS, GEESE, GRAPES, GROVE, Heirloom, HORN_OUTLINE, HORN_RIBS, HORN_SHADE, HORN_STRANDS, HORN_TILT, LatticePie, Leaf, MID_FIELD, NEAR_EDGE, NEAR_GROUND, ThanksgivingDefs, Turkey, Wheat } from "./pad-skin-art/thanksgiving";

/**
 * The Pick'em Pad's holiday skins (the week is chosen by src/lib/pad-skin.js): artwork across the top of the paper,
 * a scene under the last row, and the mark that stands in for a pick still hidden until kickoff. The rows, picks,
 * lines, and results are the pad's own and never change; the colours are in 00-tokens.css and 15-pad-skins.css.
 * Every piece here is decoration and hidden from screen readers.
 */

export type PadSkin = "halloween" | "thanksgiving" | "christmas";

/** Across the top of the paper, over the week's name. */
export function PadSkinTop({ skin }: { skin: PadSkin }) {
  const ids = useIds();
  if (skin === "halloween") {
    return (
      <div aria-hidden="true" className="pad-skin-top">
        <svg className="pad-skin-defs" height="0" width="0"><HalloweenDefs ids={ids} /></svg>
        <svg className="pad-skin-web" height={WEB_SIZE} viewBox={`0 0 ${WEB_SIZE} ${WEB_SIZE}`} width={WEB_SIZE}>
          <path d={WEB_PATH} fill="none" stroke="#c4b2e8" strokeOpacity=".6" strokeWidth=".7" />
          {DEW.map(([x, y]) => <circle cx={x} cy={y} fill="#f1eaff" key={`${x}`} opacity=".85" r="1" />)}
        </svg>
        <svg className="pad-skin-moon" height="48" viewBox="0 0 64 48" width="64">
          <circle cx="24" cy="23" fill={`url(#${ids("moonglow")})`} r="24" />
          <circle cx="24" cy="23" fill={`url(#${ids("moon")})`} r="14" />
          <circle cx="19" cy="19" fill="#e2c063" opacity=".45" r="2.6" /><circle cx="29" cy="27" fill="#e2c063" opacity=".4" r="3.4" /><circle cx="27" cy="16" fill="#e2c063" opacity=".35" r="1.4" />
          <Bat scale={0.62} x={12} y={22} />
          <Bat scale={0.48} x={44} y={9} />
          <Bat scale={0.36} x={52} y={26} />
        </svg>
        <svg className="pad-skin-spider" height="54" viewBox="0 0 36 54" width="36">
          <path d="M18 0V24" stroke="#ece4f8" strokeOpacity=".9" strokeWidth=".8" />
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 28L6 20L2 25M13.5 31L4 28L0 34M13.5 34L4 37L2 44M14.5 37L9 44L8 51M22 28L30 20L34 25M22.5 31L32 28L36 34M22.5 34L32 37L34 44M21.5 37L27 44L28 51" stroke="#7b5aa8" strokeWidth="2.6" />
            <path d="M14 28L6 20L2 25M13.5 31L4 28L0 34M13.5 34L4 37L2 44M14.5 37L9 44L8 51M22 28L30 20L34 25M22.5 31L32 28L36 34M22.5 34L32 37L34 44M21.5 37L27 44L28 51" stroke="#0a0710" strokeWidth="1.4" />
          </g>
          <ellipse cx="18" cy="38" fill={`url(#${ids("body")})`} rx="7" ry="8.5" stroke="#8b6fc0" strokeWidth=".8" />
          <path d="M16 35.5h4l-1.4 2.5 1.4 2.5h-4l1.4-2.5z" fill="#e0372b" />
          <circle cx="18" cy="28" fill={`url(#${ids("body")})`} r="4.6" stroke="#8b6fc0" strokeWidth=".8" />
          <circle cx="16.4" cy="27.4" fill="#9be35a" r="1.1" /><circle cx="19.6" cy="27.4" fill="#9be35a" r="1.1" />
          <circle cx="16.1" cy="27.1" fill="#fff" r=".35" /><circle cx="19.3" cy="27.1" fill="#fff" r=".35" />
          <path d="M16.8 31.6l.6 1.4M19.2 31.6l-.6 1.4" stroke="#e9e1f5" strokeLinecap="round" strokeWidth=".6" />
        </svg>
      </div>
    );
  }
  if (skin === "thanksgiving") {
    return (
      <div aria-hidden="true" className="pad-skin-top">
        <svg className="pad-skin-defs" height="0" width="0"><ThanksgivingDefs ids={ids} /></svg>
        <svg className="pad-skin-corner" height="68" viewBox="0 0 92 68" width="92"><Bough ids={ids} /></svg>
        <svg className="pad-skin-corner is-right" height="68" viewBox="0 0 92 68" width="92"><g transform="translate(92 0) scale(-1 1)"><Bough ids={ids} /></g></svg>
        <svg className="pad-skin-crest" height="44" viewBox="0 0 140 44" width="140">
          <Leaf angle={-82} fill={`url(#${ids("leaf-rust")})`} oak size={17} x={16} y={34} />
          <Leaf angle={-52} fill={`url(#${ids("leaf-orange")})`} size={23} x={33} y={27} />
          <Leaf angle={82} fill={`url(#${ids("leaf-brown")})`} oak size={17} x={124} y={34} />
          <Leaf angle={52} fill={`url(#${ids("leaf-gold")})`} size={23} x={107} y={27} />
          <Acorn angle={-62} ids={ids} size={10} x={41} y={38.500} />
          <Acorn angle={62} ids={ids} size={10} x={99} y={38.500} />
          {[[25, 39], [28.600, 41], [111.400, 41], [115, 39]].map(([x, y]) => <circle cx={x} cy={y} fill={`url(#${ids("berry")})`} key={x} r="1.900" />)}
          <g transform="translate(-4.400 -2) scale(1.2)">
            <ellipse cx="62" cy="34" fill="#4a2410" opacity=".28" rx="26" ry="1.800" />
            <ellipse cx="62" cy="30" fill="#1d1612" rx="23" ry="4.400" />
            <path d="M39.500 30.600Q62 36.800 84.500 30.600" fill="none" stroke="#7a6a5c" strokeWidth=".7" />
            <path d="M50.500 30L53.500 6.500Q62 4 70.500 6.500L73.500 30Q62 33.200 50.500 30Z" fill={`url(#${ids("hat")})`} />
            <ellipse cx="62" cy="6.300" fill="#4a3f38" rx="8.500" ry="1.900" />
            <path d="M51.300 23Q62 26 72.700 23L73.500 30Q62 33.200 50.500 30Z" fill="#8a3f1c" />
            <path d="M51.300 23Q62 26 72.700 23" fill="none" stroke="#c9763a" strokeOpacity=".7" strokeWidth=".5" />
            <rect fill="none" height="8.400" rx="1.200" stroke={`url(#${ids("buckle")})`} strokeWidth="2" width="9.600" x="57.200" y="23.400" />
            <path d="M59.200 27.600h4.600" stroke="#e2bc5c" strokeLinecap="round" strokeWidth="1.200" />
          </g>
        </svg>
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="pad-skin-top">
        <svg className="pad-skin-defs" height="0" width="0"><ChristmasDefs ids={ids} /></svg>
      <svg className="pad-skin-garland" height="40" preserveAspectRatio="xMidYMin slice" viewBox="0 0 480 40">
        <path d={GARLAND_LINE} fill="none" stroke="#163f26" strokeLinecap="round" strokeWidth="7" />
        <path d={GARLAND_DARK} stroke="#2a6b3d" strokeLinecap="round" strokeWidth="1.3" />
        <path d={GARLAND_LIGHT} stroke="#5fae72" strokeLinecap="round" strokeWidth="1" />
        <path d={BEADS} fill="none" stroke="#f2c94c" strokeDasharray="0 4.5" strokeLinecap="round" strokeWidth="2.4" />
        {SWAGS.map(({ start }, index) => (
          <g key={start[0]}>
            <Bauble fill={`url(#${ids(index % 2 ? "gold" : "red")})`} r={5} x={start[0] + 40} y={29} />
            <Bauble fill={`url(#${ids("silver")})`} r={3.4} x={start[0] + 16} y={17} />
            <Bauble fill={`url(#${ids(index % 2 ? "red" : "gold")})`} r={3.4} x={start[0] + 64} y={17} />
          </g>
        ))}
      </svg>
      <svg className="pad-skin-flakes" height="40" viewBox="0 0 120 40" width="120">
        <Snowflake r={3.5} x={14} y={34} /><Snowflake opacity={0.6} r={2.4} x={50} y={36} /><Snowflake opacity={0.7} r={3} x={98} y={33} />
      </svg>
      <svg className="pad-skin-wreath" height="58" viewBox="0 0 44 58" width="44">
        <path d="M22 0V10" stroke="#f2c94c" strokeWidth="1.2" />
        <circle cx="22" cy="27" fill="none" r="12.5" stroke="#163f26" strokeWidth="8" />
        <path d={WREATH_DARK} stroke="#2a6b3d" strokeLinecap="round" strokeWidth="1.2" />
        <path d={WREATH_LIGHT} stroke="#6fbf7e" strokeLinecap="round" strokeWidth=".9" />
        <ellipse cx="11" cy="17" fill="#7a4a22" rx="2.6" ry="3.6" transform="rotate(-40 11 17)" />
        <path d="M9.5 15.5l3 1M9.5 17.5l3 1M10.5 19l2 .6" stroke="#4a2c10" strokeWidth=".5" />
        {[[31, 18], [33.5, 20.5], [30, 21], [12, 34], [9.5, 31.5], [13.5, 37]].map(([x, y]) => <g key={`${x}-${y}`}><circle cx={x} cy={y} fill="#d62828" r="1.9" /><circle cx={x - 0.6} cy={y - 0.6} fill="#fff" opacity=".6" r=".5" /></g>)}
        <path d="M22 40C17 34 10 35 11 40C12 44 18 42 22 40ZM22 40C27 34 34 35 33 40C32 44 26 42 22 40Z" fill={`url(#${ids("bow")})`} />
        <path d="M21 41C19 46 17 50 14 53M23 41C25 46 27 50 30 53" fill="none" stroke="#b5121b" strokeLinecap="round" strokeWidth="2.6" />
        <rect fill="#9d0208" height="5" rx="1.5" width="5" x="19.5" y="37.5" />
      </svg>
    </div>
  );
}

/** A scene under the last row. */
export function PadSkinFoot({ skin }: { skin: PadSkin }) {
  const ids = useIds();
  if (skin === "halloween") {
    const posts = Array.from({ length: 49 }, (_, index) => index * 10);
    return (
      <div aria-hidden="true" className="pad-skin-foot">
        <svg className="pad-skin-defs" height="0" width="0"><HalloweenDefs ids={ids} /></svg>
        <svg className="pad-skin-backdrop" height="62" preserveAspectRatio="xMidYMax slice" viewBox="0 0 480 62">
          <path d="M0 62V40Q60 26 130 36T260 30T380 38T480 28V62Z" fill="#241638" />
          <rect fill={`url(#${ids("fog")})`} height="10" opacity=".08" width="480" y="40" />
          <path d={posts.map((x) => `M${x} 60V46l1.2-3.2 1.2 3.2V60z`).join("") + "M0 48.5h480v1.4H0zM0 55h480v1.4H0z"} fill="#0d0816" />
        </svg>
        <svg height="56" viewBox="0 0 96 56" width="96">
          <JackOLantern ids={ids} r={16} x={26} y={38} />
          <JackOLantern ids={ids} r={10} x={60} y={44} />
          <path d="M42 52q6-7 10-4q3 2 6-1" fill="none" stroke="#4d6b1f" strokeWidth="1.3" />
        </svg>
        <svg height="56" viewBox="0 0 60 56" width="60">
          <path d="M8 56V30a9 9 0 0 1 18 0V56z" fill={`url(#${ids("stone")})`} />
          <path d="M14 34h6M17 31v9" stroke="#2c2040" strokeLinecap="round" strokeWidth="1.6" />
          <path d="M8 52q4-3 8 0t10 0" fill="none" stroke="#5b7a2a" strokeWidth="1.5" />
          <path d="M33 56V40a7 7 0 0 1 14 0V56z" fill={`url(#${ids("stone")})`} />
          <text fill="#2c2040" fontFamily="Georgia, serif" fontSize="5" fontWeight="700" textAnchor="middle" x="40" y="45">RIP</text>
        </svg>
        <svg height="56" viewBox="0 0 92 56" width="92">
          <path d="M70 56V22l-3-6 6-1-1 7V56M66 26q-8-6-12-14M70 30q8-8 14-10M84 20l5-4M84 20q2 4 6 4M54 12l-4-4M54 12q-4 1-6-1" fill="none" stroke="#0d0816" strokeLinecap="round" strokeWidth="2.4" />
          <path d="M4 56V24h12V56zM2 25l8-17 8 17zM16 56V30L34 14l18 16V56zM40 22h4v-8h-4z" fill="#0d0816" />
          {[[7, 30], [7, 40], [21, 36], [43, 36], [21, 45]].map(([x, y]) => <rect fill="#f7c948" height="5" key={`${x}-${y}`} opacity=".92" width="4" x={x} y={y} />)}
          <path d="M30 56V46a4 4 0 0 1 8 0V56z" fill="#3a2410" />
          <circle cx="34" cy="26" fill="#f7c948" opacity=".85" r="2.4" />
        </svg>
      </div>
    );
  }
  if (skin === "thanksgiving") {
    return (
      <div aria-hidden="true" className="pad-skin-foot">
        <svg className="pad-skin-defs" height="0" width="0"><ThanksgivingDefs ids={ids} /></svg>
        <svg className="pad-skin-backdrop" height="102" preserveAspectRatio="xMidYMax slice" viewBox="0 0 480 102">
          <rect fill={`url(#${ids("sky")})`} height="74" width="480" />
          <ellipse cx="305" cy="56" fill={`url(#${ids("sun")})`} rx="150" ry="52" />
          {CLOUDS.map(([x, y, rx, ry]) => <ellipse cx={x} cy={y} fill="#fdebc4" key={x} opacity=".6" rx={rx} ry={ry} />)}
          <circle cx="305" cy="55" fill="#fff4cc" r="14" />
          <path d={GEESE} fill="none" stroke="#7a3e1c" strokeLinecap="round" strokeOpacity=".8" strokeWidth=".9" />
          <path d={FAR_RIDGE} fill={`url(#${ids("ridge")})`} />
          {FAR_WOODS.map(({ x, y, r, tone }) => <circle cx={x} cy={y} fill={tone} key={x} r={r} />)}
          <rect fill="#dccdaa" height="13" width="4.500" x="222" y="49" /><rect fill="#8a7a62" height="13" opacity=".5" width="1.600" x="224.900" y="49" />
          <path d="M221.600 49.400a2.650 2.650 0 0 1 5.300 0z" fill="#6e5e4c" />
          <path d="M205 62V53L213 47.500L221 53V62Z" fill="#9c3222" /><path d="M213 47.500L221 53V62H213Z" fill="#6e1e16" opacity=".5" />
          <path d="M203.800 54L208 49.800L213 46.800L218 49.800L222.200 54" fill="none" stroke="#3e2014" strokeLinejoin="round" strokeWidth="1.600" />
          <rect fill="#f2e2be" height="6" width="5" x="210.500" y="56" /><path d="M210.500 56l5 6m0-6l-5 6" stroke="#9c3222" strokeWidth=".5" />
          <rect fill="#3e2014" height="2" width="2" x="212" y="50.800" />
          <path d={MID_FIELD} fill={`url(#${ids("field")})`} />
          <path d={FURROWS} fill="none" stroke="#ecc070" strokeOpacity=".55" strokeWidth=".6" />
          {GROVE.map(({ x, y, tones, size }) => (
            <g key={x} transform={`translate(${x} ${fixed(y)}) scale(${size})`}>
              <path d="M0 0V-10" stroke="#4a2814" strokeWidth="1.800" />
              <circle cx="-4.500" cy="-12" fill={tones[0]} r="6" /><circle cx="4.800" cy="-11" fill={tones[0]} r="5.600" /><circle cx="0" cy="-17" fill={tones[0]} r="6.600" />
              <circle cx="-2.400" cy="-18" fill={tones[1]} opacity=".8" r="4" /><circle cx="-5.500" cy="-12.500" fill={tones[1]} opacity=".6" r="2.800" />
            </g>
          ))}
          <path d={NEAR_GROUND} fill={`url(#${ids("ground")})`} />
          <path d={NEAR_EDGE} fill="none" stroke="#f0bc68" strokeOpacity=".6" strokeWidth=".9" />
        </svg>
        <svg className="pad-skin-scene" height="102" viewBox="0 -16 360 102" width="360">
          <ellipse cx="88" cy="83" fill={`url(#${ids("shadow")})`} rx="94" ry="4.400" />
          <ellipse cx="200" cy="83.400" fill={`url(#${ids("shadow")})`} rx="32" ry="3.800" />
          <ellipse cx="274" cy="83.400" fill={`url(#${ids("shadow")})`} rx="38" ry="3.800" />
          <ellipse cx="334" cy="83.400" fill={`url(#${ids("shadow")})`} rx="32" ry="3.800" />
          <Leaf angle={-40} fill={`url(#${ids("leaf-orange")})`} size={12} x={10} y={82} />
          <Leaf angle={60} fill={`url(#${ids("leaf-brown")})`} oak size={10} x={25} y={84} />

          <path d={HORN_OUTLINE} fill={`url(#${ids("wicker")})`} stroke="#6e4318" strokeLinejoin="round" strokeWidth=".7" />
          <path d={HORN_SHADE} fill="#4a2410" opacity=".22" />
          <path d={HORN_STRANDS} fill="none" stroke="#7a4c1c" strokeOpacity=".4" strokeWidth=".7" />
          <path d={HORN_RIBS} fill="none" stroke="#6e4318" strokeLinecap="round" strokeWidth="1.300" />
          <path d={HORN_RIBS} fill="none" stroke="#f6d9a0" strokeLinecap="round" strokeOpacity=".55" strokeWidth=".6" transform="translate(-1.200 -.4)" />
          <g transform={`rotate(${HORN_TILT} 88 58)`}>
            <ellipse cx="88" cy="58" fill="#c79248" rx="8.500" ry="24.600" stroke="#6e4318" strokeWidth="1.100" />
            <ellipse cx="88.600" cy="58" fill="#2c1708" rx="5.800" ry="21" />
          </g>
          <Leaf angle={52} fill={`url(#${ids("leaf-gold")})`} oak size={14} x={109} y={47} />
          <Wheat angle={10} length={31} x={90} y={50} />
          <Wheat angle={36} length={33} x={90} y={50} />
          <Wheat angle={62} length={31} x={90} y={50} />
          <g transform="translate(117 52) rotate(-20)">
            <path d="M-11 0C-17 -8 -26 -8 -31 -3.500C-24 -2 -17 0 -11 0ZM-11 0C-17 6 -25 7.500 -30 4.500C-24 3 -17 1.500 -11 0Z" fill="#d6c98a" stroke="#9a8a4a" strokeWidth=".5" />
            <ellipse cx="2" cy="0" fill={`url(#${ids("corn")})`} rx="14" ry="5.400" stroke="#a8741c" strokeWidth=".5" />
            <path d="M-8 -4v8M-4.500 -5v10M-1 -5.300v10.600M2.500 -5.400v10.800M6 -5.200v10.400M9.500 -4.500v9M13 -3v6M-11 0h26M-10 -2.700h24M-10 2.700h24" fill="none" stroke="#b07a18" strokeOpacity=".55" strokeWidth=".5" />
          </g>
          <g transform="translate(4 0) rotate(10 130 64)">
            <path d="M130 55q.4-2.600 2.200-3.400" fill="none" stroke="#5a3a1c" strokeLinecap="round" strokeWidth="1.100" />
            <path d="M130 54.900C132.600 54.900 133.200 57.500 133.600 59.900C135.400 61.500 135.800 63.900 135.400 65.900C134.800 68.900 132.600 70.400 130 70.400C127.400 70.400 125.200 68.900 124.600 65.900C124.200 63.900 124.600 61.500 126.400 59.900C126.800 57.500 127.400 54.900 130 54.900Z" fill={`url(#${ids("gourd-yellow")})`} stroke="#a8741c" strokeWidth=".4" />
            <ellipse cx="127.600" cy="63.500" fill="#fff" opacity=".18" rx="1.100" ry="2.400" />
          </g>
          <Heirloom fill={`url(#${ids("orange")})`} rib="#8f3d10" rx={15.500} ry={11.200} x={117} y={72.300} />
          <path d="M140 68.400q.5-3.500 3-4.500" fill="none" stroke="#5a3a1c" strokeLinecap="round" strokeWidth="1.200" />
          <circle cx="140" cy="75.600" fill={`url(#${ids("apple")})`} r="8" />
          <ellipse cx="136.800" cy="72.200" fill="#fff" opacity=".14" rx="1.600" ry="2.600" transform="rotate(25 136.800 72.200)" />
          <Leaf angle={38} fill={`url(#${ids("leaf-olive")})`} size={11} x={102.500} y={61.500} />
          <path d="M95.500 59q1.400 2.400 1.300 5" fill="none" stroke="#5a3a1c" strokeLinecap="round" strokeWidth="1" />
          <g transform="translate(-2 0) rotate(-14 98.600 65.500)">
            {GRAPES.map(([x, y]) => <g key={`${x}-${y}`}><circle cx={x} cy={y} fill={`url(#${ids("grape")})`} r="3.100" /><circle cx={x - 1} cy={y - 1.100} fill="#fff" opacity=".2" r=".7" /></g>)}
          </g>
          <g transform="translate(13 0)">
            <path d="M143 61q-.6-3.500 2.200-5" fill="none" stroke="#6b5a32" strokeLinecap="round" strokeWidth="1.600" />
            <ellipse cx="143" cy="66.500" fill={`url(#${ids("gourd-yellow")})`} rx="4.800" ry="5.800" />
            <ellipse cx="143" cy="76" fill={`url(#${ids("gourd-green")})`} rx="7.800" ry="7.500" />
            <path d="M138.300 70.400Q143 73.400 147.700 70.400Q147 67 143 66.500Q139 67 138.300 70.400Z" fill="#e8ae2c" />
            <path d="M140 70.800q-2.400 5.800 0 12M143 71.600v11.800M146 70.800q2.400 5.800 0 12" fill="none" stroke="#c9dc8a" strokeOpacity=".7" strokeWidth=".8" />
          </g>
          <Leaf angle={100} fill={`url(#${ids("leaf-orange")})`} size={12} x={173} y={80} />

          <g transform="translate(200 58)"><Turkey ids={ids} /></g>

          <Acorn angle={-70} ids={ids} size={9} x={224} y={82.300} />
          <LatticePie ids={ids} />
          <Heirloom fill={`url(#${ids("sage")})`} rib="#5c6e5e" rx={8.500} ry={5.800} x={241} y={77.600} />
          <Leaf angle={110} fill={`url(#${ids("leaf-red")})`} size={11} x={298} y={83.500} />

          <path d="M337 61C336 45 328 35 319 39C315.500 41 316.500 46 320 46.500" fill="none" stroke="#2c4014" strokeLinecap="round" strokeWidth="9" />
          <path d="M337 61C336 45 328 35 319 39C315.500 41 316.500 46 320 46.500" fill="none" stroke="#5f8230" strokeLinecap="round" strokeWidth="7" />
          <path d="M320 46.500l-2.600 2.600" stroke="#6b5a32" strokeLinecap="round" strokeWidth="1.800" />
          <circle cx="338" cy="70.500" fill={`url(#${ids("gourd-green")})`} r="12.600" stroke="#2c4014" strokeWidth=".6" />
          {[[331, 66], [336, 62], [342, 65], [346, 71], [333, 73], [339, 70], [343, 77], [336, 79], [329, 71], [334, 50], [331, 43], [324, 39.500], [336, 56]].map(([x, y]) => <circle cx={x} cy={y} fill="#cfe08e" key={`${x}-${y}`} opacity=".75" r=".9" />)}
          <path d="M316 68.500q-1.200-4.200 2.200-6" fill="none" stroke="#6b5a32" strokeLinecap="round" strokeWidth="1.800" />
          <ellipse cx="316" cy="76" fill={`url(#${ids("gourd-yellow")})`} rx="9.500" ry="7.600" stroke="#a8741c" strokeWidth=".5" />
          <path d="M307.500 78.500Q316 86 324.500 78.500Q321 83.500 316 83.600Q311 83.500 307.500 78.500Z" fill="#5f8230" />
          {[[311, 73], [315, 71.500], [320, 73.500], [313, 77], [318, 77.500], [322, 76.500], [309.500, 76]].map(([x, y]) => <circle cx={x} cy={y} fill="#fdf0a8" key={`${x}-${y}`} r="1.150" stroke="#c98f1c" strokeWidth=".35" />)}
          <Heirloom fill={`url(#${ids("cream")})`} rib="#a8946a" rx={7.500} ry={5.600} x={351} y={77.800} />
        </svg>
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="pad-skin-foot">
        <svg className="pad-skin-defs" height="0" width="0"><ChristmasDefs ids={ids} /></svg>
      <svg className="pad-skin-backdrop" height="62" preserveAspectRatio="xMidYMax slice" viewBox="0 0 480 62">
        <path d="M0 62V40Q50 30 110 40T230 34T350 40T480 32V62Z" fill="#dfe9f0" />
        <path d="M0 62V48Q70 38 150 48T300 44T480 46V62Z" fill={`url(#${ids("snow")})`} />
        {[[40, 52], [120, 50], [200, 56], [268, 49], [340, 55], [420, 50], [460, 57]].map(([x, y]) => <path d={`M${x - 2} ${y}h4M${x} ${y - 2}v4`} key={x} stroke="#fff" strokeLinecap="round" strokeWidth=".8" />)}
      </svg>
      <svg height="58" viewBox="0 0 48 58" width="48">
        <circle cx="24" cy="7" fill={`url(#${ids("starglow")})`} r="9" />
        <path d="M24 40L4 46Q24 41 44 46ZM24 30L6 44Q24 38 42 44ZM24 18L9 34Q24 29 39 34ZM24 8L13 22Q24 18 35 22Z" fill={`url(#${ids("tree")})`} />
        <path d="M12 27Q24 32 34 25M9 38Q24 43 39 35" fill="none" stroke="#f2c94c" strokeWidth="1" />
        {[[16, 21, "red"], [30, 23, "gold"], [20, 31, "silver"], [33, 33, "red"], [13, 40, "gold"], [26, 40, "red"], [38, 42, "silver"]].map(([x, y, tone]) => <circle cx={x} cy={y} fill={`url(#${ids(String(tone))})`} key={`${x}-${y}`} r="1.8" />)}
        <path d="M24 2.5l1.3 2.9 3.2.3-2.4 2.1.7 3.1-2.8-1.6-2.8 1.6.7-3.1-2.4-2.1 3.2-.3z" fill={`url(#${ids("gold")})`} />
        <rect fill="#6b3f1d" height="8" width="6" x="21" y="45" />
      </svg>
      <svg height="58" viewBox="0 0 74 58" width="74">
        <rect fill={`url(#${ids("box-red")})`} height="24" width="28" x="4" y="32" />
        <rect fill="#c1121f" height="7" width="32" x="2" y="27" />
        <path d="M16 27v29h4V27zM2 29.5h32v2.4H2z" fill="#f2c94c" />
        <path d="M18 27C12 18 4 22 9 26C11 27.5 15 27.5 18 27ZM18 27C24 18 32 22 27 26C25 27.5 21 27.5 18 27Z" fill="#f2c94c" stroke="#c9971f" strokeWidth=".6" />
        <rect fill={`url(#${ids("box-white")})`} height="17" width="20" x="38" y="39" />
        <rect fill="#e9f0f4" height="5" width="23" x="36.5" y="35" />
        <path d="M46.5 35v21h3V35zM36.5 36.8h23v1.8h-23z" fill="#d62828" />
        <path d="M48 35C44 29 38 31 41 34C42.5 35.2 45.5 35.4 48 35ZM48 35C52 29 58 31 55 34C53.5 35.2 50.5 35.4 48 35Z" fill={`url(#${ids("bow")})`} />
        <rect fill={`url(#${ids("box-gold")})`} height="12" width="13" x="58" y="44" />
        <path d="M63.5 44v12h2V44z" fill="#2a6b3d" />
        <path d="M70 18c0-6-8-6-8 0v24" fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="3.2" />
        <path d="M70 18c0-6-8-6-8 0v24" fill="none" stroke="#d62828" strokeDasharray="2.5 2.5" strokeLinecap="butt" strokeWidth="3.2" />
      </svg>
    </div>
  );
}

/** What stands in for a pick still hidden until kickoff: a ghost, a covered dish, a wrapped gift. */
export function PadSkinHidden({ skin }: { skin: PadSkin }) {
  if (skin === "halloween") {
    return (
      <svg aria-hidden="true" className="pad-skin-hidden" height="20" viewBox="0 0 16 16" width="20">
        <path d="M3.500 14.500V7.500a4.500 4.500 0 0 1 9 0v7l-1.500-1.200-1.500 1.200-1.500-1.200-1.500 1.200-1.500-1.200z" fill="#f4eefc" stroke="#b9a6e0" strokeWidth=".6" />
        <ellipse cx="6.400" cy="7.600" fill="#1a1024" rx=".9" ry="1.200" /><ellipse cx="9.600" cy="7.600" fill="#1a1024" rx=".9" ry="1.200" />
        <ellipse cx="8" cy="10.200" fill="#1a1024" rx=".7" ry=".9" />
      </svg>
    );
  }
  if (skin === "thanksgiving") {
    return (
      <svg aria-hidden="true" className="pad-skin-hidden" height="20" viewBox="0 0 16 16" width="20">
        <path d="M.8 12.300h14.400l-1.500 1.700H2.300z" fill="#fffaf0" stroke="#8a6a3a" strokeLinejoin="round" strokeWidth=".55" />
        <path d="M2.300 12.300a5.700 6 0 0 1 11.400 0z" fill="#d5dbe0" stroke="#6f7880" strokeLinejoin="round" strokeWidth=".6" />
        <path d="M4.100 10.800a4 4.300 0 0 1 2.700-3.800" fill="none" opacity=".95" stroke="#fff" strokeLinecap="round" strokeWidth=".9" />
        <path d="M8 6.300V5.300" stroke="#6f7880" strokeWidth=".8" />
        <circle cx="8" cy="4.500" fill="#e8b93c" r="1.200" stroke="#8a6a1c" strokeWidth=".4" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="pad-skin-hidden" height="20" viewBox="0 0 16 16" width="20">
      <rect fill="#d62828" height="8" width="11" x="2.500" y="6.500" />
      <rect fill="#e63946" height="2.600" width="13" x="1.500" y="4.500" />
      <path d="M7 4.500h2v10H7z" fill="#f2c94c" />
      <path d="M8 4.500C6.200 1.600 3.800 2.300 4.800 3.900 5.400 4.700 6.800 4.700 8 4.500zM8 4.500c1.800-2.900 4.200-2.200 3.200-.6C10.600 4.700 9.200 4.700 8 4.500z" fill="#f2c94c" />
    </svg>
  );
}
