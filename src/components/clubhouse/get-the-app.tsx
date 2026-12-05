"use client";

import type { ReactNode } from "react";
import { CopyLink, useHomeScreen, type Help } from "@/components/add-to-home-screen";
import { androidBrowser } from "@/lib/home-screen.js";

/*
 * The clubhouse's Get the app (owner, 2026-12-05, option C1: opened from "Get the app" in the name menu). One card of the ticket's paper
 * with a numbered step for every tap and a drawing of what the phone shows at that tap, the button to press ringed in gold. The steps are
 * the ones the Notifications card gives (the same device rules in src/lib/home-screen.js), drawn for this phone and browser.
 * The drawings are plain shapes, not screenshots, so they never go stale with a phone's update, and they are hidden from screen readers
 * (the step's words say everything).
 */

const OPEN_IT = "Open it from your Home Screen";

function ShareGlyph({ x, y }: { x: number; y: number }) {
  return <path className="club-app-pic-blue" d={`M${x + 12} ${y + 15}V${y + 3}M${x + 8} ${y + 7}l4-4 4 4M${x + 6} ${y + 11}H${x + 5}a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1`} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />;
}

type Button = { glyph: "share" | string; ring?: boolean };

/** A browser's bar: the back arrow, the address, and its buttons, the one to tap ringed in gold. */
function BarPic({ buttons, top = false }: { buttons: Button[]; top?: boolean }) {
  const width = 330;
  const pill = width - 66 - buttons.length * 56;
  return <svg aria-hidden="true" className="club-app-pic" viewBox={`0 0 ${width} 70`}>
    <rect className="club-app-pic-chrome" height="58" rx={top ? 12 : 18} width={width - 2} x="1" y="6" />
    <text className="club-app-pic-blue-text" fontSize="26" x="20" y="43">‹</text>
    <rect className="club-app-pic-field" height="34" rx="10" width={pill} x="48" y="18" />
    <text className="club-app-pic-dim" fontSize="13" textAnchor="middle" x={48 + pill / 2} y="40">pickemjb.vercel.app</text>
    {buttons.map((button, index) => {
      const cx = 48 + pill + 34 + index * 56;
      return <g key={index}>
        {button.ring ? <circle className="club-app-pic-ring" cx={cx} cy="35" r="22" /> : null}
        {button.glyph === "share" ? <ShareGlyph x={cx - 12} y={21} /> : <text className="club-app-pic-blue-text" fontSize="21" fontWeight="700" textAnchor="middle" x={cx} y="42">{button.glyph}</text>}
      </g>;
    })}
  </svg>;
}

/** A phone's menu, the row to tap ringed in gold. */
function MenuPic({ rows, pick }: { rows: string[]; pick: string }) {
  const row = 42;
  return <svg aria-hidden="true" className="club-app-pic" viewBox={`0 0 330 ${rows.length * row + 4}`}>
    <rect className="club-app-pic-chrome" height={rows.length * row + 2} rx="12" width="328" x="1" y="1" />
    {rows.map((label, index) => {
      const y = 2 + index * row;
      const picked = label === pick;
      return <g key={label}>
        {picked ? <rect className="club-app-pic-band" height={row - 6} rx="8" width="320" x="5" y={y + 3} /> : index ? <line className="club-app-pic-line" x1="16" x2="314" y1={y} y2={y} /> : null}
        <text className={picked ? "club-app-pic-ink is-picked" : "club-app-pic-ink"} fontSize="16" x="18" y={y + 27}>{label}</text>
      </g>;
    })}
  </svg>;
}

/** The phone's "add" box: Cancel, its title, and the button that finishes it, ringed in gold, over the app's icon and name. */
function AddPic({ title, action }: { title: string; action: string }) {
  const ring = action.length > 3 ? 286 : 292;   // a longer word ("Install") sits in a wider ring, kept inside the box
  return <svg aria-hidden="true" className="club-app-pic" viewBox="0 0 330 112">
    <rect className="club-app-pic-chrome" height="110" rx="12" width="328" x="1" y="1" />
    <text className="club-app-pic-blue-text" fontSize="15" x="16" y="31">Cancel</text>
    <text className="club-app-pic-ink is-picked" fontSize="14" textAnchor="middle" x="160" y="31">{title}</text>
    <circle className="club-app-pic-ring" cx={ring} cy="26" r={action.length > 3 ? 28 : 22} />
    <text className="club-app-pic-blue-text" fontSize="16" fontWeight="700" textAnchor="middle" x={ring} y="32">{action}</text>
    <line className="club-app-pic-line" x1="1" x2="329" y1="52" y2="52" />
    <image height="44" href="/icons/icon-192.png" width="44" x="16" y="60" />
    <text className="club-app-pic-ink" fontSize="16" x="74" y="88">Lead Pipe Locks</text>
  </svg>;
}

/** A Home Screen with the pool's icon among the others, ringed in gold. */
function HomePic() {
  return <svg aria-hidden="true" className="club-app-pic" viewBox="0 0 330 92">
    <rect className="club-app-pic-home" height="90" rx="12" width="328" x="1" y="1" />
    {[22, 98, 250].map((x) => <rect className="club-app-pic-tile" height="50" key={x} rx="12" width="50" x={x} y="14" />)}
    <image height="50" href="/icons/icon-192.png" width="50" x="174" y="14" />
    <rect className="club-app-pic-ring is-square" height="56" rx="14" width="56" x="171" y="11" />
    <text className="club-app-pic-light" fontSize="11" textAnchor="middle" x="199" y="82">Lead Pipe…</text>
  </svg>;
}

