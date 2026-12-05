import { AuthClient } from "@supabase/auth-js";
import { sessionStorageKey } from "@/lib/early-read.js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error("Missing Supabase environment variables.");
}

/**
 * The browser's sign-in session, and nothing else. Every page and button reads the pool through the app's own /api
 * routes, so the browser needs only Supabase's sign-in part, not the whole kit (database, live updates, file storage),
 * which kept about 30 KB off every page's first load (2026-12-05).
 *
 * Built exactly as supabase-js's createClient builds its `auth`: same address, same headers and the same storage key,
 * so a player who was signed in stays signed in.
 */
export const supabaseAuth = new AuthClient({
  url: new URL("auth/v1", supabaseUrl.endsWith("/") ? supabaseUrl : `${supabaseUrl}/`).href,
  headers: { Authorization: `Bearer ${supabasePublishableKey}`, apikey: supabasePublishableKey },
  storageKey: sessionStorageKey(supabaseUrl),
  autoRefreshToken: true,
  persistSession: true,
  detectSessionInUrl: false,
  flowType: "implicit",
});
