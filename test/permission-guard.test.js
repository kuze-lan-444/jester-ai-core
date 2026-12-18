"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PermissionFlagsBits } = require("discord.js");
const { authorizeAction } = require("../src/security/permission-guard");

function role(position) {
  return {
    comparePositionTo(other) {
      return position - other.position;
    },
    position
  };
}

function member(id, permissions = [], position = 1) {
  const set = new Set(permissions);
  return {
    id,
    permissions: { has: permission => set.has(permission) },
    roles: { highest: role(position) },
    guild: { ownerId: "owner" }
  };
}

const jesterAllow = async (_member, permission) => permission === "ban";

test("denies a chat moderator without the JESTER ban permission", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("chat-mod", [], 5),
    botMember: member("bot", [PermissionFlagsBits.BanMembers], 10),
    targetMember: member("target", [], 1),
    hasJesterPermission: async () => false
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "jester_permission_missing");
  assert.match(result.message, /JESTER yetkiniz/);
});

test("allows a moderator only when both JESTER and Discord permissions exist", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("moderator", [PermissionFlagsBits.BanMembers], 5),
    botMember: member("bot", [PermissionFlagsBits.BanMembers], 10),
    targetMember: member("target", [], 1),
    hasJesterPermission: jesterAllow
  });

  assert.equal(result.allowed, true);
});

test("denies when the user has JESTER permission but lacks Discord permission", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("moderator", [], 5),
    botMember: member("bot", [PermissionFlagsBits.BanMembers], 10),
    targetMember: member("target", [], 1),
    hasJesterPermission: jesterAllow
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "discord_permission_missing");
});

test("denies when the bot lacks the Discord permission", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("moderator", [PermissionFlagsBits.BanMembers], 5),
    botMember: member("bot", [], 10),
    targetMember: member("target", [], 1),
    hasJesterPermission: jesterAllow
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "bot_permission_missing");
});

test("denies actions against members with equal or higher role position", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("moderator", [PermissionFlagsBits.BanMembers], 3),
    botMember: member("bot", [PermissionFlagsBits.BanMembers], 10),
    targetMember: member("target", [], 3),
    hasJesterPermission: jesterAllow
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "actor_hierarchy");
});

test("fails closed when the permission store throws", async () => {
  const result = await authorizeAction({
    action: "ban",
    actorMember: member("moderator", [PermissionFlagsBits.BanMembers], 5),
    botMember: member("bot", [PermissionFlagsBits.BanMembers], 10),
    targetMember: member("target", [], 1),
    hasJesterPermission: async () => { throw new Error("database unavailable"); }
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "jester_permission_missing");
});

test("denies unknown AI actions by default", async () => {
  const result = await authorizeAction({
    action: "grant_everything",
    actorMember: member("moderator")
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "unknown_action");
});

test("allows a warning through the JESTER warn permission without requiring Discord ban rights", async () => {
  const result = await authorizeAction({
    action: "warn",
    actorMember: member("chat-mod", [], 5),
    hasJesterPermission: async (_member, permission) => permission === "warn"
  });

  assert.equal(result.allowed, true);
});
