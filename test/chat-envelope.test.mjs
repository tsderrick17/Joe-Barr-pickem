import assert from "node:assert/strict";
import test from "node:test";
import { envelopeFilter, lightsEnvelope } from "../src/lib/chat-envelope.js";

// Owner, 2026-12-14: the Bowl Pool's chat announcements never lit the envelope for the Commissioner, because they are posted in the
// Commissioner's name and a player's own messages never count.
test("the chat envelope lights for others' messages and for automatic notes, even the Commissioner's own", () => {
  assert.equal(lightsEnvelope({ player_id: "al" }, "boss"), true);
  assert.equal(lightsEnvelope({ player_id: "boss" }, "boss"), false);   // something you wrote yourself
  assert.equal(lightsEnvelope({ player_id: "boss", announcement_key: "bowl-open-2026" }, "boss"), true);   // the Bowl Pool's note, posted as you
  assert.equal(lightsEnvelope({ player_id: "boss", announcement_key: null }, "boss"), false);
});

test("the database asks the same thing: someone else's message, or an automatic note", () => {
  assert.equal(envelopeFilter("boss"), "player_id.neq.boss,announcement_key.not.is.null");
});
