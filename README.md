# JESTER AI Core

Shared AI foundation for the JESTER bot ecosystem.

## Current status

Stage 0.1 introduces the security boundary that every AI-triggered action must pass through. The model may interpret a request, but it never decides whether the requester is authorized.

## Security model

For a destructive moderation action, the Core checks:

1. The requested action exists in the allowlisted action policy.
2. The requester has the matching JESTER role permission (unless they are the guild owner or have Manage Server, matching the current JESTER Moderation policy).
3. The requester has the required native Discord permission.
4. The bot has the required native Discord permission.
5. The requester and bot both outrank the target member in Discord's role hierarchy.

If the permission store cannot be reached, authorization fails closed. Never execute an action when this check returns `allowed: false`.

The JESTER Moderation adapter should implement `hasJesterPermission(member, permission)` by querying the existing `staff_role_permissions` table using the member's role IDs. The Core does not connect directly to the Moderation database.

## Usage

```js
const { security } = require("./src");

const decision = await security.authorizeAction({
  action: "ban",
  actorMember: interaction.member,
  botMember: interaction.guild.members.me,
  targetMember,
  hasJesterPermission: async (member, permission) => {
    // Query the trusted JESTER permission store here.
    return permissionStore.hasPermission(
      interaction.guildId,
      member.roles.cache.map(role => role.id),
      permission
    );
  }
});

if (!decision.allowed) {
  return interaction.reply({
    content: decision.message,
    ephemeral: true
  });
}

// Only execute the Discord action after the authorization gate passes.
await targetMember.ban({ reason });
```

## Development

- Node.js 22 or newer
- `npm install`
- `npm test`

## Planned modules

- Provider-independent AI model gateway
- Shared knowledge base for bot documentation and repository learning
- Per-bot capability registry
- Ticket support and staff assistant adapters
- Usage limits, retention policies, and audit events

Do not put bot tokens, database credentials, private member data, or `.env` files into the knowledge base.
