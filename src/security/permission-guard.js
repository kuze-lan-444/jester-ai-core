"use strict";

const { PermissionFlagsBits } = require("discord.js");

// AI action -> JESTER permission + Discord permission.
// Unknown actions are denied by default.
const ACTION_POLICIES = Object.freeze({
  ban: { jester: "ban", discord: PermissionFlagsBits.BanMembers, destructive: true },
  kick: { jester: "kick", discord: PermissionFlagsBits.KickMembers, destructive: true },
  timeout: { jester: "timeout", discord: PermissionFlagsBits.ModerateMembers, destructive: true },
  warn: { jester: "warn", discord: null, destructive: true },
  view_case_history: { jester: "sicil", discord: null, destructive: false },
  clear_messages: { jester: "kanal", discord: PermissionFlagsBits.ManageMessages, destructive: true },
  lock_channel: { jester: "kanal", discord: PermissionFlagsBits.ManageChannels, destructive: true },
  unlock_channel: { jester: "kanal", discord: PermissionFlagsBits.ManageChannels, destructive: true },
  manage_roles: { jester: "yonetim", discord: PermissionFlagsBits.ManageRoles, destructive: true },
  manage_settings: { jester: "yonetim", discord: PermissionFlagsBits.ManageGuild, destructive: true }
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

function canManageTarget(actorMember, targetMember) {
  if (!actorMember || !targetMember) return false;
  if (actorMember.id === targetMember.id) return false;
  if (actorMember.guild?.ownerId === actorMember.id) return true;

  const actorTopRole = actorMember.roles?.highest;
  const targetTopRole = targetMember.roles?.highest;
  if (!actorTopRole || !targetTopRole) return false;

  return typeof actorTopRole.comparePositionTo === "function"
    && actorTopRole.comparePositionTo(targetTopRole) > 0;
}

/**
 * Final authorization gate for every action requested through AI.
 *
 * hasJesterPermission must read the bot's trusted permission store (for
 * Moderation this is staff_role_permissions). Never pass an AI-generated
 * permission decision into this function.
 */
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

  // Keep parity with JESTER Moderation: server owner and Manage Server
  // administrators bypass the custom JESTER role-permission assignment.
  if (!owner && !manager) {
    if (typeof hasJesterPermission !== "function") {
      return deny("jester_permission_missing");
    }

    let granted = false;
    try {
      granted = await hasJesterPermission(actorMember, policy.jester);
    } catch {
      // Fail closed if the permission database cannot be checked.
      return deny("jester_permission_missing");
    }
    if (!granted) return deny("jester_permission_missing");
  }

  if (!owner && !hasPermission(actorMember, policy.discord)) {
    return deny("discord_permission_missing");
  }

  if (!policy.destructive) {
    return { allowed: true, code: "allowed", message: null, action, permission: policy.jester };
  }

  if (targetMember) {
    if (!canManageTarget(actorMember, targetMember)) {
      return deny("actor_hierarchy");
    }
  } else if (["ban", "kick", "timeout"].includes(action)) {
    return deny("target_missing");
  }

  if (!botMember) return deny("bot_permission_missing");
  if (!hasPermission(botMember, policy.discord)) {
    return deny("bot_permission_missing");
  }

  if (targetMember) {
    if (targetMember.id === botMember.id) return deny("bot_hierarchy");
    const botTopRole = botMember.roles?.highest;
    const targetTopRole = targetMember.roles?.highest;
    if (!botTopRole || !targetTopRole
      || typeof botTopRole.comparePositionTo !== "function"
      || botTopRole.comparePositionTo(targetTopRole) <= 0) {
      return deny("bot_hierarchy");
    }
  }

  return { allowed: true, code: "allowed", message: null, action, permission: policy.jester };
}

module.exports = {
  ACTION_POLICIES,
  DENIAL_MESSAGES,
  authorizeAction,
  canManageTarget
};
