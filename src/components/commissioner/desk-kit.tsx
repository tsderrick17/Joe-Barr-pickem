"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * The Commissioner's control desk (owner, 2026-11-29: "Control desk sounds great"), one look for every Commissioner page: the clubhouse's
 * walnut, brass and green felt as a panel. Plates in brass bezels, real lamps for state (green, amber, red, glowing; always with a word),
 * amber digital readouts for the figures, ticker tape for the warnings, brass switches for the buttons.
 */
export type Tone = "ok" | "warn" | "bad" | "off";

/** A panel lamp. Decorative: whatever it means is always said in words beside it. */
export function Lamp({ tone, size = "md" }: { tone: Tone; size?: "sm" | "md" | "lg" }) {
  return <span aria-hidden="true" className={`cd-lamp is-${tone} is-${size}`} />;
}

// The segments of a digital display (fourteen: the seven of a clock's digits, a split middle bar, two centre bars and four diagonals), drawn
// in a cell 12 wide and 20 tall. Each is a bevelled bar, as on a real display, with a hair of gap at the joints.
const SEG_T = 1.9, SEG_GAP = 0.45;
const across = (x0: number, x1: number, y: number) => { const a = x0 + SEG_GAP, b = x1 - SEG_GAP, h = SEG_T / 2; return `${a},${y} ${a + h},${y - h} ${b - h},${y - h} ${b},${y} ${b - h},${y + h} ${a + h},${y + h}`; };
const down = (x: number, y0: number, y1: number) => { const a = y0 + SEG_GAP, b = y1 - SEG_GAP, h = SEG_T / 2; return `${x},${a} ${x + h},${a + h} ${x + h},${b - h} ${x},${b} ${x - h},${b - h} ${x - h},${a + h}`; };
const slant = (x0: number, y0: number, x1: number, y1: number) => { // a thin bar from near one corner to near the centre
  const dx = x1 - x0, dy = y1 - y0, length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length, inset = 1.5, h = SEG_T * 0.42;
  const ax = x0 + ux * inset, ay = y0 + uy * inset, bx = x1 - ux * inset, by = y1 - uy * inset, nx = -uy * h, ny = ux * h;
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
};
const L = 1.2, R = 10.8, C = 6, T = 1.2, M = 10, B = 18.8;
const SEGMENTS: Record<string, string> = {
  a: across(L, R, T), d: across(L, R, B), g: across(L, C, M), G: across(C, R, M),
  f: down(L, T, M), b: down(R, T, M), e: down(L, M, B), c: down(R, M, B), i: down(C, T, M), l: down(C, M, B),
  h: slant(L, T, C, M), j: slant(R, T, C, M), k: slant(L, B, C, M), m: slant(R, B, C, M),
};
// Which segments light for each character (g and G are the two halves of the middle bar).
const LIT: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abgGed", "3": "abgGcd", "4": "fgGbc", "5": "afgGcd", "6": "afedcgG", "7": "abc", "8": "abcdefgG", "9": "abcdfgG",
  A: "abcefgG", B: "abcdGil", C: "adef", D: "abcdil", E: "adefg", F: "aefg", G: "acdefG", H: "bcefgG", I: "adil", J: "bcde", K: "efgjm", L: "def",
  M: "bcefhj", N: "bcefhm", O: "abcdef", P: "abefgG", Q: "abcdefm", R: "abefgGm", S: "afgGcd", T: "ail", U: "bcdef", V: "efjk", W: "bcefkm",
  X: "hjkm", Y: "hjl", Z: "adjk", "-": "gG", "–": "gG", "+": "gGil", "/": "jk", "%": "jkfc", "'": "i",
};

/**
 * A figure on a digital display (owner, 2026-12-13: the split-flap cards "look terrible with the split"; "digital clock numbers instead"): each
 * letter or digit lit in amber segments, the unlit segments faintly there behind it, as on a real display. A colon, point or comma is a narrow
 * cell of dots. Each word is kept together, so a long value wraps between words, never inside one; a long value uses smaller cells. Read aloud
 * as the whole value.
 */
export function Readout({ value, label }: { value: string; label?: string }) {
  const cell = (character: string, key: number) => {
    const upper = character.toUpperCase();
    if (upper === ":" || upper === "." || upper === ",") return <svg aria-hidden="true" className="cd-seg is-narrow" key={key} viewBox="0 0 4 20">
      {upper === ":" ? <><circle className="is-on" cx="2" cy="6.5" r="1.15" /><circle className="is-on" cx="2" cy="13.5" r="1.15" /></> : <circle className="is-on" cx="2" cy="18.6" r="1.15" />}
    </svg>;
    const lit = LIT[upper] ?? "";
    return <svg aria-hidden="true" className="cd-seg" key={key} viewBox="0 0 12 20">
      {Object.entries(SEGMENTS).map(([name, points]) => <polygon className={lit.includes(name) ? "is-on" : undefined} key={name} points={points} />)}
    </svg>;
  };
  const words = value.split(" ").filter(Boolean);
  return <span aria-label={label ?? value} className={`cd-readout${value.length > 6 ? " is-long" : ""}`} role="img">
    {words.map((word, index) => <span className="cd-readout-word" key={index}>{[...word].map(cell)}</span>)}
  </span>;
}

