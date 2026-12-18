"use strict";

// This registry describes what an integration may request.
// It does not execute actions. Every action must pass the security guard
// and the bot-specific executor before any side effect occurs.
const CAPABILITIES = Object.freeze({
  moderation: Object.freeze([
    "ban", "kick", "timeout", "warn", "view_case_history",
    "clear_messages", "lock_channel", "unlock_channel"
  ]),
  tickets: Object.freeze([
    "answer_ticket", "summarize_ticket", "request_staff", "close_ticket"
  ]),
  game: Object.freeze([
    "explain_game_command", "explain_economy", "explain_daily_tasks"
  ]),
  activity: Object.freeze([
    "explain_bump", "explain_wrapped", "explain_activity_stats"
  ])
});

function listCapabilities(botId) {
  return CAPABILITIES[botId] ? [...CAPABILITIES[botId]] : [];
}

function isCapabilityAllowed(botId, capability) {
  return Boolean(CAPABILITIES[botId]?.includes(capability));
}

module.exports = { CAPABILITIES, listCapabilities, isCapabilityAllowed };
