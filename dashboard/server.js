"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { listConfiguredProviders, getProviderConfig } = require("../src/providers/registry");
const { completeWithProvider } = require("../src/providers/model-gateway");
const { BUILT_IN_AGENTS } = require("../src/agents/registry");
const { isAuthorizedBot, readBotTokens } = require("./bot-auth");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const required = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_OWNER_DISCORD_ID", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_REDIRECT_URI", "AI_DATABASE_URL", "DASHBOARD_BOT_TOKENS"];
const missing = required.filter((key) => !String(process.env[key] || "").trim());

if (missing.length) {
  console.error("[JESTER CONTROL] Missing required environment:", missing.join(", "));
  process.exit(1);
}
const botTokens = readBotTokens(process.env);
const missingBotTokens = ["moderation", "game", "playtime"].filter(id => typeof botTokens[id] !== "string" || botTokens[id].length < 32);
if (process.env.DASHBOARD_SESSION_SECRET.length < 32 || !/^[0-9]{17,20}$/.test(process.env.DASHBOARD_OWNER_DISCORD_ID) || missingBotTokens.length) {
  console.error("[JESTER CONTROL] Invalid security configuration. Use a 32+ character session secret, numeric Discord owner ID, and 32+ character tokens for each registered bot.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.AI_DATABASE_URL,
  ssl: process.env.AI_DATABASE_SSL === "false" ? false : { rejectUnauthorized: false },
  max: 5,
  connectionTimeoutMillis: 10000
});

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));
app.use(session({
  name: "jester.control.sid",
  store: new PgSession({ pool, tableName: "dashboard_sessions", createTableIfMissing: true }),
  secret: process.env.DASHBOARD_SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
}));


