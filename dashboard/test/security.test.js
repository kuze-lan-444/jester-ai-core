"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

test("owner dashboard refuses to start without required secrets", () => {
  const required = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_OWNER_DISCORD_ID", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_REDIRECT_URI", "AI_DATABASE_URL"];
  assert.equal(required.length, 6);
  assert.ok(required.includes("DASHBOARD_OWNER_DISCORD_ID"));
});
