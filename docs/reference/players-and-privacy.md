# Player identity and privacy

Read before changing sign-in, sessions, PINs, or what one player can see of another's picks.

- Players authenticate with their assigned pool identity and PIN/session flow.
- Concurrent page and navigation startup share one in-flight session read. The
  result is not cached after completion, so sign-out and expiry remain immediate.
- Header identity and Commissioner access use the same authenticated profile
  route as the rest of the app. A temporary profile-read failure does not erase
  an already verified identity; an invalid session returns the player to PIN
  sign-in instead of leaving a half-signed-in page.
- Season Snapshot, Pick'em saves, Standings, Slate, Survivor, and Bowl Pool use a
  request-scoped active-player access result. A bad
  session is 401; a verified but missing or inactive player is 403;
  unavailable auth or player storage is 503; missing server configuration is
  500. Standings reads its display preferences in the same verified profile
  lookup. Read and save responses include a stable error code; Pick'em save
  validates its payload before access, retries only safe token/profile reads,
  and never blindly retries its selection mutation. Temporary failures must
  not be presented as a lost sign-in. Other player routes retain their prior
  authentication handling until separately migrated and tested.
- PIN sign-in is routed through the application. Five recent failures from one
  privacy-safe source fingerprint start a one-minute cooldown; ten start a
  15-minute cooldown and open a Commissioner incident and email alert.
  Successful login clears prior failures, no individual player PIN is locked
  by this protection, and raw PINs or network addresses are never retained.
- The four-digit PIN is not the Supabase Auth password. Auth accounts use a
  versioned HMAC credential derived only on the server from the PIN and a
  dedicated `PLAYER_AUTH_PEPPER`. Launch preflight fails when that protected
  value is missing or too short. All active accounts use the protected
  credential; the Commissioner can re-run the audited bulk rotation from
  Health → Player sign-ins after an intentional pepper rotation.
- A player can always see their own selections.
- Another player's selection remains hidden until that selected game's kickoff.
  Reveal is per game, not all-at-once for the week.
- Anonymous and ordinary authenticated clients cannot read private pick tables,
  playoff eligibility snapshots, service-only functions, or commissioner APIs.
- Commissioner routes use the shared commissioner gate. Scheduled mutation
  routes require the shared automation bearer secret.
