"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { listConfiguredProviders } = require("../src/providers/registry");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const required = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_OWNER_DISCORD_ID", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_REDIRECT_URI", "AI_DATABASE_URL"];
const missing = required.filter((key) => !String(process.env[key] || "").trim());

if (missing.length) {
  console.error("[JESTER CONTROL] Missing required environment:", missing.join(", "));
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
app.use(helmet({ contentSecurityPolicy: false }));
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

function requireOwner(req, res, next) {
  if (!req.session?.owner?.id) return res.status(401).json({ error: "unauthorized" });
  if (req.session.owner.id !== process.env.DASHBOARD_OWNER_DISCORD_ID) {
    req.session.destroy(() => {});
    return res.status(403).json({ error: "forbidden" });
  }
  next();
}

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, service: "jester-ai-control-center", database: "connected" });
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
  url.searchParams.set("scope", "identify");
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

    if (user.id !== process.env.DASHBOARD_OWNER_DISCORD_ID) {
      req.session.destroy(() => {});
      return res.status(403).send("Bu yönetim paneline erişim izniniz yok.");
    }

    req.session.regenerate((err) => {
      if (err) return res.status(500).send("Session could not be created.");
      req.session.owner = { id: user.id, username: user.username, avatar: user.avatar || null };
      req.session.save(() => res.redirect("/"));
    });
  } catch (err) {
    console.error("[JESTER CONTROL] Discord OAuth failed:", err.message);
    res.status(502).send("Discord ile giriş tamamlanamadı. Lütfen tekrar deneyin.");
  }
});

app.post("/auth/logout", requireOwner, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("jester.control.sid", { httpOnly: true, secure: isProduction, sameSite: "lax" });
    res.status(204).end();
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session?.owner?.id || req.session.owner.id !== process.env.DASHBOARD_OWNER_DISCORD_ID) {
    return res.json({ authenticated: false });
  }
  res.json({ authenticated: true, owner: req.session.owner });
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

app.use(express.static(path.join(__dirname, "public"), { index: false, maxAge: isProduction ? "1h" : 0 }));
app.get("/{*splat}", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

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
