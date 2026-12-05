"use client";

import { type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import AtsResultStamp from "@/components/ats-result-stamp";
import { BowlCrest, BowlMegaphone } from "@/components/bowl-pool-marks";
import BowlScoreTile from "@/components/bowl-score-tile";
import FootballLoader from "@/components/football-loader";
import SurvivorPokerChip from "@/components/survivor-poker-chip";
import TrophyBanner from "@/components/trophy-banner";
import { strokeJitter } from "@/lib/stroke-jitter";
import { ChoiceChips } from "@/components/commissioner/choice-chips";
import { easingChoice, Choice, TextField, PullFit, parseYears, clothVars, stepFrame } from "@/components/workshop/controls";
import { CLOTH, POOLS, cssVars, CHIP_TEAMS, PENNANT_TEAMS, FOOTBALL_FRAMES, CHIP_STATES, CHIP_SIZES, easeVars, type Pool, type Settings, type Piece } from "@/components/workshop/settings";

/**
 * The pieces on the Workshop board: the real components with sample data, and the settings each one can be tuned with. A setting changes only
 * the Workshop (each is a CSS variable or prop whose live value is what players see), so it can be tried here and then copied into the code.
 * Nothing here reads or writes pool data.
 */

export const PIECES: Piece[] = [
  {
    id: "chip",
    title: "Survivor poker chip",
    note: "One Survivor chip: choose its team, state and size, and tap it to toss it. Each toss leans its axis and runs for a random time within the limits.",
    zoom: 1.5,
    knobGroup: "chip",
    draw: ({ settings: { chip, knobs }, plays, play }) => (
      <button aria-label="Toss the chip" className={`asset-chip-button is-${chip.size}`} onClick={play} type="button">
        <SurvivorPokerChip
          abbreviation={chip.team}
          animate={plays > 0}
          idleSpin={chip.spinning}
          key={`${plays}-${chip.team}-${chip.size}`}
          official={chip.state === "official"}
          selected={chip.state === "picked" || chip.state === "official"}
          showEdge
          size={chip.size}
          teamName={CHIP_TEAMS.find(([key]) => key === chip.team)?.[1] ?? chip.team}
          tossRange={{ leanMin: Math.min(knobs.leanMin, knobs.leanMax), leanMax: Math.max(knobs.leanMin, knobs.leanMax), msMin: Math.min(knobs.msMin, knobs.msMax), msMax: Math.max(knobs.msMin, knobs.msMax) }}
          unavailable={chip.state === "unavailable"}
        />
      </button>
    ),
    controls: ({ chip }, update) => <>
      <div className="asset-choice"><span>Team</span><ChoiceChips label="Team" onChange={(team) => update((current) => ({ ...current, chip: { ...current.chip, team } }))} options={CHIP_TEAMS.map(([key, name]) => ({ value: key, label: name }))} value={chip.team} /></div>
      <Choice label="State" onChange={(state) => update((current) => ({ ...current, chip: { ...current.chip, state } }))} options={CHIP_STATES} value={chip.state} />
      <Choice label="Size" onChange={(size) => update((current) => ({ ...current, chip: { ...current.chip, size } }))} options={CHIP_SIZES} value={chip.size} />
      <Choice label="Idle spin" onChange={(spin) => update((current) => ({ ...current, chip: { ...current.chip, spinning: spin === "on" } }))} options={[["off", "Off"], ["on", "On"]] as const} value={chip.spinning ? "on" : "off"} />
    </>,
  },
  {
    id: "submit",
    title: "Submit button",
    note: "The receipt's Submit button. While picks are unsaved a sheen sweeps across it and then it presses itself, once per cycle. Tap it to start the cycle over.",
    zoom: 1.5,
    tapToPlay: true,
    knobGroup: "submit",
    style: (settings) => cssVars("submit", settings.knobs),
    draw: ({ settings, plays }) => (
      <div className="asset-submit asset-in-context slate-receipt-ticket" key={plays}>
        <span className="asset-context">{settings.submitState === "unsaved" ? "2 of 2 picked" : "Saved"}</span>
        {/* the tile itself is the button that replays it; this one is only the look */}
        <button aria-hidden="true" className={`slate-receipt-print ${settings.submitState === "unsaved" ? "needs-attention" : ""}`} tabIndex={-1} type="button">SUBMIT</button>
      </div>
    ),
    controls: ({ submitState }, update) => <Choice label="Picks" onChange={(value) => update((current) => ({ ...current, submitState: value }))} options={[["unsaved", "Unsaved"], ["saved", "Saved"]] as const} value={submitState} />,
  },
  {
    id: "highlight",
    title: "Pick highlight",
    note: "The pen stroke that marks a Slate pick, sweeping in from the left. Each stroke wanders a little at random within the wander limits; tap it to draw a new one.",
    zoom: 1.4,
    tapToPlay: true,
    knobGroup: "highlight",
    easeTarget: "highlight",
    style: (settings) => ({ ...cssVars("highlight", settings.knobs), ...easeVars("highlight", settings) }),
    draw: ({ settings: { strokeText, knobs }, plays, copy }) => (
      <span className="asset-highlight asset-in-context" key={plays}>
        <span className="slate-team-label slate-team-label--selected slate-team-label--from-left slate-team-label--new" style={strokeJitter(`asset-${copy}-${plays}`, { x: knobs.jitterX, y: knobs.jitterY, turn: knobs.jitterTurn })}><span>{strokeText || "Chiefs"}</span></span>
        <span className="asset-context">−3.5 · the pick</span>
      </span>
    ),
    controls: (settings, update) => <>
      <TextField label="Name" maxLength={18} onChange={(value) => update((current) => ({ ...current, strokeText: value }))} value={settings.strokeText} />
      {easingChoice("highlight", settings.ease, update)}
    </>,
  },
  {
    id: "pennant",
    title: "Bowl Pool megaphone",
    note: "A cheerleader's megaphone in the school's colors, raised when a Bowl Pool team is picked. Tap it to raise it again.",
    zoom: 2,
    tapToPlay: true,
    knobGroup: "pennant",
    easeTarget: "pennant",
    style: (settings) => ({ ...cssVars("pennant", settings.knobs), ...easeVars("pennant", settings) }),
    // At rest it is already up, as a picked team's is; it raises when tapped (an animation running on load also drew its lettering unevenly).
    draw: ({ settings: { pennantTeam }, plays }) => <span className={`bowl-team-pick ${plays > 0 ? "is-new" : ""}`} key={`${plays}-${pennantTeam}`}><BowlMegaphone side="left" team={PENNANT_TEAMS[pennantTeam]} /></span>,
    controls: (settings, update) => <>
      <div className="asset-choice"><span>School</span><ChoiceChips label="School" onChange={(team) => update((current) => ({ ...current, pennantTeam: team as keyof typeof PENNANT_TEAMS }))} options={Object.values(PENNANT_TEAMS).map((team) => ({ value: team.abbreviation, label: team.short_name }))} value={settings.pennantTeam} /></div>
      {easingChoice("pennant", settings.ease, update)}
    </>,
  },
  {
    id: "tile",
    title: "Split-flap counter",
    note: "The Bowl Card's split-flap counters: the large one is how many bowl games are left, the small one a player's wins beside their name. Live, each picks a pace between 120 and 160 ms a flip. Choose the style in its settings; both are shown at the same size. Tap it to flip again.",
    zoom: 1.6,
    tapToPlay: true,
    knobGroup: ({ flapStyle }) => (flapStyle === "large" ? "tile" : "wins"),
    draw: ({ settings: { tiles, knobs, flapStyle }, plays }) => {
      return flapStyle === "large"
        ? <BowlScoreTile key={`large-${plays}-${knobs.pace}-${tiles.remaining}`} large pace={knobs.pace} settled value={Number(tiles.remaining || 0)} />
        : <span className="asset-flap-small"><BowlScoreTile key={`small-${plays}-${knobs.paceWins}-${tiles.wins}`} pace={knobs.paceWins} settled value={Number(tiles.wins || 0)} /></span>;
    },
    controls: ({ tiles, flapStyle }, update) => <>
      <Choice label="Style" onChange={(style) => update((current) => ({ ...current, flapStyle: style }))} options={[["large", "Games left"], ["small", "Player wins"]] as const} value={flapStyle} />
      <TextField label="Games left" maxLength={2} numeric onChange={(remaining) => update((current) => ({ ...current, tiles: { ...current.tiles, remaining } }))} value={tiles.remaining} />
      <TextField label="Player wins" maxLength={2} numeric onChange={(wins) => update((current) => ({ ...current, tiles: { ...current.tiles, wins } }))} value={tiles.wins} />
    </>,
  },
  {
    id: "football",
    title: "Loading football",
    note: "The loading screen: the ball turning slowly and smoothly on its long axis, tipped nose-up. Tap it to pause; paused, drag the ball to turn it by hand or step through its 108 frames. With reduced motion it holds still.",
    zoom: 1.3,
    dark: true,
    tapToPlay: true,
    knobGroup: "football",
    style: ({ knobs, football }) => ({ ...cssVars("football", knobs), "--scrub-i": FOOTBALL_FRAMES - football.frame + 0.5 }) as CSSProperties,
    draw: ({ settings: { knobs, football }, update }) => {
      const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.buttons !== 1) return;
        const by = Math.round(event.movementX / 3);
        if (by) update((current) => ({ ...current, football: { paused: true, frame: stepFrame(current.football.frame, by) } }));
      };
      // Paused, the ball turns under a dragging finger instead of the board moving.
      return (
        <div className={`asset-football ${football.paused ? "is-scrubbing" : ""} ${knobs["--football-wobble"] > 0 ? "has-wobble" : ""}`} data-own-gestures={football.paused ? "" : undefined} onPointerMove={football.paused ? drag : undefined}>
          <FootballLoader />
        </div>
      );
    },
    controls: ({ football }, update) => (
      <label className="asset-knob">
        <span>Frame</span>
        <input aria-label="Football frame" max={FOOTBALL_FRAMES} min={1} onChange={(event) => { const frame = Number(event.target.value); update((current) => ({ ...current, football: { paused: true, frame } })); }} step={1} type="range" value={football.frame} />
        <output>{football.paused ? `${football.frame}/${FOOTBALL_FRAMES}` : "playing"}</output>
      </label>
    ),
    actions: ({ football }, update) => <>
      <button className="asset-replay" onClick={() => update((current) => ({ ...current, football: { ...current.football, paused: !current.football.paused } }))} type="button">{football.paused ? "Play" : "Pause"}</button>
      <button className="asset-replay" onClick={() => update((current) => ({ ...current, football: { paused: true, frame: stepFrame(current.football.frame, -1) } }))} type="button">Step back</button>
      <button className="asset-replay" onClick={() => update((current) => ({ ...current, football: { paused: true, frame: stepFrame(current.football.frame, 1) } }))} type="button">Step on</button>
    </>,
  },
  {
    id: "stamp",
    title: "Result stamp",
    note: "The W or L stamped on a settled pick, as on the ticket and the Slate. Tap it to switch between W and L.",
    zoom: 2.2,
    tapToPlay: true,
    draw: ({ settings: { stamp }, plays }) => {
      const result = plays % 2 === 0 ? stamp.result : stamp.result === "win" ? "loss" : "win";
      // The stamp beside the final it was graded on: the Chiefs at -3.5 cover by winning by 7, and miss by losing by 3.
      return <span className="asset-stamp asset-in-context">
        <AtsResultStamp result={result} tilted={stamp.tilted === "yes"} variant={stamp.variant} />
        <span className="asset-context">{result === "win" ? "Won 27–20" : "Lost 20–23"}</span>
      </span>;
    },
    controls: ({ stamp }, update) => <>
      <Choice label="Result" onChange={(result) => update((current) => ({ ...current, stamp: { ...current.stamp, result } }))} options={[["win", "W"], ["loss", "L"]] as const} value={stamp.result} />
      <Choice label="Style" onChange={(variant) => update((current) => ({ ...current, stamp: { ...current.stamp, variant } }))} options={[["ticket", "Ticket"], ["mark", "Slate mark"]] as const} value={stamp.variant} />
      <Choice label="Tilted" onChange={(tilted) => update((current) => ({ ...current, stamp: { ...current.stamp, tilted } }))} options={[["no", "No"], ["yes", "Yes"]] as const} value={stamp.tilted} />
    </>,
  },
  {
    id: "crest",
    title: "Bowl crest",
    note: "The Bowl Pool heading: gold rules that draw out from the stars, varsity lettering, and the season. Tap it to draw the rules again.",
    tapToPlay: true,
    knobGroup: "crest",
    easeTarget: "crest",
    style: (settings) => ({ ...cssVars("crest", settings.knobs), ...easeVars("crest", settings) }),
    draw: ({ settings: { crest }, plays }) => (
      <span className="asset-row" key={plays}>
        <BowlCrest seasonSuffix={crest.suffix} seasonYear={Number(crest.season) || 2026} title={crest.title || "BOWL CARD"} />
      </span>
    ),
    controls: ({ crest, ease }, update) => <>
      {easingChoice("crest", ease, update)}
      <TextField label="Title" maxLength={14} onChange={(title) => update((current) => ({ ...current, crest: { ...current.crest, title: title.toUpperCase() } }))} value={crest.title} />
      <TextField label="Season" maxLength={4} numeric onChange={(season) => update((current) => ({ ...current, crest: { ...current.crest, season } }))} value={crest.season} />
      <TextField label="Ends with" maxLength={12} onChange={(suffix) => update((current) => ({ ...current, crest: { ...current.crest, suffix } }))} value={crest.suffix} />
    </>,
  },
  {
    id: "pull",
    title: "Pull to refresh",
    note: "The first-down chain that comes down when the Home Screen app is pulled to refresh: the pole drops and lands in a puff of dust, then the down counter slides from 4 to 1, the signal to let go. Slide to pull it by hand; tap to watch a whole pull.",
    zoom: 2.2,
    tapToPlay: true,
    draw: ({ settings, plays }) => <PullFit at={settings.pullAt} plays={plays} />,
    controls: ({ pullAt }, update) => (
      <label className="asset-knob">
        <span>Pulled</span>
        <input aria-label="How far it is pulled" max={1.3} min={0} onChange={(event) => { const value = Number(event.target.value); update((current) => ({ ...current, pullAt: value })); }} step={0.01} type="range" value={pullAt} />
        <output>{pullAt.toFixed(2)}</output>
      </label>
    ),
  },
  {
    id: "banner",
    title: "Trophy banner",
    note: "A champion's banner as it hangs over the Trophy Room's table: cut-felt lettering on a swallowtailed cloth that waves and sways. Tap it to hang it again. Choose the pool, change the words, or turn the cloth's colour.",
    zoom: 1.3,
    dark: true,
    tapToPlay: true,
    knobGroup: ({ bannerPool }) => `banner-${bannerPool}`,
    draw: ({ settings, plays }) => {
      const pool = settings.bannerPool;
      const { tag, name, years } = settings.banners[pool];
      const list = parseYears(years);
      const look = clothVars(pool, settings.knobs);
      return (
        <div className="trophy-rafters asset-rafters" data-pool={pool} style={look}>
          <div className={plays > 0 ? "trophy-banner" : undefined} key={`${plays}-${pool}`} style={{ "--i": 0, width: "8.6rem" } as CSSProperties}>
            <TrophyBanner index={POOLS.indexOf(pool)} key={`${plays}-${pool}-${JSON.stringify(look)}-${tag}-${name}-${list.join()}`} name={name} tag={tag} years={list} />
          </div>
        </div>
      );
    },
    controls: ({ banners, bannerPool: pool }, update) => {
      const set = (change: Partial<Settings["banners"][Pool]>) => update((current) => ({ ...current, banners: { ...current.banners, [pool]: { ...current.banners[pool], ...change } } }));
      return <>
        <Choice label="Pool" onChange={(choice) => update((current) => ({ ...current, bannerPool: choice }))} options={POOLS.map((key) => [key, CLOTH[key].title.replace(" banner", "")] as const)} value={pool} />
        <TextField label="Title" maxLength={24} onChange={(tag) => set({ tag })} value={banners[pool].tag} />
        <TextField label="Name" maxLength={14} onChange={(name) => set({ name })} value={banners[pool].name} />
        <label className="asset-choice">
          <span>Years</span>
          <input className="asset-text" inputMode="numeric" maxLength={30} onChange={(event) => set({ years: event.target.value.replace(/[^0-9, ]/g, "") })} type="text" value={banners[pool].years} />
        </label>
      </>;
    },
  },
];
export const pieceById = (id: string) => PIECES.find((piece) => piece.id === id);
