"use client";

import Link from "next/link";
import AccountMenu from "@/components/account-menu";
import { useHomeScreen } from "@/components/add-to-home-screen";
import { setSiteTheme } from "@/lib/site-theme.js";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { supabaseAuth } from "@/lib/supabase-auth";
import { forgetTabs, rememberTabs } from "@/lib/nav-tabs";
import { HapticTap } from "@/components/haptic-tap";
import { haptic } from "@/lib/haptics-client";
import { clubhouseModeOn, setClubhouseMode } from "@/lib/clubhouse-mode.js";

const NAVIGATION_RETRY_DELAYS_MS = [800, 2000, 4000];

/** Another tab changing the remembered clubhouse switch. */
const subscribeToStorage = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};

/**
 * The sun and the moon, drawn (not typed as characters) in one centred square: a typed sun or moon sits off-centre in its button
 * (each font draws it with its own side room, and the emoji sun worse), and turning the sun on night mode swung it off its middle.
 */
function ThemeGlyph({ sun }: { sun: boolean }) {
  return sun ? (
    <svg aria-hidden="true" focusable="false" height="1em" viewBox="1 1 22 22" width="1em">
      <g fill="rgb(255 190 40)">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => <path d="M12 1.6 14.2 5.4H9.8Z" key={angle} transform={`rotate(${angle} 12 12)`} />)}
      </g>
      <circle cx="12" cy="12" fill="rgb(255 165 20)" r="5.6" />
      <circle cx="10.4" cy="10.4" fill="rgb(255 215 90)" r="2.6" />
    </svg>
  ) : (
    <svg aria-hidden="true" focusable="false" height="1em" viewBox="1 1 22 22" width="1em">
      <path d="M15.6 3.2A9 9 0 1 0 20.8 15 7.4 7.4 0 0 1 15.6 3.2Z" fill="rgb(245 233 190)" transform="translate(-0.4 0.2)" />
    </svg>
  );
}

