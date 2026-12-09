"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * The Commissioner's control desk (owner, 2026-11-29: "Control desk sounds great"), one look for every Commissioner page: the clubhouse's
 * walnut, brass and green felt as a panel. Plates in brass bezels, real lamps for state (green, amber, red, glowing; always with a word),
 * amber flip readouts for the figures (like the room's boards), ticker tape for the warnings, brass switches for the buttons.
 */
export type Tone = "ok" | "warn" | "bad" | "off";

/** A panel lamp. Decorative: whatever it means is always said in words beside it. */
export function Lamp({ tone, size = "md" }: { tone: Tone; size?: "sm" | "md" | "lg" }) {
  return <span aria-hidden="true" className={`cd-lamp is-${tone} is-${size}`} />;
}

/**
 * A figure on split-flap cards, built like the classic Bowl Card's score tiles (owner, 2026-12-09: "an excellent example of how to do it
 * right"): every letter or digit on a card of one size, top and bottom halves with the seam between, punctuation on a narrow card, and each
 * word kept together so a long value wraps between words, never inside one. A long value uses smaller cards. Read aloud as the whole value.
 */
export function Readout({ value, label }: { value: string; label?: string }) {
  // As on the Bowl Card, a zero is the board's round O; a dash (a PIN not set) stands in for a digit, so it gets a full card.
  const card = (character: string, key: number) => {
    const glyph = character === "0" ? "O" : character === "-" ? "–" : character;
    return <span aria-hidden="true" className={`bowl-flap${/[A-Za-z0-9-]/.test(character) ? "" : " is-narrow"}`} key={key}>
      <span className="bowl-flap-half is-top"><span>{glyph}</span></span>
      <span className="bowl-flap-half is-bottom"><span>{glyph}</span></span>
    </span>;
  };
  const words = value.split(" ").filter(Boolean);
  return <span aria-label={label ?? value} className={`cd-readout${value.length > 6 ? " is-long" : ""}`} role="img">
    {words.map((word, index) => <span className="cd-readout-word" key={index}>{[...word].map(card)}</span>)}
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
