# JESTER AI Control Center — Deployment Checklist

This is a separate Render Web Service. It must not replace the existing JESTER Moderation service.

## A. Create the dashboard service

The Premium panel is a JESTER Moderation product feature, but its web UI/API runs as a separate Render Web Service for isolation. The bot opens it through `/ai-panel`. Create the dashboard service from `kuze-lan-444/jester-ai-core`:

- Root Directory: `dashboard`
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health`

Wait for Render to assign a public HTTPS URL, then use it as `JESTER_CONTROL_URL` below.

## B. Generate private secrets on your Windows PC

Run this command four times in PowerShell, keeping each output private:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use one value for `DASHBOARD_SESSION_SECRET`, and three different values for the bot tokens. Never use a Discord bot token as a control-plane token.

## C. Dashboard Render environment

Add these variables to the new dashboard service:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DASHBOARD_SESSION_SECRET` | A private 64-character random hex string |
| `DASHBOARD_OWNER_DISCORD_ID` | Your numeric Discord user ID |
| `DISCORD_CLIENT_ID` | Discord OAuth application client ID |
| `DISCORD_CLIENT_SECRET` | Discord OAuth application client secret |
| `DISCORD_REDIRECT_URI` | `https://YOUR-DASHBOARD-URL/auth/discord/callback` |
| `AI_DATABASE_URL` | Same dedicated AI PostgreSQL URL used by Moderation |
| `DASHBOARD_BOT_TOKENS` | One-line JSON map shown below |
| `AI_DATABASE_SSL` | `true` unless your database setup specifically requires otherwise |

Set `DASHBOARD_BOT_TOKENS` to this one-line JSON structure, replacing each placeholder with a different generated token:

```json
{"moderation":"MODERATION_RANDOM_TOKEN","game":"GAME_RANDOM_TOKEN","playtime":"PLAYTIME_RANDOM_TOKEN"}
```

For live provider tests in the dashboard, also copy `GEMINI_API_KEY`, `GROQ_API_KEY`, and `OLLAMA_API_KEY` into this dashboard service. Keep provider keys on the Moderation service too.

## D. Discord OAuth

In Discord Developer Portal, open the JESTER application → OAuth2 → Redirects. Add the exact `DISCORD_REDIRECT_URI` above and save. The dashboard only requests the `identify` scope; it does not need bot permissions.

## E. Add the matching connection variables to each bot

Keep each service's existing database and Discord token variables unchanged. Add only these two new variables:

| Render service | `JESTER_CONTROL_URL` | `JESTER_CONTROL_TOKEN` |
|---|---|---|
| JESTER Moderation | Dashboard HTTPS URL | Same value as `DASHBOARD_BOT_TOKENS.moderation` |
| JESTER Game | Dashboard HTTPS URL | Same value as `DASHBOARD_BOT_TOKENS.game` |
| JESTER Activity / Playtime | Dashboard HTTPS URL | Same value as `DASHBOARD_BOT_TOKENS.playtime` |

## F. Deploy order and verification

1. Deploy the dashboard after all dashboard variables and OAuth redirect are configured.
1. Add `JESTER_AI_PANEL_URL` to the JESTER Moderation Render service using the dashboard's public HTTPS URL, then redeploy Moderation so `/ai-panel` opens the panel.
2. Confirm `https://YOUR-DASHBOARD-URL/health` returns `ok: true` and database `connected`.
3. Add the two control variables to each bot service and redeploy each bot.
4. Log in to the dashboard using the owner Discord account.
5. Confirm all three bots change from `offline` to `online` within 30–60 seconds.
6. Toggle Moderation AI access and confirm the AI answer handler respects it. Agent and model route changes are polled every 30 seconds.
7. Do not toggle Game or Activity AI access expecting an assistant feature: those two bots currently report health and receive config, but do not yet expose AI assistant functionality.

## Safety boundaries

- The Owner Control Center is restricted to `DASHBOARD_OWNER_DISCORD_ID`.
- The Premium panel lists only Discord servers where the signed-in user is the owner or has Manage Server/Administrator permission, and every guild-data API rechecks that permission.
- Guild APIs additionally require an active `dashboard_guild_entitlements` record; no entitlement means no server AI data is returned.
- Bot-to-dashboard requests use independent per-service bearer tokens.
- Until billing/webhook synchronization is implemented, the owner grants or revokes Premium access from the Owner Control Center's Premium access section. This is an entitlement gate, not a live PayTR integration.
- The dashboard cannot issue arbitrary Discord commands, access bot tokens, or stop bot processes.
- Existing game, activity, moderation, and primary database connections remain separate.
