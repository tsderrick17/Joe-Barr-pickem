import type { ReactNode } from "react";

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

/** A figure on flip cards: each character its own amber card, read aloud as the whole value. */
export function Readout({ value, label }: { value: string; label?: string }) {
  return <span aria-label={label ?? value} className="cd-readout" role="img">
    {[...value].map((character, index) => (character === " " ? <i key={index} /> : <b key={index}>{character}</b>))}
  </span>;
}

/** A brass switch: the panel's button. `lit` is the one main action on a plate. */
export function Switch({ children, onClick, busy = false, disabled = false, lit = false, label }: { children: ReactNode; onClick: () => void; busy?: boolean; disabled?: boolean; lit?: boolean; label?: string }) {
  return <button aria-busy={busy || undefined} aria-label={label} className={`cd-switch${lit ? " is-lit" : ""}`} disabled={disabled || busy} onClick={onClick} type="button">{children}</button>;
}

/** A plate in a brass bezel, its name engraved across the top; `actions` sit at the top right. */
export function Plate({ title, line, actions, children, label, tone }: { title?: string; line?: ReactNode; actions?: ReactNode; children?: ReactNode; label?: string; tone?: Tone }) {
  return <section aria-label={label ?? title} className={`cd-plate${tone ? ` is-${tone}` : ""}`}>
    {title || actions ? <div className="cd-plate-head">
      {title ? <h2>{title}</h2> : <span />}
      {actions ? <div className="cd-actions">{actions}</div> : null}
      {line ? <p>{line}</p> : null}
    </div> : null}
    {children}
  </section>;
}

/** The page's verdict: a big lamp, the headline, one line, the actions, and anything open listed under it. */
export function Verdict({ tone, title, line, actions, children }: { tone: Tone; title: string; line?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <section aria-label={title} className={`cd-plate cd-verdict is-${tone}`} role="status">
    <div className="cd-verdict-head">
      <Lamp size="lg" tone={tone} />
      <div><h2>{title}</h2>{line ? <p>{line}</p> : null}</div>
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
export function Line({ title, sub, right, tone }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; tone?: Tone }) {
  return <li className={`cd-line${tone ? ` is-${tone}` : ""}`}>
    {tone ? <Lamp size="sm" tone={tone} /> : <span aria-hidden="true" className="cd-line-mark" />}
    <div><b>{title}</b>{sub ? <small>{sub}</small> : null}</div>
    {right ? <div className="cd-line-right">{right}</div> : null}
  </li>;
}

/** A strip of ticker tape: one warning, typed out. */
export function Tape({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <li className="cd-tape"><span>{children}</span>{right ? <em>{right}</em> : null}</li>;
}

/** A switch on the emergency plate: its name and what it does, the switch at the right, and what it said once thrown. */
export function Tool({ title, line, action, note }: { title: string; line: ReactNode; action: ReactNode; note?: ReactNode }) {
  return <li className="cd-tool">
    <div><b>{title}</b><small>{line}</small></div>
    <div className="cd-tool-action">{action}</div>
    {note ? <p className="cd-tool-note" role="status">{note}</p> : null}
  </li>;
}

/** A state in a word, for the right of a line: a small lamp and the word. */
export function State({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`cd-state is-${tone}`}><Lamp size="sm" tone={tone} />{children}</span>;
}