async function ensureDashboardSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dashboard_bots (
      bot_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      repository TEXT,
      health_url TEXT,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ai_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      last_seen_at TIMESTAMPTZ,
      last_status TEXT NOT NULL DEFAULT 'unknown',
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS dashboard_agent_settings (
      agent_id TEXT PRIMARY KEY,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      description TEXT NOT NULL,
      capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS dashboard_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS dashboard_guild_entitlements (
      guild_id TEXT PRIMARY KEY,
      tier TEXT NOT NULL CHECK (tier IN ('premium', 'premium_plus')),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      source TEXT NOT NULL DEFAULT 'manual',
      valid_until TIMESTAMPTZ,
      updated_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query("ALTER TABLE dashboard_bots ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT TRUE");
  for (const agent of BUILT_IN_AGENTS) {
    await pool.query(
      `INSERT INTO dashboard_agent_settings (agent_id, description, capabilities)
       VALUES ($1,$2,$3::jsonb) ON CONFLICT (agent_id) DO NOTHING`,
      [agent.id, agent.description, JSON.stringify(agent.capabilities)]
    );
  }
  const bots = [
    ["moderation","JESTER Moderation","kuze-lan-444/jester-moderation"],
    ["game","JESTER Game","kuze-lan-444/jester-game-kardesim"],
    ["playtime","JESTER Activity","kuze-lan-444/Jester-playtime"]
  ];
  for (const [id,name,repo] of bots) {
    await pool.query(
      `INSERT INTO dashboard_bots (bot_id,display_name,repository)
       VALUES ($1,$2,$3) ON CONFLICT (bot_id) DO NOTHING`,
      [id,name,repo]
    );
  }
}

function requireAuthenticated(req, res, next) {
  if (!req.session?.user?.id || !req.session?.discordAccessToken) return res.status(401).json({ error: "unauthorized" });
  next();
}

function requireOwner(req, res, next) {
  if (!req.session?.user?.id) return res.status(401).json({ error: "unauthorized" });
  if (req.session.user.id !== process.env.DASHBOARD_OWNER_DISCORD_ID) return res.status(403).json({ error: "forbidden" });
  next();
}

async function fetchDiscordGuilds(req) {
  const response = await fetch("https://discord.com/api/users/@me/guilds", {
    headers: { Authorization: `Bearer ${req.session.discordAccessToken}` }
  });
  if (!response.ok) {
    const error = new Error("discord_guilds_unavailable");
    error.status = response.status === 401 ? 401 : 502;
    throw error;
  }
  return response.json();
}

async function requirePremiumGuild(req, res, next) {
  try {
    const guildId = String(req.params.guildId || "");
    if (!/^[0-9]{17,20}$/.test(guildId)) return res.status(400).json({ error: "invalid_guild_id" });
    const guilds = await fetchDiscordGuilds(req);
    const guild = guilds.find(item => item.id === guildId);
    if (!guild) return res.status(403).json({ error: "guild_access_denied" });
    const permissions = BigInt(guild.permissions || "0");
    const canManage = guild.owner === true || (permissions & 0x8n) === 0x8n || (permissions & 0x20n) === 0x20n;
    if (!canManage) return res.status(403).json({ error: "guild_manage_permission_required" });
    const entitlement = await pool.query(
      "SELECT guild_id,tier,valid_until FROM dashboard_guild_entitlements WHERE guild_id=$1 AND active=TRUE AND (valid_until IS NULL OR valid_until>NOW())",
      [guildId]
    );
    if (!entitlement.rowCount) return res.status(403).json({ error: "premium_required" });
    req.guildId = guildId;
    req.guildName = String(guild.name || "Discord server").slice(0, 100);
    req.guildEntitlement = entitlement.rows[0];
    next();
  } catch (error) {
    if (error.status === 401) return res.status(401).json({ error: "discord_session_expired" });
    console.error("[JESTER CONTROL] Guild authorization failed:", error.message);
    res.status(502).json({ error: "guild_authorization_unavailable" });
  }
}

app.get("/health", async (_req, res) => {
  try {
    const check = await pool.query(`SELECT
      to_regclass('public.ai_usage') AS ai_usage,
      to_regclass('public.ai_guild_settings') AS ai_guild_settings,
      to_regclass('public.ai_knowledge_documents') AS ai_knowledge_documents,
      to_regclass('public.ai_action_audit') AS ai_action_audit,
      to_regclass('public.dashboard_bots') AS dashboard_bots,
      to_regclass('public.dashboard_agent_settings') AS dashboard_agent_settings,
      to_regclass('public.dashboard_guild_entitlements') AS dashboard_guild_entitlements`);
    const missingTables = Object.entries(check.rows[0] || {}).filter(([, value]) => !value).map(([name]) => name);
    if (missingTables.length) return res.status(503).json({ ok: false, service: "jester-ai-control-center", database: "connected", missingTables });
    res.json({ ok: true, service: "jester-ai-control-center", database: "connected", schema: "ready" });
  } catch {
    res.status(503).json({ ok: false, service: "jester-ai-control-center", database: "unavailable" });
  }
});

app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");
  req.session.oauthState = state;
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", process.env.DISCORD_CLIENT_ID);
  url.searchParams.set("redirect_uri", process.env.DISCORD_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify guilds");
  url.searchParams.set("state", state);
  res.redirect(url.toString());
});

app.get("/auth/discord/callback", async (req, res) => {
  const { code, state, error } = req.query;
  if (error || !code || !state || !req.session.oauthState || state !== req.session.oauthState) {
    return res.status(400).send("Discord login could not be verified. Please try again.");
  }
  delete req.session.oauthState;

  try {
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code: String(code),
        redirect_uri: process.env.DISCORD_REDIRECT_URI
      })
    });
    if (!tokenResponse.ok) throw new Error("oauth_token_exchange_failed");
    const token = await tokenResponse.json();

    const userResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${token.access_token}` }
    });
    if (!userResponse.ok) throw new Error("oauth_identity_failed");
    const user = await userResponse.json();

    const guildsResponse = await fetch("https://discord.com/api/users/@me/guilds", {
      headers: { Authorization: `Bearer ${token.access_token}` }
    });
    if (!guildsResponse.ok) throw new Error("oauth_guilds_failed");

    req.session.regenerate((err) => {
      if (err) return res.status(500).send("Session could not be created.");
      req.session.user = { id: user.id, username: user.username, avatar: user.avatar || null };
      req.session.discordAccessToken = token.access_token;
      req.session.isOwner = user.id === process.env.DASHBOARD_OWNER_DISCORD_ID;
      req.session.save(() => res.redirect(req.session.isOwner ? "/" : "/premium"));
    });
  } catch (err) {
    console.error("[JESTER CONTROL] Discord OAuth failed:", err.message);
    res.status(502).send("Discord ile giriş tamamlanamadı. Lütfen tekrar deneyin.");
  }
});

app.post("/auth/logout", requireAuthenticated, requireCsrf, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("jester.control.sid", { httpOnly: true, secure: isProduction, sameSite: "lax" });
    res.status(204).end();
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session?.user?.id || !req.session?.discordAccessToken) return res.json({ authenticated: false });
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  res.json({ authenticated: true, isOwner: req.session.user.id === process.env.DASHBOARD_OWNER_DISCORD_ID, user: req.session.user, csrfToken: req.session.csrfToken });
});


function requireBotAuth(req,res,next) {
  if(!isAuthorizedBot(String(req.params.botId||""),req.get("authorization"),process.env))
    return res.status(401).json({error:"bot_unauthorized"});
  req.botId=String(req.params.botId);
  next();
}
app.post("/internal/:botId/heartbeat", requireBotAuth, async (req,res) => {
  const status=["online","degraded","offline"].includes(req.body?.status)?req.body.status:"online";
  const meta=req.body?.metadata&&typeof req.body.metadata==="object"?req.body.metadata:{};
  const result=await pool.query(
    "UPDATE dashboard_bots SET last_seen_at=NOW(),last_status=$2,metadata=$3::jsonb,updated_at=NOW() WHERE bot_id=$1 RETURNING bot_id,last_seen_at,last_status",
    [req.botId,status,JSON.stringify({guildCount:Number(meta.guildCount)||0,uptimeSeconds:Number(meta.uptimeSeconds)||0,version:String(meta.version||"").slice(0,40)})]
  );
  if(!result.rowCount)return res.status(404).json({error:"bot_not_registered"});
  res.json({ok:true,bot:result.rows[0]});
});
app.get("/internal/:botId/config", requireBotAuth, async (req,res) => {
  const [bot,agents,settings]=await Promise.all([
    pool.query("SELECT ai_enabled FROM dashboard_bots WHERE bot_id=$1",[req.botId]),
    pool.query("SELECT agent_id,enabled FROM dashboard_agent_settings"),
    pool.query("SELECT setting_value FROM dashboard_settings WHERE setting_key='model_routing'")
  ]);
  if(!bot.rowCount)return res.status(404).json({error:"bot_not_registered"});
  let guildSettings=[];
  if(req.botId==="moderation") {
    const result=await pool.query("SELECT guild_id,enabled,ticket_enabled,staff_assistant_enabled,language,monthly_message_limit,monthly_action_limit,retention_days FROM ai_guild_settings");
    guildSettings=result.rows;
  }
  const routing=settings.rows[0]?.setting_value||{reasoning:["gemini","groq","ollama"],fast:["groq","gemini","ollama"],coding:["gemini","groq","ollama"]};
  res.json({
    botId:req.botId,aiEnabled:Boolean(bot.rows[0].ai_enabled),
    agents:Object.fromEntries(agents.rows.map(a=>[a.agent_id,Boolean(a.enabled)])),
    providerRoutes:routing,guildSettings,issuedAt:new Date().toISOString()
  });
});

app.get("/api/premium/guilds", requireAuthenticated, async (req, res) => {
  try {
    const guilds = await fetchDiscordGuilds(req);
    const manageable = guilds.filter(guild => {
      const permissions = BigInt(guild.permissions || "0");
      return guild.owner === true || (permissions & 0x8n) === 0x8n || (permissions & 0x20n) === 0x20n;
    });
    const ids = manageable.map(guild => guild.id);
    const entitlements = ids.length
      ? await pool.query("SELECT guild_id,tier,active,valid_until FROM dashboard_guild_entitlements WHERE guild_id=ANY($1::text[])", [ids])
      : { rows: [] };
    const byGuild = new Map(entitlements.rows.map(row => [row.guild_id, row]));
    res.json({ guilds: manageable.map(guild => {
      const entitlement = byGuild.get(guild.id);
      const active = Boolean(entitlement?.active) && (!entitlement.valid_until || new Date(entitlement.valid_until) > new Date());
      return { id: guild.id, name: String(guild.name || "Discord server").slice(0, 100), icon: guild.icon || null, premium: active, tier: active ? entitlement.tier : null };
    }) });
  } catch (error) {
    if (error.status === 401) return res.status(401).json({ error: "discord_session_expired" });
    console.error("[JESTER CONTROL] Premium guild list failed:", error.message);
    res.status(502).json({ error: "guild_list_unavailable" });
  }
});

app.get("/api/premium/guilds/:guildId", requireAuthenticated, requirePremiumGuild, async (req, res) => {
  await pool.query("INSERT INTO ai_guild_settings (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [req.guildId]);
  const [settings, usage, knowledge] = await Promise.all([
    pool.query("SELECT guild_id,enabled,ticket_enabled,staff_assistant_enabled,language,monthly_message_limit,monthly_action_limit,retention_days,updated_at FROM ai_guild_settings WHERE guild_id=$1", [req.guildId]),
    pool.query("SELECT COUNT(*) FILTER (WHERE usage_type='message')::int AS messages, COALESCE(SUM(input_tokens+output_tokens),0)::bigint AS tokens FROM ai_usage WHERE guild_id=$1 AND created_at>=date_trunc('month',NOW())", [req.guildId]),
    pool.query("SELECT COUNT(*) FILTER (WHERE status='approved')::int AS approved, COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM ai_knowledge_documents WHERE scope_type='guild' AND scope_id=$1", [req.guildId])
  ]);
  res.json({ guild: { id: req.guildId, name: req.guildName, tier: req.guildEntitlement.tier }, settings: settings.rows[0], usage: usage.rows[0], knowledge: knowledge.rows[0] });
});

app.patch("/api/premium/guilds/:guildId/settings", requireAuthenticated, requirePremiumGuild, async (req, res) => {
  const allowed = ["enabled", "ticket_enabled", "staff_assistant_enabled", "language"];
  const fields = Object.keys(req.body || {});
  if (!fields.length || fields.some(key => !allowed.includes(key))) return res.status(400).json({ error: "invalid_fields" });
  for (const key of fields) {
    const value = req.body[key];
    if (["enabled", "ticket_enabled", "staff_assistant_enabled"].includes(key) && typeof value !== "boolean") return res.status(400).json({ error: "invalid_boolean" });
    if (key === "language" && !["auto", "tr", "en"].includes(value)) return res.status(400).json({ error: "invalid_language" });
  }
  const values = [req.guildId];
  const assignments = fields.map((key, index) => { values.push(req.body[key]); return key + "=$" + (index + 2); });
  const result = await pool.query("UPDATE ai_guild_settings SET " + assignments.join(",") + ",updated_at=NOW() WHERE guild_id=$1 RETURNING guild_id,enabled,ticket_enabled,staff_assistant_enabled,language,updated_at", values);
  await pool.query("INSERT INTO ai_action_audit(guild_id,actor_id,action,authorized,reason) VALUES($1,$2,'premium.guild.settings.update',TRUE,$3)", [req.guildId, req.session.user.id, fields.join(",")]);
  res.json({ settings: result.rows[0] });
});

app.get("/api/premium/guilds/:guildId/knowledge", requireAuthenticated, requirePremiumGuild, async (req, res) => {
  const result = await pool.query("SELECT id,title,content,status,created_at,updated_at FROM ai_knowledge_documents WHERE scope_type='guild' AND scope_id=$1 ORDER BY created_at DESC LIMIT 50", [req.guildId]);
  res.json({ documents: result.rows });
});

app.post("/api/premium/guilds/:guildId/knowledge", requireAuthenticated, requirePremiumGuild, async (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 120);
  const content = String(req.body?.content || "").trim().slice(0, 12000);
  if (!title || content.length < 20) return res.status(400).json({ error: "invalid_knowledge_document" });
  const hash = crypto.createHash("sha256").update(content).digest("hex");
  const result = await pool.query(
    "INSERT INTO ai_knowledge_documents(scope_type,scope_id,source_type,source_key,title,content,content_hash,status,metadata) VALUES('guild',$1,'manual',$2,$3,$4,$5,'pending',$6::jsonb) RETURNING id,title,status,created_at",
    [req.guildId, "premium-panel:" + crypto.randomUUID(), title, content, hash, JSON.stringify({ submittedBy: req.session.user.id })]
  );
  await pool.query("INSERT INTO ai_action_audit(guild_id,actor_id,action,authorized,reason) VALUES($1,$2,'premium.knowledge.submit',TRUE,$3)", [req.guildId, req.session.user.id, title]);
  res.status(201).json({ document: result.rows[0] });
});

app.get("/api/entitlements", requireOwner, async (_req, res) => {
  const result = await pool.query("SELECT guild_id,tier,active,source,valid_until,updated_by,updated_at FROM dashboard_guild_entitlements ORDER BY updated_at DESC LIMIT 200");
  res.json({ entitlements: result.rows });
});

app.put("/api/entitlements/:guildId", requireOwner, async (req, res) => {
  const guildId = String(req.params.guildId || "");
  const { tier, active, validUntil } = req.body || {};
  if (!/^[0-9]{17,20}$/.test(guildId) || !["premium", "premium_plus"].includes(tier) || typeof active !== "boolean") return res.status(400).json({ error: "invalid_entitlement" });
  const expiry = validUntil ? new Date(validUntil) : null;
  if (validUntil && Number.isNaN(expiry.getTime())) return res.status(400).json({ error: "invalid_expiry" });
  const result = await pool.query(
    "INSERT INTO dashboard_guild_entitlements(guild_id,tier,active,source,valid_until,updated_by) VALUES($1,$2,$3,'manual',$4,$5) ON CONFLICT(guild_id) DO UPDATE SET tier=EXCLUDED.tier,active=EXCLUDED.active,source='manual',valid_until=EXCLUDED.valid_until,updated_by=EXCLUDED.updated_by,updated_at=NOW() RETURNING guild_id,tier,active,valid_until,updated_at",
    [guildId, tier, active, expiry, req.session.user.id]
  );
  await pool.query("INSERT INTO ai_action_audit(guild_id,actor_id,action,authorized,reason) VALUES($1,$2,'premium.entitlement.update',TRUE,$3)", [guildId, req.session.user.id, tier + ":" + active]);
  res.json({ entitlement: result.rows[0] });
});

app.get("/api/models",requireOwner,async(_req,res)=>{
  const result=await pool.query("SELECT setting_value FROM dashboard_settings WHERE setting_key='model_routing'");
  res.json({routes:result.rows[0]?.setting_value||{reasoning:["gemini","groq","ollama"],fast:["groq","gemini","ollama"],coding:["gemini","groq","ollama"]}});
});
app.put("/api/models",requireOwner,async(req,res)=>{
  const allowed=["gemini","groq","ollama"];
  const routes=req.body?.routes;
  const kinds=["reasoning","fast","coding"];
  if(!routes||typeof routes!=="object"||kinds.some(k=>!Array.isArray(routes[k])||!routes[k].length||routes[k].some(p=>!allowed.includes(p))||new Set(routes[k]).size!==routes[k].length))
    return res.status(400).json({error:"invalid_provider_routes"});
  const safe=Object.fromEntries(kinds.map(k=>[k,routes[k]]));
  await pool.query("INSERT INTO dashboard_settings(setting_key,setting_value) VALUES('model_routing',$1::jsonb) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()",[JSON.stringify(safe)]);
  await pool.query("INSERT INTO ai_action_audit(guild_id,actor_id,action,authorized,reason) VALUES('global',$1,'model.routing.update',TRUE,$2)",[process.env.DASHBOARD_OWNER_DISCORD_ID,JSON.stringify(safe)]);
  res.json({routes:safe});
});

app.get("/api/overview", requireOwner, async (_req, res) => {
  try {
    const [usage, guilds, knowledge, audit] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS requests,
        COALESCE(SUM(input_tokens),0)::bigint AS input_tokens,
        COALESCE(SUM(output_tokens),0)::bigint AS output_tokens
        FROM ai_usage WHERE created_at >= date_trunc('month', NOW())`),
      pool.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE enabled)::int AS enabled FROM ai_guild_settings"),
      pool.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status='approved')::int AS approved FROM ai_knowledge_documents"),
      pool.query("SELECT COUNT(*)::int AS total FROM ai_action_audit WHERE created_at >= NOW() - INTERVAL '7 days'")
    ]);
    res.json({
      providers: ["gemini", "groq", "ollama"].map((name) => ({
        name,
        configured: listConfiguredProviders(process.env).includes(name)
      })),
      usage: usage.rows[0],
      guilds: guilds.rows[0],
      knowledge: knowledge.rows[0],
      auditedActionsLast7Days: audit.rows[0].total
    });
  } catch (err) {
    console.error("[JESTER CONTROL] Overview query failed:", err.message);
    res.status(503).json({ error: "overview_unavailable" });
  }
});


