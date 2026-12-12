"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import ROOM_PICTURES from "@/lib/clubhouse-room.json";
import { haptic } from "@/lib/haptics-client";
import { toggleSiteTheme } from "@/lib/site-theme.js";
import { RoomNews, type Picture, type RoomFeed } from "@/components/clubhouse/room-boards";

/**
 * The clubhouse room: one picture of a grand beach bungalow (by day, and at night with the pool lit), its two live boards (the Big Board
 * and the spreads), and a tap spot with a gilt name plate over each thing in it. The real clubhouse (/clubhouse) and the Lab both draw it.
 */

/** Where a spot in the room leads. */
export type Room = "board" | "trophies" | "survivor" | "bowl" | "chat" | "constitution" | "snapshot";

const PICTURES: Record<string, Picture> = ROOM_PICTURES;

/** Each thing in the picture that can be tapped: where it goes, the name on its plate, and where the plate sits. */
const SPOTS: ReadonlyArray<{ spot: string; room: Room; name: string; tag?: string; label: "above" | "below" | "none" | "free"; at?: { x: number; y: number }; wideAt?: { x: number; y: number }; fullAt?: { x: number; y: number }; ticket?: boolean; realOnly?: boolean }> = [
  // The poker table comes first: it is the biggest thing in the picture, so everything smaller stays on top of it.
  { spot: "survivor", room: "survivor", name: "Survivor", label: "below" },
  // The bottles on the back bar open the pool chat too, like the chat plate by the stools (no plate of its own; the real clubhouse only).
  { spot: "bottles", room: "chat", name: "Bottles on the back bar: open Pool chat", label: "none", realOnly: true },
  // The spreads under the Big Board are where picks are made: the board itself opens the Big Board with your ticket ready (it needs
  // no label: it looks like the ticket), and so does the "Your picks" button, which stands by itself in the gap between the chairs.
  { spot: "sportsbook", room: "board", name: "Make your picks", label: "none", ticket: true },
  // The chalkboard itself (not only its "Snapshot" pill) opens the Season Snapshot: the same rectangle, no plate of its own.
  { spot: "chalkface", room: "snapshot", name: "Chalkboard: open Season Snapshot", label: "none" },
  { spot: "trophies", room: "trophies", name: "Trophy Room", tag: "Trophies", label: "above" },
  { spot: "board", room: "board", name: "The Big Board", label: "above" },
  // The chat plate stands on the bar stools just above the chalkboard (owner, 2026-11-22).
  { spot: "chat", room: "chat", name: "Pool chat", tag: "Chat", label: "free", at: { x: 0.835, y: 0.575 }, fullAt: { x: 0.835, y: 0.575 }, wideAt: { x: 0.768, y: 0.635 } },
  // The chalkboard on its stand between the table and the bar: the Season Snapshot, sketched in chalk (and from the Bowl Pool's opening day, its chart).
  // A small "Snapshot" pill sits on the board's upper edge so it reads as tappable (owner, 2026-11-22); above your ticket on a phone.
  { spot: "chalkboard", room: "snapshot", name: "Season Snapshot", tag: "Snapshot", label: "free", at: { x: 0.78, y: 0.66 }, fullAt: { x: 0.8, y: 0.66 }, wideAt: { x: 0.83, y: 0.72 } },
  { spot: "constitution", room: "constitution", name: "Constitution", tag: "Rules", label: "below" },
  // Notifications: a plate like the others, up in the thatch at the right where it covers nothing (the real clubhouse only: it opens
  // the player's own settings).
  { spot: "notify", room: "board", name: "Notifications", tag: "Notifications", label: "free", at: { x: 0.8, y: 0.19 }, fullAt: { x: 0.8, y: 0.25 }, wideAt: { x: 0.745, y: 0.186 }, realOnly: true },
];

