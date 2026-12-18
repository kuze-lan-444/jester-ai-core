"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { canManageGuild, isEntitlementActive } = require("../guild-access");

test("guild owner can manage the server", () => {
  assert.equal(canManageGuild({ owner: true, permissions: "0" }), true);
});

test("Manage Server and Administrator permissions are accepted", () => {
  assert.equal(canManageGuild({ owner: false, permissions: "32" }), true);
  assert.equal(canManageGuild({ owner: false, permissions: "8" }), true);
});

test("ordinary member permissions are rejected", () => {
  assert.equal(canManageGuild({ owner: false, permissions: "2048" }), false);
  assert.equal(canManageGuild({ owner: false, permissions: "invalid" }), false);
});

test("Premium entitlement must be active and unexpired", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");
  assert.equal(isEntitlementActive({ active: true, valid_until: null }, now), true);
  assert.equal(isEntitlementActive({ active: true, valid_until: "2026-12-19T00:00:00.000Z" }, now), true);
  assert.equal(isEntitlementActive({ active: true, valid_until: "2026-12-17T00:00:00.000Z" }, now), false);
  assert.equal(isEntitlementActive({ active: false, valid_until: null }, now), false);
});
