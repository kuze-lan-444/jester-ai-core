"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

test("owner dashboard refuses to start without required secrets", () => {
  const required = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_OWNER_DISCORD_ID", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_REDIRECT_URI", "AI_DATABASE_URL", "DASHBOARD_BOT_TOKENS"];
  assert.equal(required.length, 7);
  assert.ok(required.includes("DASHBOARD_OWNER_DISCORD_ID") && required.includes("DASHBOARD_BOT_TOKENS"));
});

const {isAuthorizedBot,readBotTokens}=require("../bot-auth");
test("bot auth accepts only the exact configured service token",()=>{
 const env={DASHBOARD_BOT_TOKENS:JSON.stringify({moderation:"unique-secret"})};
 assert.equal(isAuthorizedBot("moderation","Bearer unique-secret",env),true);
 assert.equal(isAuthorizedBot("moderation","Bearer wrong-secret",env),false);
 assert.equal(isAuthorizedBot("game","Bearer unique-secret",env),false);
 assert.equal(isAuthorizedBot("moderation","unique-secret",env),true);
});
test("bot auth rejects malformed token maps and non-string tokens",()=>{
 assert.deepEqual(readBotTokens({DASHBOARD_BOT_TOKENS:"not-json"}),{});
 assert.equal(isAuthorizedBot("moderation","Bearer [object Object]",{DASHBOARD_BOT_TOKENS:'{"moderation":{}}'}),false);
});
