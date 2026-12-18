# JESTER AI Control Center

Owner-only central control plane for the JESTER ecosystem.

## Deployment target

Deploy this directory as a separate Render Web Service from `kuze-lan-444/jester-ai-core` with **Root Directory** `dashboard`, build command `npm install`, and start command `npm start`.

## Required environment

- `PORT` (provided by Render)
- `NODE_ENV=production`
- `DASHBOARD_SESSION_SECRET` (long random secret)
- `DASHBOARD_OWNER_DISCORD_ID` (your Discord user ID; never a username)
- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_REDIRECT_URI` (exact callback URL configured in the Discord Developer Portal)
- `AI_DATABASE_URL` (the dedicated JESTER AI PostgreSQL connection string)

Provider keys should remain configured on the AI runtime service, not copied into browser code. The dashboard only reports whether providers are configured; it never returns secret values.

## Security requirements

- Discord OAuth2 identity is checked against the single owner ID on every authenticated request.
- Session cookies are HttpOnly, Secure in production, and SameSite=Lax.
- OAuth state is verified.
- No API key, database URL, or bot token is ever returned by an API route.
- Destructive actions must be implemented as explicit owner-confirmed operations and audited.

## Current status

This directory is the dashboard service boundary. It is intentionally deployed separately from Discord bot processes. Do not expose the AI database directly to the browser.