/** The room's lamp, by picture shape (tall, filling the phone, wide): tapping the ceiling light turns the lights down for night, or up for day (nothing else in the room does). */
const LAMPS: Record<"tall" | "full" | "wide", Array<{ name: string; x: number; y: number }>> = {
  tall: [{ name: "ceiling light", x: 0.53, y: 0.04 }],
  full: [{ name: "ceiling light", x: 0.53, y: 0.12 }],
  wide: [{ name: "ceiling light", x: 0.49, y: 0.15 }],
};

/** The site's day or night, as the header's switch sets it (read straight from the page, before the header has had a turn). */
function nightNow() {
  const theme = document.documentElement.dataset.theme;
  if (theme) return theme === "night";
  try { return window.localStorage.getItem("pickem-theme") === "night"; } catch { return false; }
}
function followTheme(change: () => void) {
  window.addEventListener("pickem-theme-change", change);
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => { window.removeEventListener("pickem-theme-change", change); watch.disconnect(); };
}
/** The back bar's shelves of bottles, by picture (as fractions of it), which open the chat. */
const BOTTLES: Record<string, { x: number; y: number; w: number; h: number }> = {
  "-wide": { x: 0.715, y: 0.41, w: 0.125, h: 0.17 },
  "-full": { x: 0.86, y: 0.4, w: 0.14, h: 0.13 },
};