function requireCsrf(req, res, next) {
  const supplied = req.get("x-csrf-token");
  const expected = req.session?.csrfToken;
  const suppliedBuffer = Buffer.from(String(supplied || ""));
  const expectedBuffer = Buffer.from(String(expected || ""));
  if (!supplied || !expected || suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return res.status(403).json({ error: "csrf_failed" });
  }
  next();
}
app.use("/api", (req,res,next) => {
  if (["POST","PATCH","PUT","DELETE"].includes(req.method) && req.path !== "/") return requireAuthenticated(req,res,()=>requireCsrf(req,res,next));
  next();
});

app.get("/api/agents", requireOwner, async (_req,res) => {
  const result = await pool.query("SELECT agent_id,enabled,description,capabilities,updated_at FROM dashboard_agent_settings ORDER BY agent_id");
  res.json({ agents: result.rows });
});
app.patch("/api/agents/:id", requireOwner, async (req,res) => {
  const id=String(req.params.id||"");
  const enabled=req.body?.enabled;
  if (typeof enabled!=="boolean") return res.status(400).json({error:"invalid_enabled"});
  const result=await pool.query("UPDATE dashboard_agent_settings SET enabled=$2,updated_at=NOW() WHERE agent_id=$1 RETURNING agent_id,enabled,description,capabilities,updated_at",[id,enabled]);
  if (!result.rowCount) return res.status(404).json({error:"agent_not_found"});
  await pool.query("INSERT INTO ai_action_audit (guild_id,actor_id,action,authorized,reason) VALUES ('global',$1,'agent.toggle',TRUE,$2)",[process.env.DASHBOARD_OWNER_DISCORD_ID,id+":"+enabled]);
  res.json({agent:result.rows[0]});
});
app.get("/api/bots", requireOwner, async (_req,res) => {
  const result=await pool.query("SELECT bot_id,display_name,repository,enabled,ai_enabled,last_seen_at,CASE WHEN last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '90 seconds' THEN 'offline' ELSE last_status END AS last_status,updated_at FROM dashboard_bots ORDER BY bot_id");
  res.json({bots:result.rows});
});
app.patch("/api/bots/:id", requireOwner, async (req,res) => {
  if (typeof req.body?.aiEnabled!=="boolean") return res.status(400).json({error:"invalid_ai_enabled"});
  const result=await pool.query("UPDATE dashboard_bots SET ai_enabled=$2,updated_at=NOW() WHERE bot_id=$1 RETURNING bot_id,display_name,repository,enabled,ai_enabled,last_seen_at,last_status",[String(req.params.id),req.body.aiEnabled]);
  if(!result.rowCount)return res.status(404).json({error:"bot_not_found"});
  await pool.query("INSERT INTO ai_action_audit (guild_id,actor_id,action,authorized,reason) VALUES ('global',$1,'bot.toggle',TRUE,$2)",[process.env.DASHBOARD_OWNER_DISCORD_ID,String(req.params.id)+":ai="+req.body.aiEnabled]);
  res.json({bot:result.rows[0]});
});
app.get("/api/guilds", requireOwner, async (_req,res) => {
  const result=await pool.query("SELECT guild_id,enabled,ticket_enabled,staff_assistant_enabled,language,monthly_message_limit,monthly_action_limit,retention_days,updated_at FROM ai_guild_settings ORDER BY updated_at DESC LIMIT 200");
  res.json({guilds:result.rows});
});
app.patch("/api/guilds/:id", requireOwner, async (req,res) => {
  const allowed=["enabled","ticket_enabled","staff_assistant_enabled","language","monthly_message_limit","monthly_action_limit","retention_days"];
  const fields=Object.keys(req.body||{});
  if(!fields.length||fields.some(k=>!allowed.includes(k)))return res.status(400).json({error:"invalid_fields"});
  const booleanFields=["enabled","ticket_enabled","staff_assistant_enabled"];
  for(const key of fields){
    const value=req.body[key];
    if(booleanFields.includes(key)&&typeof value!=="boolean")return res.status(400).json({error:"invalid_boolean"});
    if(["monthly_message_limit","monthly_action_limit","retention_days"].includes(key)){
      const max=key==="retention_days"?365:1000000;
      const min=key==="retention_days"?1:0;
      if(!Number.isInteger(value)||value<min||value>max)return res.status(400).json({error:"invalid_limit"});
    }
    if(key==="language"&&!["auto","tr","en"].includes(value))return res.status(400).json({error:"invalid_language"});
  }
  const values=[String(req.params.id)];
  const assignments=fields.map((key,i)=>{values.push(req.body[key]);return `${key}=${i+2}`});
  const result=await pool.query(`UPDATE ai_guild_settings SET ${assignments.join(",")},updated_at=NOW() WHERE guild_id=$1 RETURNING *`,values);
  if(!result.rowCount)return res.status(404).json({error:"guild_not_found"});
  await pool.query("INSERT INTO ai_action_audit (guild_id,actor_id,action,authorized,reason) VALUES ($1,$2,'guild.settings.update',TRUE,$3)",[String(req.params.id),process.env.DASHBOARD_OWNER_DISCORD_ID,fields.join(",")]);
  res.json({settings:result.rows[0]});
});
app.get("/api/knowledge", requireOwner, async (req,res) => {
  const status=["pending","approved","rejected","superseded"].includes(req.query.status)?req.query.status:"pending";
  const result=await pool.query("SELECT id,scope_type,scope_id,source_type,source_key,title,content,status,metadata,created_at,updated_at FROM ai_knowledge_documents WHERE status=$1 ORDER BY created_at DESC LIMIT 100",[status]);
  res.json({documents:result.rows});
});
app.patch("/api/knowledge/:id", requireOwner, async (req,res) => {
  const status=req.body?.status;
  if(!["approved","rejected","superseded"].includes(status))return res.status(400).json({error:"invalid_status"});
  const result=await pool.query("UPDATE ai_knowledge_documents SET status=$2,updated_at=NOW() WHERE id=$1 RETURNING id,status,title",[req.params.id,status]);
  if(!result.rowCount)return res.status(404).json({error:"document_not_found"});
  await pool.query("INSERT INTO ai_action_audit (guild_id,actor_id,action,authorized,reason) VALUES ('global',$1,'knowledge.review',TRUE,$2)",[process.env.DASHBOARD_OWNER_DISCORD_ID,String(req.params.id)+":"+status]);
  res.json({document:result.rows[0]});
});
app.get("/api/audit", requireOwner, async (_req,res) => {
  const result=await pool.query("SELECT id,guild_id,channel_id,actor_id,action,target_id,authorized,denial_code,reason,created_at FROM ai_action_audit ORDER BY created_at DESC LIMIT 100");
  res.json({events:result.rows});
});
app.post("/api/providers/:name/test", requireOwner, rateLimit({windowMs:60_000,limit:5,standardHeaders:"draft-8",legacyHeaders:false}), async (req,res) => {
  const name=String(req.params.name);
  if(!["gemini","groq","ollama"].includes(name))return res.status(404).json({error:"provider_not_found"});
  const config=getProviderConfig(name,process.env);
  if(!config.configured)return res.status(400).json({ok:false,error:"provider_not_configured"});
  const started=Date.now();
  try {
    const result=await completeWithProvider(name,{env:process.env,messages:[{role:"user",content:"Reply with exactly: JESTER_OK"}],maxTokens:12,temperature:0});
    res.json({ok:true,provider:name,model:result.model,latencyMs:Date.now()-started});
  } catch(err) {
    console.error("[JESTER CONTROL] Provider test failed:",name,err.code||err.message);
    res.status(502).json({ok:false,provider:name,error:err.code||"provider_error"});
  }
});

app.use(express.static(path.join(__dirname, "public"), { index: false, maxAge: isProduction ? "1h" : 0 }));
app.get("/premium", (_req, res) => res.sendFile(path.join(__dirname, "public", "premium.html")));
app.get("/{*splat}", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

ensureDashboardSchema().then(() => {
const server = app.listen(Number(process.env.PORT || 3000), () => {
  console.log(`[JESTER CONTROL] Listening on port ${process.env.PORT || 3000}`);
});

async function shutdown() {
  server.close();
  await pool.end().catch(() => {});
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

module.exports = { app, requireOwner };
});