/**
 * The details, on demand (owner, 2026-11-29: "less copy up front ... the ability to expound on details where needed"): a small engraved "i"
 * that opens the explanation in place, and closes it again.
 */
export function Titled({ as: Tag = "b", title, info }: { as?: "b" | "h2"; title: ReactNode; info?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <>
    <Tag>{title}{info ? <button aria-controls={id} aria-expanded={open} aria-label={`About ${typeof title === "string" ? title : "this"}`} className="cd-info" onClick={() => setOpen((was) => !was)} type="button"><span aria-hidden="true">i</span></button> : null}</Tag>
    {info && open ? <p className="cd-info-text" id={id}>{info}</p> : null}
  </>;
}

/** A brass switch: the panel's button. `lit` is the one main action on a plate. */
/** `pressed` makes it an on/off switch (a screen reader hears whether it is on). */
export function Switch({ children, onClick, busy = false, disabled = false, lit = false, label, pressed }: { children: ReactNode; onClick: () => void; busy?: boolean; disabled?: boolean; lit?: boolean; label?: string; pressed?: boolean }) {
  return <button aria-busy={busy || undefined} aria-label={label} aria-pressed={pressed} className={`cd-switch${lit ? " is-lit" : ""}`} disabled={disabled || busy} onClick={onClick} type="button">{children}</button>;
}

/** A plate in a brass bezel, its name engraved across the top; `info` behind an "i" beside the name; `actions` at the top right. */
export function Plate({ title, info, actions, children, label, tone }: { title?: string; info?: ReactNode; actions?: ReactNode; children?: ReactNode; label?: string; tone?: Tone }) {
  return <section aria-label={label ?? title} className={`cd-plate${tone ? ` is-${tone}` : ""}`}>
    {title || actions ? <div className="cd-plate-head">
      {title ? <div className="cd-plate-title"><Titled as="h2" info={info} title={title} /></div> : <span />}
      {actions ? <div className="cd-actions">{actions}</div> : null}
    </div> : null}
    {children}
  </section>;
}

/** The page's verdict: a big lamp, the headline, one line, the actions, and anything open listed under it. */
export function Verdict({ tone, title, line, info, actions, children }: { tone: Tone; title: string; line?: ReactNode; info?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <section aria-label={title} className={`cd-plate cd-verdict is-${tone}`} role="status">
    <div className="cd-verdict-head">
      <Lamp size="lg" tone={tone} />
      <div><Titled as="h2" info={info} title={title} />{line ? <p>{line}</p> : null}</div>
    </div>
    {children}
    {actions ? <div className="cd-actions cd-verdict-actions">{actions}</div> : null}
  </section>;
}

/** One gauge on a plate: a lamp and its name, the figure on flip cards, one small line under it. */
export function Gauge({ label, value, sub, tone = "ok", wide = false }: { label: string; value: string; sub?: ReactNode; tone?: Tone; wide?: boolean }) {
  return <div className={`cd-gauge${wide ? " is-wide" : ""}`}>
    <span className="cd-gauge-name"><Lamp size="sm" tone={tone} />{label}</span>
    <Readout label={`${label}: ${value}`} value={value} />
    {sub ? <small>{sub}</small> : null}
  </div>;
}

/** A row of gauges. An odd last gauge runs the whole width, so no gauge is ever left alone at half width. */
export function Gauges({ children, label }: { children: ReactNode; label: string }) {
  return <div aria-label={label} className="cd-gauges" role="group">{children}</div>;
}

/** One line on a plate: a lamp, what it is with a small line under it, and a word or a time at the right. */
export function Line({ title, info, sub, right, tone }: { title: ReactNode; info?: ReactNode; sub?: ReactNode; right?: ReactNode; tone?: Tone }) {
  return <li className={`cd-line${tone ? ` is-${tone}` : ""}`}>
    {tone ? <Lamp size="sm" tone={tone} /> : <span aria-hidden="true" className="cd-line-mark" />}
    <div><Titled info={info} title={title} />{sub ? <small>{sub}</small> : null}</div>
    {right ? <div className="cd-line-right">{right}</div> : null}
  </li>;
}

/** A strip of ticker tape: one warning, typed out. */
export function Tape({ children, info, right }: { children: ReactNode; info?: ReactNode; right?: ReactNode }) {
  return <li className="cd-tape"><div><Titled info={info} title={children} /></div>{right ? <em>{right}</em> : null}</li>;
}

/** A switch on a plate: its name (what it does behind its "i"), the switch at the right, and what it said once thrown. */
export function Tool({ title, info, action, note }: { title: string; info?: ReactNode; action: ReactNode; note?: ReactNode }) {
  return <li className="cd-tool">
    <div><Titled info={info} title={title} /></div>
    <div className="cd-tool-action">{action}</div>
    {note ? <p className="cd-tool-note" role="status">{note}</p> : null}
  </li>;
}

/** A state in a word, for the right of a line: a small lamp and the word. */
export function State({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`cd-state is-${tone}`}><Lamp size="sm" tone={tone} />{children}</span>;
}