export default function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);

  const [playerName, setPlayerName] = useState("");
  const [isCommissioner, setIsCommissioner] = useState(false);
  const [isTreasurer, setIsTreasurer] = useState(false);
  const [trophyRoomOpen, setTrophyRoomOpen] = useState(false);
  const [accountRead, setAccountRead] = useState(false);   // the light switch shows once the account has answered
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isNightMode, setIsNightMode] = useState(false);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("pickem-theme");
    const nightMode = savedTheme === "night";
    document.documentElement.dataset.theme = nightMode ? "night" : "day";
    const frame = window.requestAnimationFrame(() => {
      setIsNightMode(nightMode);
    });
    // Another switch (the Workshop's) changed the theme: show the same here.
    const follow = () => setIsNightMode(document.documentElement.dataset.theme === "night");
    window.addEventListener("pickem-theme-change", follow);

    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("pickem-theme-change", follow); };
  }, []);

  useEffect(() => {
    if (pathname === "/login") return;

    let active = true;

    async function loadNavigation(attempt = 0) {
      try {
        const response = await fetchWithSession("/api/profile");
        if (response.status === 401) throw new SessionUnavailableError();
        if (!response.ok) throw new Error("Account navigation could not be loaded.");
        const player = await response.json() as { firstName?: string; isCommissioner?: boolean; isTreasurer?: boolean; trophyRoomOpen?: boolean };

        if (active) {
          setPlayerName(player.firstName ?? "");
          setIsCommissioner(player.isCommissioner ?? false);
          setIsTreasurer(player.isTreasurer ?? false);
          setTrophyRoomOpen(player.trophyRoomOpen ?? false);
          setAccountRead(true);
          rememberTabs(Boolean(player.isCommissioner));
        }
      } catch (error) {
        if (error instanceof SessionUnavailableError) {
          if (active) {
            setPlayerName("");
            setIsCommissioner(false);
            setIsTreasurer(false);
            setAccountRead(false);
            router.replace("/login");
          }
          return;
        }

        // Preserve any already-verified identity through a temporary read
        // failure. A transient request must never make account controls blink
        // out while the rest of the signed-in page remains on screen. Retry a
        // few times so one slow or failed profile read cannot leave the
        // Commissioner link and account controls missing until the next page.
        if (active && attempt < NAVIGATION_RETRY_DELAYS_MS.length) {
          window.setTimeout(() => {
            if (active) void loadNavigation(attempt + 1);
          }, NAVIGATION_RETRY_DELAYS_MS[attempt]);
        }
      }
    }

    void loadNavigation();

    const {
      data: { subscription },
    } = supabaseAuth.onAuthStateChange(() => {
      window.setTimeout(() => {
        if (active) {
          void loadNavigation();
        }
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  // The Slate's small receipt bar sits directly beneath the sticky player
  // navigation on phones. The account strip intentionally scrolls away.
  // Measure whichever navigation is actually visible (the desktop bar is
  // display:none on phones and would report 0, letting the receipt slide under
  // the phone nav), and re-measure after navigation because the bar is not
  // rendered on the sign-in page.
  useEffect(() => {
    const navs = [navRef.current, mobileNavRef.current].filter((nav): nav is HTMLElement => Boolean(nav));
    if (!navs.length) return;

    const syncHeight = () => {
      const height = Math.max(...navs.map((nav) => nav.getBoundingClientRect().height));
      if (height > 0) {
        document.documentElement.style.setProperty("--site-nav-height", `${Math.ceil(height)}px`);
      }
    };

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    navs.forEach((nav) => observer.observe(nav));
    window.addEventListener("resize", syncHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncHeight);
    };
  }, [pathname]);

  // A light switch beside the day/night button (owner, 2026-12-16; a neon OPEN sign from 2026-11-28) swaps between the site as it is
  // (classic, switch down) and the clubhouse (switch up). It carries no label. Every player has it. The switch is a mode, remembered on this device: with
  // it up, opening the app (the Standings address) lands in the clubhouse, until it is put back down.
  const inClubhouse = pathname.startsWith("/clubhouse");
  // The Commissioner's pages carry no Standings / Slate / Bowls tabs: the masthead is the way back home (owner, 2026-12-13).
  const inCommissioner = pathname === "/admin" || pathname.startsWith("/admin/");
  // In the clubhouse, a device without the app is offered it from the name menu (a gold dot before the name), not the navy bar.
  const getTheApp = useHomeScreen().offered && inClubhouse;
  // Straight from the remembered switch, without waiting for the account to be read, so the classic Standings never flash first; the
  // clubhouse checks access itself and puts the switch down for anyone it sends back.
  useEffect(() => {
    if (pathname === "/" && clubhouseModeOn()) router.replace("/clubhouse");
    // The Bowl Pool's emails and phone messages link to its classic page: with the switch up they open its ticket in the clubhouse instead
    // (a past season, chosen with ?season=, stays on the classic page).
    else if (pathname === "/bowl-pool" && !window.location.search && clubhouseModeOn()) router.replace("/clubhouse#bowl");
  }, [pathname, router]);
  // With the switch up, the Standings link (and the masthead) go straight to the clubhouse instead of the classic Standings, which would
  // flash first while the redirect above caught up. Inside the clubhouse they stay "/", the Standings pane the page opens in place.
  const modeOn = useSyncExternalStore(subscribeToStorage, clubhouseModeOn, () => false);
  const home = modeOn && !inClubhouse ? "/clubhouse" : "/";
  const viewSwitch = (size: string) => accountRead ? (
    <Link
      aria-label={inClubhouse ? "Classic view" : "Clubhouse view"}
      className={`view-switch ${size}`}
      data-on={inClubhouse}
      href={inClubhouse ? "/" : "/clubhouse"}
      onClick={() => setClubhouseMode(!inClubhouse)}
      title={inClubhouse ? "Classic view" : "Clubhouse view"}
    >
      <span aria-hidden="true" className="view-switch-lever" />
    </Link>
  ) : null;

  if (pathname === "/login") {
    return null;
  }

  function linkStyle(path: string) {
    const isActive =
      path === "/"
        ? pathname === "/"
        : pathname.startsWith(path);

    return isActive
      ? "border-b-2 border-[#f5f0e6] pb-1 font-bold text-[#f5f0e6]"
      // Every tab carries its underline's room, so the bar never changes height when a tab becomes the current one.
      : "border-b-2 border-transparent pb-1 text-[#e4ded2] hover:border-[#e4ded2] hover:text-white";
  }

  async function signOut() {
    setIsSigningOut(true);

    try {
      const { error } = await supabaseAuth.signOut();
      if (error) {
        await supabaseAuth.signOut({ scope: "local" });
      }
    } finally {
      setPlayerName("");
      setIsCommissioner(false);
      setAccountRead(false);
      forgetTabs();
      setIsSigningOut(false);
      router.replace("/login");
    }
  }

  function toggleTheme() {
    haptic("tick");
    const nextNightMode = !isNightMode;
    setSiteTheme(nextNightMode);
    setIsNightMode(nextNightMode);
  }

  return <>
    <nav className="site-nav hidden border-b-2 border-(color:--themed-border-19) bg-[#171719] text-[#f5f0e6] md:block" ref={navRef}>
      <div className="site-nav-shell mx-auto max-w-6xl px-4 py-3 sm:px-5 sm:py-4 md:px-10">
        <Link
          className="site-nav-brand font-serif leading-none text-[#f5f0e6]"
          href={home}
          title="Home"
        >
          <span className="block text-xs font-bold uppercase tracking-[0.16em] text-[#e4ded2] md:text-xs">
            Joe Barr Memorial
          </span>
          <span className="mt-1 block text-lg font-bold md:text-xl">
            Lead Pipe Locks
          </span>
        </Link>

        {/* The same tabs as on a phone (Commissioner is in the name menu), set from the left so a tab that appears later only extends
            the row and never moves the others. */}
        <div className={`site-nav-links${inCommissioner ? " hidden" : ""} flex flex-wrap items-center justify-start gap-x-3 gap-y-2 text-sm sm:gap-x-4 md:ml-6 md:gap-x-8 md:text-base`}>
          <Link aria-current={pathname === "/" ? "page" : undefined} className={linkStyle("/")} href={home}>
            Standings
          </Link>

          <Link aria-current={pathname.startsWith("/board") ? "page" : undefined} className={linkStyle("/board")} href="/board">
            The Slate
          </Link>

          <Link aria-current={pathname.startsWith("/bowl-pool") ? "page" : undefined} className={`nav-bowls-tab ${linkStyle("/bowl-pool")}`} href="/bowl-pool">
            NCAA Bowls
          </Link>

        </div>

        <div className="site-nav-account flex items-center justify-end gap-3">
          <button
            aria-label={isNightMode ? "Use light mode" : "Use dark mode"}
            aria-pressed={isNightMode}
            className="theme-toggle relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            data-active={isNightMode}
            onClick={toggleTheme}
            title={isNightMode ? "Use light mode" : "Use dark mode"}
            type="button"
          >
            <span aria-hidden="true" className="theme-toggle-icon"><ThemeGlyph sun={isNightMode} /></span>
            <HapticTap />
          </button>
          {viewSwitch("is-large")}

          {playerName ? <div className="border-l border-zinc-500 pl-3 sm:pl-4"><AccountMenu getTheApp={getTheApp} isCommissioner={isCommissioner} isSigningOut={isSigningOut} onSignOut={signOut} playerName={playerName} showCommissionerLink showTreasurer={isTreasurer || (isCommissioner && pathname === "/clubhouse")} showNotifications={pathname !== "/clubhouse"} showTrophyRoom={trophyRoomOpen && !inClubhouse} /></div> : null}
        </div>
      </div>
    </nav>
    <nav aria-label="Account navigation" className="mobile-account-nav relative border-b border-zinc-700 bg-[#171719] text-[#f5f0e6] md:hidden">
      <div className="mx-auto max-w-6xl px-3 py-2">
        <div className="mobile-account-bar flex items-center justify-between gap-3">
          <Link className="min-w-0 font-serif leading-none text-[#f5f0e6]" href={home} title="Home">
            <span className="block text-xs font-bold uppercase tracking-[0.14em] text-[#e4ded2]">Joe Barr Memorial</span>
            <span className="mt-1 block text-base font-bold">Lead Pipe Locks</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
          <button
            aria-label={isNightMode ? "Use light mode" : "Use dark mode"}
            aria-pressed={isNightMode}
            className="theme-toggle relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
            data-active={isNightMode}
            onClick={toggleTheme}
            title={isNightMode ? "Use light mode" : "Use dark mode"}
            type="button"
          >
            <span aria-hidden="true" className="theme-toggle-icon text-xs"><ThemeGlyph sun={isNightMode} /></span>
            <HapticTap />
          </button>
          {viewSwitch("is-small")}
          {playerName ? <AccountMenu compact getTheApp={getTheApp} isCommissioner={isCommissioner} isSigningOut={isSigningOut} onSignOut={signOut} playerName={playerName} showCommissionerLink showTreasurer={isTreasurer || (isCommissioner && pathname === "/clubhouse")} showNotifications={pathname !== "/clubhouse"} showTrophyRoom={trophyRoomOpen && !inClubhouse} /> : null}
          </div>
        </div>
      </div>
    </nav>
    <nav aria-label="Primary navigation" className={`mobile-primary-nav border-b-2 border-(color:--themed-border-19) bg-[#171719] text-[#f5f0e6] md:hidden${inClubhouse || inCommissioner ? " hidden" : ""}`} ref={mobileNavRef}>
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-x-12 px-3 py-2 text-sm sm:gap-x-16">
        <Link aria-current={pathname === "/" ? "page" : undefined} className={linkStyle("/")} href={home}>Standings</Link>
        <Link aria-current={pathname.startsWith("/board") ? "page" : undefined} className={linkStyle("/board")} href="/board">The Slate</Link>
        {/* The NCAA Bowls tab takes no room when it does not apply, so the tabs shown are always evenly centered (see nav-tabs.js). */}
        <Link aria-current={pathname.startsWith("/bowl-pool") ? "page" : undefined} className={`nav-bowls-tab ${linkStyle("/bowl-pool")}`} href="/bowl-pool">NCAA Bowls</Link>
      </div>
    </nav>
  </>;
}