/** A desktop (900px and wider) gets the wide picture, known on the first render so a desktop never loads the phone's picture first. */
const WIDE_QUERY = "(min-width: 900px)";
const wideNow = () => window.matchMedia(WIDE_QUERY).matches;
function followWide(change: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

/**
 * The real clubhouse's room picture for this screen, as RoomScene draws it: started as soon as the page opens, before the pool's data is
 * in, so the picture is already on its way when the room appears.
 */
export function warmRoomPicture() {
  const image = new window.Image();
  image.decoding = "async";
  image.fetchPriority = "high";
  image.src = `/lab/clubhouse/room-${nightNow() ? "night" : "day"}${wideNow() ? "-wide" : "-full"}.webp`;
}

/**
 * The room itself: the picture by day and at night, the two live boards, and a tap spot over each thing in it with its name plate.
 * In the Lab a tap opens one of the Lab's rooms (`onSpot`); in the real clubhouse every spot is a link to the real page (`hrefFor`).
 * `full` lets the picture fill the screen under the site's bar (the real clubhouse); the Lab shows it as a framed picture.
 */
export function RoomScene({ feed, onSpot, hrefFor, full = false }: { feed: RoomFeed; onSpot?: (spot: string, room: Room, ticket?: boolean) => void; hrefFor?: (spot: string) => string | null; full?: boolean }) {
  // Whether the lights are down, followed from the site's theme, so a lamp's label says what tapping it does.
  // Read where it is drawn, so the first render already knows (the picture it loads first is the one on screen).
  const night = useSyncExternalStore(followTheme, nightNow, () => false);
  // A phone gets the tall picture; a desktop (900px and wider) gets the wide one: the same room through a longer lens, everything in
  // one view, with its own positions for every label.
  const wide = useSyncExternalStore(followWide, wideNow, () => false);
  // Only the picture on screen loads at once; the other (day or night) follows once the room has settled, so the lamp switch is still
  // instant but the first load carries one picture, not two.
  const [settled, setSettled] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setSettled(true), 2500); return () => window.clearTimeout(timer); }, []);
  // The real clubhouse on a phone has its own taller picture, to fill the screen.
  const key = wide ? "-wide" : full ? "-full" : "";
  const base = PICTURES[`day${key}`] ?? PICTURES.day;
  const picture: Picture = { ...base, spots: { ...base.spots, ...(BOTTLES[key] ? { bottles: BOTTLES[key] } : {}), ...(base.spots.chalkboard ? { chalkface: base.spots.chalkboard } : {}) } };
  const news = feed.news;
  // The poker table is whichever pool is being played: Survivor while it runs, the Bowl Pool in bowl season (in the Bowl Pool's navy and
  // gold), never both; between the two (Survivor decided, the Bowl Pool not open yet) it has no plate. (Both are always on the board's tabs.)
  const survivorActive = feed.survivorActive ?? !feed.survivorOver;
  const table: "survivor" | "bowl" | null = survivorActive ? "survivor" : feed.bowl ? "bowl" : null;
  const taken = table === "bowl";
  // Bowl season while Survivor is still being played: the table stays Survivor's, and a second plate, the Bowl Pool's in its navy and
  // gold, hangs right below Survivor's, so the Bowl Pool (and a seat to claim) is never hidden in the room.
  const both = survivorActive && Boolean(feed.bowl);
  const spots = SPOTS.flatMap((item) => {
    if (item.spot === "survivor") return table === null ? [] : taken ? [{ ...item, room: "bowl" as Room, name: "Bowl Pool" }] : [item];
    return [item];
  }).filter(({ spot, at, realOnly }) => (at || picture.spots[spot]) && !(realOnly && !hrefFor) && (!hrefFor || hrefFor(spot) !== null));
  const room = useRef<HTMLElement>(null);
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const node = room.current;
    if (!node) return;
    const measure = () => setFrame({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const scene = (
    <nav aria-label="Clubhouse rooms" className={`club-room${wide ? " is-wide" : ""}${full ? " is-full" : ""}`} ref={room} style={{ aspectRatio: `${picture.width} / ${picture.height}`, ["--room-aspect" as string]: picture.width / picture.height }}>
      {!night || settled ? <Image alt="The clubhouse: a bright lounge with glass doors onto a pool patio" className="club-room-picture is-day" fetchPriority={night ? "low" : "high"} height={picture.height * 2} loading="eager" priority={!night} src={`/lab/clubhouse/room-day${key}.webp`} unoptimized width={picture.width * 2} /> : null}
      {night || settled ? <Image alt="The clubhouse at night, the pool lit outside" className="club-room-picture is-night" fetchPriority={night ? "high" : "low"} height={picture.height * 2} loading="eager" priority={night} src={`/lab/clubhouse/room-night${key}.webp`} unoptimized width={picture.width * 2} /> : null}
      <RoomNews feed={feed} frame={frame} night={night} picture={picture} />
      {spots.map(({ spot, room: next, name, tag, label, at: tall, wideAt, fullAt, ticket }) => {
        const free = wide ? wideAt ?? tall : full ? fullAt ?? tall : tall;
        // Filling the screen crops the picture a little at its sides; a plate that would be cut off there is drawn in from the edge: the
        // chimney's (Trophies, Rules) at the left, the bar's chat plate at the right. (The chat plate's red new-message flag hangs off its
        // left end, into the room, so it never needs room at the edge.)
        // The chalkboard stands in front of the games counter: the counter's spot stops at the board's top, so a tap on the board
        // always opens the Season Snapshot and a tap on the counter above it your ticket.
        const chalk = picture.spots.chalkboard;
        const at = spot === "sportsbook" && chalk && picture.spots[spot].y + picture.spots[spot].h > chalk.y ? { ...picture.spots[spot], h: chalk.y - picture.spots[spot].y } : picture.spots[spot];
        let plateStyle: CSSProperties | undefined;
        if (full && frame && at && typeof window !== "undefined") {
          const crop = Math.max(0, (frame.width - document.documentElement.clientWidth) / 2) + 6;
          if (spot === "trophies" || spot === "constitution") plateStyle = { left: Math.max(0, crop - at.x * frame.width) };
        }
        const plate = label === "none" ? null : (
          <span className={`club-room-tag is-${label}${taken && spot === "survivor" ? " is-bowl-pool" : ""}${news[spot] ? " has-news" : ""}${spot === "chat" && feed.mail ? " has-mail" : ""}`} style={plateStyle}>
            <b aria-hidden="true">{tag ?? name}<i /></b>{news[spot] ? <small aria-hidden="true">{news[spot]}</small> : null}
            {spot === "chat" && feed.mail ? <span aria-label="New message" className="club-room-mail" role="img">
              {/* A drawn envelope (a typed ✉ was small and looked different on every phone): cream paper and the flap folded down. */}
              <svg aria-hidden="true" viewBox="0 0 24 17"><rect fill="rgb(252 247 236)" height="15" rx="2" stroke="rgb(120 30 26)" strokeWidth="1" width="22" x="1" y="1" /><path d="M1.8 15.2 9.6 8.6M22.2 15.2 14.4 8.6" fill="none" stroke="rgb(205 190 165)" strokeLinecap="round" strokeWidth="1" /><path d="M1.6 1.8 12 10.2 22.4 1.8" fill="rgb(238 228 208)" stroke="rgb(120 30 26)" strokeLinejoin="round" strokeWidth="1" /></svg>
            </span> : null}
          </span>
        );
        if (spot === "survivor" && both && at && !free) {
          const stackStyle = { left: `${(at.x + at.w * .27) * 100}%`, top: `${(at.y + at.h * .32) * 100}%` } as CSSProperties;
          const bowlPlate = (
            <span className={`club-room-tag is-bowl-pool${news.bowl ? " has-news" : ""}`}>
              <b aria-hidden="true">Bowl Pool<i /></b>{news.bowl ? <small aria-hidden="true">{news.bowl}</small> : null}
            </span>
          );
          return (
            <div className="club-room-plates" key={spot} style={stackStyle}>
              <button aria-label={name} className="club-room-plates-item is-survivor" onClick={() => { haptic("tick"); onSpot?.(spot, next, ticket); }} type="button">{plate}</button>
              <button aria-label="Bowl Pool" className="club-room-plates-item is-bowl" onClick={() => { haptic("tick"); onSpot?.("bowl", "bowl", ticket); }} type="button">{bowlPlate}</button>
            </div>
          );
        }
        const href = hrefFor?.(spot) ?? null;
        // A button that stands by itself in the picture, not over a thing in it; or placed by its corner over the thing, with no
        // transform (a transform would trap each label under the spots drawn after it).
        const className = free ? `club-room-bubble is-${spot}` : `club-room-spot is-${spot}${spot === "sportsbook" && feed.owed ? " is-owed" : ""}`;
        const style = (free ? { left: `${free.x * 100}%`, top: `${free.y * 100}%` } : { left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${at.w * 100}%`, height: `${at.h * 100}%` }) as CSSProperties;
        // A "#name" is not a page: it is a button that asks the screen to open that thing over the room (the chat).
        if (href && !href.startsWith("#")) return <Link aria-label={name} className={className} href={href} key={spot} onClick={() => haptic("tick")} style={style}>{plate}</Link>;
        return <button aria-label={name} className={className} key={spot} onClick={() => { haptic("tick"); onSpot?.(spot, next, ticket); }} style={style} type="button">{plate}</button>;
      })}
      {/* The lamps (the real clubhouse): tap one and the lights go down for night, or up for day, the same switch as the header's. */}
      {hrefFor ? LAMPS[wide ? "wide" : full ? "full" : "tall"].map((lamp) => (
        <button aria-label={`Turn the lights ${night ? "up (day)" : "down (night)"}: the ${lamp.name}`} className="club-room-lamp" key={lamp.name} onClick={() => { haptic("tick"); toggleSiteTheme(); }} style={{ left: `${lamp.x * 100}%`, top: `${lamp.y * 100}%` }} type="button" />
      )) : null}
    </nav>
  );
  return full ? <RoomStage>{scene}</RoomStage> : scene;
}

/**
 * The screen the room fills: from just under everything above it (the site's bar, and on a phone the account strip over it) to the
 * bottom of the screen, measured where it actually starts, so the whole room is in view without scrolling.
 */
function RoomStage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => node.style.setProperty("--stage-top", `${Math.max(0, node.getBoundingClientRect().top + window.scrollY)}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    window.addEventListener("resize", measure);
    return () => { watch.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  return <div className="club-room-stage" ref={stage}>{children}</div>;
}
