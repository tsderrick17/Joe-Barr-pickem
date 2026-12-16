import { MODE_KEY } from "@/lib/clubhouse-mode.js";

/**
 * Which optional header tab to show (Commissioner), decided before the page is first drawn so the tabs never slide sideways when the
 * account answers (iPhone Safari left the active underline painted where a moved tab used to be). The tabs are always in the page and
 * usable at once; data-nav-commissioner on <html> shows the Commissioner's. NCAA Bowls is always there, for everyone (owner, 2026-12-16:
 * it never goes away; before a season's opening its page says when it opens).
 *
 * NAV_TABS_SCRIPT runs inline in <head> and repeats what this device last showed. When the account answers, rememberTabs() sets the real
 * answer and keeps it for next time; signing out forgets it.
 */
const KEY = "pickem-nav-tabs";

function apply({ commissioner }: { commissioner: boolean }) {
  const root = document.documentElement;
  if (commissioner) root.dataset.navCommissioner = "1"; else delete root.dataset.navCommissioner;
}

export function rememberTabs(isCommissioner: boolean) {
  const tabs = { commissioner: isCommissioner };
  apply(tabs);
  try { window.localStorage.setItem(KEY, JSON.stringify(tabs)); } catch { /* private mode: the tabs are still right for this visit */ }
}

export function forgetTabs() {
  apply({ commissioner: false });
  try { window.localStorage.removeItem(KEY); } catch { /* nothing remembered */ }
}

/**
 * The inline script. It also marks a device whose clubhouse switch is up (`data-clubhouse-mode`), so the sign-in page is the clubhouse's
 * front door there from the first paint (owner, 2026-12-05, option A). On such a device the Standings address ("/") and the Bowl Pool's own
 * page (without ?season=) go straight to the clubhouse from here, before anything is drawn, so the classic headings never flash while the
 * app opens (owner, 2026-12-09).
 */
export function navTabsScript() {
  return `try{var r=document.documentElement,t=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"{}");if(t.commissioner)r.dataset.navCommissioner="1";if(localStorage.getItem(${JSON.stringify(MODE_KEY)})==="on"){r.dataset.clubhouseMode="1";var l=typeof location==="object"?location:null;if(l&&l.pathname==="/")l.replace("/clubhouse"+l.hash);else if(l&&l.pathname==="/bowl-pool"&&!l.search)l.replace("/clubhouse#bowl")}}catch(e){}`;
}
