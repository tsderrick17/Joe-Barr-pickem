"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import PullChainScene from "@/components/pull-chain-scene";
import { PUFF_AT } from "@/lib/pull-chain.js";
import { CLOTH, KNOBS, FOOTBALL_FRAMES, EASES, type Pool, type Values, type EaseTarget, type Settings, type Update, type Piece } from "@/components/workshop/settings";

// The controls in a piece's settings panel (sliders, choices, text) and the pull-to-refresh demo they drive.

function Knobs({ group, values, update }: { group: string; values: Values; update: Update }) {
  return (
    <div className="asset-knobs">
      {KNOBS[group].map((knob) => (
        <label className="asset-knob" key={knob.key}>
          <span>{knob.label}</span>
          <input max={knob.max} min={knob.min} onChange={(event) => { const value = Number(event.target.value); update((current) => ({ ...current, knobs: { ...current.knobs, [knob.key]: value } })); }} step={knob.step} type="range" value={values[knob.key]} />
          <output>{values[knob.key]}{knob.unit === "x" ? "x" : knob.unit}</output>
        </label>
      ))}
    </div>
  );
}
export const knobsFor = (group: string, settings: Settings, update: Update) => <Knobs group={group} update={update} values={settings.knobs} />;

export const easingChoice = (target: EaseTarget, ease: Settings["ease"], update: Update) => (
  <Choice label="Easing" onChange={(choice) => update((current) => ({ ...current, ease: { ...current.ease, [target]: choice } }))} options={EASES} value={ease[target]} />
);

/** Showing this piece larger or smaller in its tile: the Workshop's own view, left out of the settings to copy. */
export function ZoomControl({ piece, settings, update }: { piece: Piece; settings: Settings; update: Update }) {
  const value = settings.zoom[piece.id] ?? 1;
  return (
    <label className="asset-knob">
      <span>Zoom in tile</span>
      <input max={2.5} min={0.4} onChange={(event) => { const zoom = Number(event.target.value); update((current) => ({ ...current, zoom: { ...current.zoom, [piece.id]: zoom } })); }} step={0.05} type="range" value={value} />
      <output>{value}x</output>
    </label>
  );
}

export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<readonly [T, string]>; value: T; onChange: (value: T) => void }) {
  return (
    <div aria-label={label} className="asset-choice" role="group">
      <span>{label}</span>
      <div>
        {options.map(([key, text]) => <button aria-pressed={value === key} key={key} onClick={() => onChange(key)} type="button">{text}</button>)}
      </div>
    </div>
  );
}

export function TextField({ label, value, onChange, maxLength = 24, numeric = false }: { label: string; value: string; onChange: (value: string) => void; maxLength?: number; numeric?: boolean }) {
  return (
    <label className="asset-choice">
      <span>{label}</span>
      <input className="asset-text" inputMode={numeric ? "numeric" : undefined} maxLength={maxLength} onChange={(event) => onChange(numeric ? event.target.value.replace(/\D/g, "") : event.target.value)} type="text" value={value} />
    </label>
  );
}

const PULL_WIDTH = 390, PULL_HEIGHT = 56, PULL_MS = 1400;   // the header's own size; a full pull takes this long

/** The pull-down-to-refresh scene. It sits where the slider puts it; a tap plays a whole pull, as a finger would, dust and all. */
function PullDemo({ at, plays, width }: { at: number; plays: number; width: number }) {
  const [run, setRun] = useState<{ progress: number; since: number } | null>(null);
  useEffect(() => {
    if (plays === 0) return;
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const elapsed = now - started;
      if (elapsed >= PULL_MS + 600) { setRun(null); return; }
      setRun({ progress: Math.min(1, elapsed / PULL_MS), since: Math.max(0, elapsed - PULL_MS * PUFF_AT) });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [plays]);
  const progress = run ? run.progress : at;
  const landed = progress >= PUFF_AT;
  return <PullChainScene height={PULL_HEIGHT} landed={landed} progress={progress} since={run && landed ? run.since : 1000} stretchedSince={null} width={width} />;
}

/** The strip drawn as wide as its tile has room for at the tile's zoom (live it is as wide as the screen), so none of it is cut off. */
export function PullFit({ at, plays }: { at: number; plays: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(PULL_WIDTH);
  useEffect(() => {
    const stage = box.current?.parentElement;
    if (!stage) return;
    const watch = new ResizeObserver(() => {
      const style = getComputedStyle(stage);
      const zoom = Number(style.getPropertyValue("--asset-zoom")) || 1;
      const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setWidth(Math.max(120, Math.min(PULL_WIDTH, Math.floor(room / zoom))));
    });
    watch.observe(stage);
    return () => watch.disconnect();
  }, []);
  return <div className="pull-chain asset-pull" ref={box} style={{ height: PULL_HEIGHT, width }}><PullDemo at={at} plays={plays} width={width} /></div>;
}

/** "2025, 2023" as years, at most six. */
export const parseYears = (text: string) => text.split(/[^0-9]+/).filter((year) => year.length >= 2 && year.length <= 4).slice(0, 6).map(Number);

/** The banner's colours when they are not the pool's own: the variables its cloth reads, moved by the three knobs; none at all while they are live. */
export function clothVars(pool: Pool, knobs: Values): CSSProperties {
  const hue = knobs[`${pool}Hue`], light = knobs[`${pool}Light`], strength = knobs[`${pool}Strength`];
  if (!hue && !light && strength === 1) return {};
  const tone = ([l, c, h]: readonly [number, number, number]) => `oklch(${Math.min(0.95, Math.max(0.05, l + light)).toFixed(3)} ${(c * strength).toFixed(3)} ${((h + hue + 360) % 360).toFixed(1)})`;
  return { "--banner": tone(CLOTH[pool].base), "--banner-dark": tone(CLOTH[pool].dark), "--banner-light": tone(CLOTH[pool].light) } as CSSProperties;
}

export const stepFrame = (frame: number, by: number) => ((frame - 1 + by + FOOTBALL_FRAMES) % FOOTBALL_FRAMES) + 1;
