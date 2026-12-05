import { test } from "node:test";
import assert from "node:assert/strict";
import { chatShownOn } from "../src/lib/pool-chat-pages.js";

test("the pool chat shows on the player pool pages", () => {
  for (const path of ["/", "/board", "/bowl-pool", "/survivor", "/standings", "/trophy-room"]) assert.equal(chatShownOn(path), true, path);
});

test("sign-in, Commissioner, clubhouse and profile pages never load the chat", () => {
  for (const path of ["/login", "/admin", "/admin/players", "/clubhouse", "/clubhouse/board", "/profile", "/profile/notifications"]) assert.equal(chatShownOn(path), false, path);
});

test("an unknown path still gets the chat rather than failing", () => {
  assert.equal(chatShownOn(null), true);
  assert.equal(chatShownOn(undefined), true);
});
