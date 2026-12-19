"use strict";
const { createHash } = require("node:crypto");

function createDiscordGuildLookup({ fetchImpl = globalThis.fetch, now = Date.now, ttlMs = 8000, maxEntries = 500 } = {}) {
  const entries = new Map();
  const inFlight = new Map();
  const rateLimits = new Map();
  function prune(map, expired) {
    for (const [key,value] of map) if (expired(value)) map.delete(key);
    while (map.size >= maxEntries) map.delete(map.keys().next().value);
  }
  return async function lookup(req, { fresh = false } = {}) {
    const token = req.session?.discordAccessToken;
    if (!token) throw Object.assign(new Error("discord_session_expired"), { status:401 });
    // Never store OAuth tokens in cache keys or log them. Scope to authenticated session.
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const key = String(req.sessionID || req.session.user?.id || "") + ":" + tokenHash;
    const cached = entries.get(key);
    if (!fresh && cached && cached.expires > now()) return cached.guilds;
    if (inFlight.has(key)) return inFlight.get(key);
    const limitedUntil = rateLimits.get(key) || 0;
    if (limitedUntil > now()) throw Object.assign(new Error("discord_rate_limited"),{status:429,retryAfter:Math.ceil((limitedUntil-now())/1000)});
    const task = (async()=>{
      const response = await fetchImpl("https://discord.com/api/users/@me/guilds", {
        headers: { Authorization: "Bearer " + token },
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) {
        entries.delete(key); // do not reuse older permission data after failed fresh check
        if (response.status === 429) {
          const value = Number(response.headers?.get("retry-after") || 3);
          const delay = Number.isFinite(value) ? Math.max(1, Math.min(120, value)) : 3;
          prune(rateLimits, until=>until<=now());
          rateLimits.set(key,now()+delay*1000);
          throw Object.assign(new Error("discord_rate_limited"),{status:429,retryAfter:Math.ceil(delay)});
        }
        throw Object.assign(new Error("discord_guilds_unavailable"), { status: response.status });
      }
      const guilds = await response.json();
      if (!Array.isArray(guilds)) throw Object.assign(new Error("discord_guilds_invalid"),{status:502});
      prune(entries, item=>item.expires<=now());
      entries.set(key,{guilds,expires:now()+ttlMs});
      return guilds;
    })();
    inFlight.set(key,task);
    try { return await task; }
    finally { inFlight.delete(key); }
  };
}
module.exports = { createDiscordGuildLookup };