function Step({ number, title, note, children }: { number: number; title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return <li className="club-app-step">
    <span aria-hidden="true" className="club-app-num">{number}</span>
    <b>{title}</b>
    {note ? <small>{note}</small> : null}
    {children ? <div className="club-app-pic-box">{children}</div> : null}
  </li>;
}

const IPHONE_SHARE_ROWS = ["Copy", "Add to Favorites", "Add to Home Screen", "Find on Page"];

function Steps({ help, userAgent, install }: { help: Help; userAgent: string; install: () => void }) {
  if (help === "iphone-safari" || help === "iphone-browser") {
    const safari = help === "iphone-safari";
    return <ol className="club-app-steps">
      <Step note={safari ? "Don’t see it? Tap ••• first." : "Don’t see it? Look in the ••• menu."} number={1} title={safari ? "Tap the Share button" : "Tap the Share button at the top"}>
        <BarPic buttons={safari ? [{ glyph: "share", ring: true }, { glyph: "•••" }] : [{ glyph: "share", ring: true }]} top={!safari} />
      </Step>
      <Step number={2} title="Scroll down, tap Add to Home Screen"><MenuPic pick="Add to Home Screen" rows={IPHONE_SHARE_ROWS} /></Step>
      <Step number={3} title="Tap Add"><AddPic action="Add" title="Add to Home Screen" /></Step>
      <Step note="Sign in once with your PIN." number={4} title={OPEN_IT}><HomePic /></Step>
    </ol>;
  }
  if (help === "iphone-in-app" || help === "android-in-app") {
    const browser = help === "iphone-in-app" ? "Safari" : "Chrome";
    return <ol className="club-app-steps">
      <Step note={<>It’s under the <strong>•••</strong> or <strong>⋮</strong> menu.</>} number={1} title={`Open this page in ${browser}`}>
        <MenuPic pick={`Open in ${browser}`} rows={["Copy Link", `Open in ${browser}`, "Share"]} />
      </Step>
      <Step note={<>Then paste it into {browser}’s address bar.</>} number={2} title="No such choice? Copy the link"><div className="club-app-copy"><CopyLink className="club-app-button is-plain" /></div></Step>
      <Step number={3} title={<>In {browser}, tap your name, then <strong>Get the app</strong></>} />
    </ol>;
  }
  if (help === "android-prompt" || help === "chromebook-prompt") {
    return <ol className="club-app-steps">
      <Step note="Your phone asks once to be sure." number={1} title="Tap Install"><button className="club-app-button" onClick={install} type="button">Install the app</button></Step>
      <Step number={2} title={help === "chromebook-prompt" ? "Open it from the launcher next time" : OPEN_IT}>{help === "chromebook-prompt" ? null : <HomePic />}</Step>
    </ol>;
  }
  if (help === "chromebook-steps") {
    return <ol className="club-app-steps">
      <Step note={<>Don’t see it? Click <strong>⋮</strong>, then <strong>Cast, save and share</strong>.</>} number={1} title="Click the install button at the right of the address bar">
        <BarPic buttons={[{ glyph: "⊕", ring: true }, { glyph: "⋮" }]} top />
      </Step>
      <Step number={2} title="Click Install"><AddPic action="Install" title="Install app?" /></Step>
      <Step number={3} title="It opens in its own window. Next time, open it from the launcher" />
    </ol>;
  }
  const browser = androidBrowser(userAgent);
  if (browser === "samsung") return <ol className="club-app-steps">
    <Step number={1} title="Tap the menu button ≡ at the bottom"><BarPic buttons={[{ glyph: "≡", ring: true }]} /></Step>
    <Step number={2} title="Tap Add page to, then Home screen"><MenuPic pick="Add page to" rows={["Bookmarks", "Add page to", "Share"]} /></Step>
    <Step number={3} title="Tap Add"><AddPic action="Add" title="Add to Home screen" /></Step>
    <Step number={4} title={OPEN_IT}><HomePic /></Step>
  </ol>;
  const firefox = browser === "firefox";
  return <ol className="club-app-steps">
    <Step note={firefox ? undefined : <>If you see <strong>Open in Chrome</strong>, tap that first.</>} number={1} title="Tap the menu button ⋮"><BarPic buttons={[{ glyph: "⋮", ring: true }]} top /></Step>
    <Step number={2} title={firefox ? "Tap Add app to Home screen" : "Tap Add to Home screen (or Install app)"}>
      <MenuPic pick={firefox ? "Add app to Home screen" : "Add to Home screen"} rows={firefox ? ["Bookmarks", "Add app to Home screen", "Share"] : ["New tab", "Bookmarks", "Add to Home screen", "Share"]} />
    </Step>
    <Step number={3} title={firefox ? "Tap Add" : "Tap Install"}><AddPic action={firefox ? "Add" : "Install"} title={firefox ? "Add to Home screen" : "Install app"} /></Step>
    <Step number={4} title={OPEN_IT}><HomePic /></Step>
  </ol>;
}

/** The pop-up's card: what the app is for in one line, then the steps for this device (or a tick once it is there). */
export function ClubGetTheApp() {
  const { help, userAgent, install } = useHomeScreen();
  return <div className="club-notify-card club-app-card" data-home-screen-help={help}>
    <header className="club-notify-head"><i>Get the</i><h3>APP</h3></header>
    {help === "installed" ? <p className="club-app-done">✓ You’re using the Lead Pipe Locks app.</p>
      : help === "installed-tab" ? <p className="club-app-done">✓ The app is on this device. Open it from your Home Screen.</p>
      : help === "none" ? <p className="club-app-lead">The app is for phones. Open the pool on your phone, tap your name, then Get the app.</p>
      : <>
        <p className="club-app-lead">Put the clubhouse on your Home Screen. It opens like an app, and it can buzz your phone when it matters.</p>
        <Steps help={help} install={install} userAgent={userAgent} />
      </>}
  </div>;
}
