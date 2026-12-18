"use strict";

const { PermissionFlagsBits } = require("discord.js");

// AI action -> JESTER permission and native Discord permission requirements.
// Unknown actions are denied by default.
const ACTION_POLICIES = Object.freeze({
  ban: { jester: "ban", discord: PermissionFlagsBits.BanMembers, botDiscord: PermissionFlagsBits.BanMembers, targetHierarchy: true },
  kick: { jester: "kick", discord: PermissionFlagsBits.KickMembers, botDiscord: PermissionFlagsBits.KickMembers, targetHierarchy: true },
  timeout: { jester: "timeout", discord: PermissionFlagsBits.ModerateMembers, botDiscord: PermissionFlagsBits.ModerateMembers, targetHierarchy: true },
  warn: { jester: "warn" },
  view_case_history: { jester: "sicil" },
  clear_messages: { jester: "kanal", discord: PermissionFlagsBits.ManageMessages, botDiscord: PermissionFlagsBits.ManageMessages },
  lock_channel: { jester: "kanal", discord: PermissionFlagsBits.ManageChannels, botDiscord: PermissionFlagsBits.ManageChannels },
  unlock_channel: { jester: "kanal", discord: PermissionFlagsBits.ManageChannels, botDiscord: PermissionFlagsBits.ManageChannels },
  manage_roles: { jester: "yonetim", discord: PermissionFlagsBits.ManageRoles, botDiscord: PermissionFlagsBits.ManageRoles },
  manage_settings: { jester: "yonetim", discord: PermissionFlagsBits.ManageGuild, botDiscord: PermissionFlagsBits.ManageGuild }
});

const DENIAL_MESSAGES = Object.freeze({
  unknown_action: "Bu işlem JESTER AI güvenlik sisteminde tanımlı değil.",
  actor_missing: "Komutu veren kullanıcının sunucu üyeliği doğrulanamadı.",
  jester_permission_missing: "Bu işlemi gerçekleştirmek için gerekli JESTER yetkiniz bulunmuyor.",
  discord_permission_missing: "Discord üzerinde bu işlemi yapmak için gerekli yetkiye sahip değilsiniz.",
  bot_permission_missing: "JESTER botunun bu işlemi gerçekleştirmek için gerekli Discord yetkisi yok.",
  target_missing: "İşlem yapılacak üye doğrulanamadı.",
  actor_hierarchy: "Bu üyeye işlem yapmak için rol hiyerarşiniz yeterli değil.",
  bot_hierarchy: "JESTER botunun rolü hedef üyeden yeterince yüksek değil."
});

function deny(code) {
  return { allowed: false, code, message: DENIAL_MESSAGES[code] || DENIAL_MESSAGES.unknown_action };
}

function hasPermission(member, permission) {
  if (!permission) return true;
  return Boolean(member?.permissions?.has?.(permission));
}

function isGuildOwner(member, guildOwnerId) {
  return Boolean(member?.id && guildOwnerId && member.id === guildOwnerId);
}

function outranks(member, targetMember) {
  const topRole = member?.roles?.highest;
  const targetTopRole = targetMember?.roles?.highest;
  return Boolean(topRole && targetTopRole
    && typeof topRole.comparePositionTo === "function"
    && topRole.comparePositionTo(targetTopRole) > 0);
}

async function authorizeAction({
  action,
  actorMember,
  botMember,
  targetMember = null,
  guildOwnerId = actorMember?.guild?.ownerId,
  hasJesterPermission
}) {
  const policy = ACTION_POLICIES[action];
  if (!policy) return deny("unknown_action");
  if (!actorMember) return deny("actor_missing");

  const owner = isGuildOwner(actorMember, guildOwnerId);
  const manager = hasPermission(actorMember, PermissionFlagsBits.ManageGuild);

  // Match JESTER Moderation's current policy: owner and Manage Server
  // bypass custom JESTER role grants, but normal staff need both checks.
  if (!owner && !manager) {
    if (typeof hasJesterPermission !== "function") {
      return deny("jester_permission_missing");
    }

    let granted = false;
    try {
      granted = await hasJesterPermission(actorMember, policy.jester);
    } catch {
      // Fail closed if the permission store is unavailable.
      return deny("jester_permission_missing");
    }
    if (!granted) return deny("jester_permission_missing");
  }

  if (!owner && !hasPermission(actorMember, policy.discord)) {
    return deny("discord_permission_missing");
  }

  if (policy.targetHierarchy) {
    if (!targetMember) return deny("target_missing");
    if (!owner && !outranks(actorMember, targetMember)) {
      return deny("actor_hierarchy");
    }
    if (!botMember || !hasPermission(botMember, policy.botDiscord)) {
      return deny("bot_permission_missing");
    }
    if (targetMember.id === botMember.id || !outranks(botMember, targetMember)) {
      return deny("bot_hierarchy");
    }
  } else if (policy.botDiscord) {
    if (!botMember || !hasPermission(botMember, policy.botDiscord)) {
      return deny("bot_permission_missing");
    }
  }

  return {
    allowed: true,
    code: "allowed",
    message: null,
    action,
    permission: policy.jester
  };
}

module.exports = {
  ACTION_POLICIES,
  DENIAL_MESSAGES,
  authorizeAction,
  outranks
};
