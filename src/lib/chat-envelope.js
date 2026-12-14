// The clubhouse's new-message envelope on the Chat sign (owner, 2026-12-14: "I don't remember seeing the new message notification for the bowl
// season stuff"). A message counts as new for a player when someone else wrote it, or when it is one of the pool's automatic notes (the Bowl
// Pool's announcements are posted under the Commissioner's name, so the Commissioner never saw the envelope for them).

/**
 * Whether a chat message lights the envelope for this player (the time since they last had the chat open is checked separately).
 * @param {{ player_id: string, announcement_key?: string | null }} message
 * @param {string} viewerId
 */
export function lightsEnvelope(message, viewerId) {
  return message.player_id !== viewerId || Boolean(message.announcement_key);
}

/**
 * The same rule as a database filter (PostgREST `or`): written by someone else, or an automatic note.
 * @param {string} viewerId
 */
export function envelopeFilter(viewerId) {
  return `player_id.neq.${viewerId},announcement_key.not.is.null`;
}
