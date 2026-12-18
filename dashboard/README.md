# JESTER AI Control Center

Two access layers share one AI control plane: an owner-only ecosystem console and a server-scoped JESTER Moderation Premium panel. The Premium web experience is opened from the Moderation bot with `/ai-panel`.

For the exact step-by-step setup, use [DEPLOYMENT.md](./DEPLOYMENT.md).

## 1. Render service

Create a **new Web Service** from repository `kuze-lan-444/jester-ai-core`. Do not change the existing Moderation service.

- Root Directory: `dashboard`
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health`

## 2. Environment variables

Set these on the new dashboard service:

- `NODE_ENV=production`
- `DASHBOARD_SESSION_SECRET`: long random secret (at least 32 random bytes)
- `DASHBOARD_OWNER_DISCORD_ID`: your numeric Discord user ID
- `DISCORD_CLIENT_ID`: Discord application client ID
- `DISCORD_CLIENT_SECRET`: Discord OAuth client secret
- `DISCORD_REDIRECT_URI`: `https://YOUR-DASHBOARD-DOMAIN/auth/discord/callback`
- `AI_DATABASE_URL`: the dedicated JESTER AI PostgreSQL connection string
- `DASHBOARD_BOT_TOKENS`: JSON object with unique random tokens of at least 32 characters for `moderation`, `game`, and `playtime`. This variable is required before the dashboard can start.
- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OLLAMA_API_KEY`: provider keys, copied into this service only if you want dashboard live connectivity tests
- Optional model overrides: `GEMINI_MODEL`, `GROQ_MODEL`, `OLLAMA_MODEL`, `OLLAMA_BASE_URL`, `AI_DATABASE_SSL`

Do not paste secrets into chat, GitHub source files, or browser settings. Keep the same provider keys on the AI runtime service as well. Dashboard provider tests use the keys configured on the dashboard service; they are not read from another Render service.

## 3. Discord OAuth setup

In Discord Developer Portal, open the application used for JESTER and add the exact callback URL from `DISCORD_REDIRECT_URI` to OAuth2 Redirects. The requested scope is only `identify`. No bot permissions or guild access are requested for dashboard login.

## 4. Current capabilities

- Owner-only Discord OAuth login and PostgreSQL-backed sessions
- Premium guild dashboard with per-request Discord permission checks and active entitlement gating
- Guild-specific AI settings, usage, and pending knowledge submission
- Usage, guild, approved knowledge, and audit overview
- Built-in agent registry enable/disable metadata
- JESTER bot inventory metadata
- Moderation guild AI settings and monthly message quota controls
- Pending knowledge approval/rejection
- Live provider test requests (requires provider keys on this dashboard service)
- CSRF protection for state-changing requests
- Helmet security headers and rate limiting

## 5. Integration boundaries (important)

The central heartbeat/config protocol is implemented. The Moderation, Game, and Activity services now contain heartbeat clients; only Moderation currently consumes the AI/agent/provider configuration in its AI assistant module.

- Agent enable/disable is sent to connected services every 30 seconds. Moderation applies it to its JESTER AI Core registry at runtime.
- Bot AI access enable/disable is enforced by the Moderation AI answer service. Game and Activity report heartbeat and receive configuration but do not currently expose AI assistant features to disable.
- Guild settings currently use the existing Moderation AI schema. Other bots need their own bot-scoped settings and runtime adapters.
- Provider routes are applied by the Moderation AI answer service. Game and Activity are not yet AI-enabled product experiences.

The code has been merged after the Core and Dashboard CI jobs passed. A live deployment still requires the owner's Discord OAuth and Render environment setup. Do not expose the AI database directly to the browser.

## Bot runtime connection

Each bot sends an authenticated heartbeat every 30 seconds and polls central AI configuration. Set `DASHBOARD_BOT_TOKENS` on the dashboard service to a JSON object mapping `moderation`, `game`, and `playtime` to independent random tokens. On each Render bot service set `JESTER_CONTROL_URL=https://YOUR-DASHBOARD-DOMAIN` and its matching `JESTER_CONTROL_TOKEN`. Never reuse Discord bot tokens as control-plane tokens. To generate each secret locally in PowerShell, run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` three times; use one value per bot and a separate value for `DASHBOARD_SESSION_SECRET`.

The dashboard also requires a session secret of at least 32 characters and a numeric Discord owner ID. The bot inventory switch controls AI access only; it does not stop or restart the Discord bot. Agent enable/disable and provider routes are delivered to connected processes on their next config poll (up to 30 seconds). Moderation applies these controls; Game and Activity currently provide heartbeat/metadata only.


## Premium access lifecycle

The Owner Control Center contains a Premium access section. Until payment-provider synchronization is implemented, the owner manually grants/revokes a guild entitlement there. Entitlements are stored in `dashboard_guild_entitlements` with `premium` or `premium_plus` tier and optional expiry. A guild's AI settings and knowledge are not exposed unless the user is authenticated, has current Manage Server/Administrator permission for that guild, and the entitlement is active.

The Premium panel is a separate Render web service for process isolation, but it is part of the JESTER Moderation Premium product. The bot's `/ai-panel` command opens it. Set `JESTER_AI_PANEL_URL` on the Moderation service to the dashboard's public HTTPS URL. Use the existing Moderation Discord application's OAuth Client ID/Secret; do not create another Discord application.

Billing/PayTR synchronization is not included yet. The manual entitlement editor is the current controlled activation path.
