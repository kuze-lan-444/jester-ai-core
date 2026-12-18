# JESTER AI Core

Shared AI foundation for the JESTER bot ecosystem.

## Architecture

JESTER uses a hierarchical hybrid multi-agent architecture:

- **Executive layer:** task orchestration and delegation.
- **Model gateway:** Gemini, Groq, and local Ollama adapters through an OpenAI-compatible interface.
- **Model router:** task-aware provider order with fallback; private tasks are local-only.
- **Specialists:** research, coding, memory, security, Discord, and quality agents.
- **Safety boundary:** Discord actions must still pass the independent permission guard in this package and the bot's own authorization adapter.

The registry describes specialists; handlers are explicitly injected by the host application. No agent can execute arbitrary tools or Discord actions merely by being registered.

## Provider environment

- Gemini: `GEMINI_API_KEY`, `GEMINI_MODEL`
- Groq: `GROQ_API_KEY`, `GROQ_MODEL`
- Ollama: `OLLAMA_BASE_URL`, `OLLAMA_MODEL`; `OLLAMA_API_KEY` is optional for local instances.

Ollama example base URL: `http://127.0.0.1:11434/v1`.

Provider availability is configuration-based; actual model access, free-tier quotas, and model identifiers depend on the provider account and must be verified at runtime.

## Routing

- `fast`: Groq -> Gemini -> Ollama
- `reasoning` / `coding`: Gemini -> Groq -> Ollama
- `private` / `local`: Ollama only

Private tasks never fall back to a cloud provider.

## Agent orchestration

Use `createAgentRegistry()` and `createTaskOrchestrator({ registry, handlers, limits })`. Handlers are application-provided functions. Delegation is bounded by maximum depth and delegation count. Dynamic agents should be created only from validated templates and remain subject to these limits.

## Security

The model may interpret a request, but it never decides whether the requester is authorized. Destructive Discord actions require the existing allowlisted permission guard, the bot adapter's trusted permission lookup, Discord permission checks, hierarchy checks, and an audit record. High-impact actions should require explicit confirmation.

## Development

- Node.js 22 or newer
- `npm install`
- `npm test`

Do not put bot tokens, database credentials, private member data, or `.env` files into the knowledge base.

## Runtime example

```js
const { createJesterAI } = require("jester-ai-core");

const jester = createJesterAI({
  limits: { maxDelegations: 4, maxDepth: 2 }
});

console.log(jester.getStatus());

const answer = await jester.manager.run({
  input: "Review the JESTER Activity bot's bump workflow",
  context: { bot: "activity", guildId: "..." },
  kind: "reasoning"
});

console.log(answer.response);
```

The runtime factory wires the model router, specialist registry, model-backed specialist handlers, bounded orchestrator, and executive manager. The host application must still supply trusted knowledge retrieval and any external tools. This core currently performs analysis only; it does not connect to Discord events, read GitHub repositories, persist memory, or execute tools/actions.
