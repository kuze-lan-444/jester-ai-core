"use strict";

function canManageGuild(guild) {
  if (!guild || typeof guild !== "object") return false;
  if (guild.owner === true) return true;
  try {
    const permissions = BigInt(guild.permissions || "0");
    const administrator = (permissions & 0x8n) === 0x8n;
    const manageGuild = (permissions & 0x20n) === 0x20n;
    return administrator || manageGuild;
  } catch {
    return false;
  }
}

function isEntitlementActive(entitlement, now = new Date()) {
  if (!entitlement || entitlement.active !== true) return false;
  if (!entitlement.valid_until) return true;
  const expiry = new Date(entitlement.valid_until);
  return !Number.isNaN(expiry.getTime()) && expiry > now;
}

module.exports = { canManageGuild, isEntitlementActive };
