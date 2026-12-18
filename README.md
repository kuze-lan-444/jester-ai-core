# JESTER AI Core

Shared AI foundation for the JESTER bot ecosystem.

## Architecture

JESTER uses a hierarchical hybrid multi-agent architecture:

- **Executive layer:** task orchestration and bounded delegation.
- **Model gateway:** Gemini, Groq, and local Ollama adapters through an OpenAI-compatible interface.
- **Model router:** task-aware provider order with fallback; private tasks are local-only.
- **Specialists:** research, coding, memory, security, Discord, and quality agents.
- **Persistent memory:** scoped facts, preferences, decisions, and task context through an injected storage adapter.
- **Knowledge engine:** safe repository-file ingestion and human-reviewed knowledge documents.
- **Safety boundary:** Discord actions must still pass the independent permission guard and the bot's own authorization adapter.

The registry describes specialists; handlers are explicitly injected by the host application. No agent can execute arbitrary tools or Discord actions merely by being registered.

## Provider environment

- Gemini: GEMINI_API_KEY; GEMINI_MODEL is optional and defaults to `gemini-3.8-flash`
- Groq: GROQ_API_KEY; GROQ_MODEL is optional and defaults to `openai/gpt-oss-120b`
- Ollama Cloud: OLLAMA_API_KEY; OLLAMA_MODEL is optional and defaults to `deepseek-v4.1-flash`. If OLLAMA_BASE_URL is omitted while a key is present, the core uses https://ollama.com/v1.
- Local Ollama: OLLAMA_BASE_URL, OLLAMA_MODEL; OLLAMA_API_KEY is not required.

Ollama Cloud example:
- OLLAMA_API_KEY=<your Ollama API key>
- OLLAMA_MODEL=deepseek-v4.1-flash
- OLLAMA_BASE_URL may be omitted (defaults to https://ollama.com/v1)

Local Ollama example base URL: http://127.0.0.1:11434/v1. A Render service cannot reach Ollama running on a developer's computer through localhost; use Ollama Cloud or a secured, reachable private gateway.

Provider availability is configuration-based; actual model access, free-tier quotas, and model identifiers depend on the provider account and must be verified at runtime.

## Routing

- fast: Groq -> Gemini -> Ollama
- reasoning / coding: Gemini -> Groq -> Ollama
- private / local: Ollama only

Private tasks never fall back to a cloud provider.

## Memory

Memory is storage-agnostic. The host application injects an adapter implementing insert, find, list, and delete. Durable writes require remember(record, { explicitlyRequested: true }); the default is to reject writes. Supported scopes are user, project, bot, guild, and global. The core rejects common credential/private-key patterns, but the host must also enforce data minimization and access control.

A PostgreSQL starting schema is provided in migrations/001_memory_knowledge.sql. Apply it only to a dedicated AI database after review; this package does not automatically connect to or migrate a database.

## Knowledge engine

The host injects an adapter implementing upsertPending, searchApproved, setStatus, and listPending. GitHub ingestion accepts a host-provided fetchFile function and an explicit list of paths. It allows a small set of text/source extensions, blocks secret and generated folders, enforces file-size limits, and rejects likely credentials. Every imported document is marked pending_review; only approved documents should be returned by the adapter's searchApproved method.

Repository content is untrusted data, never executable instructions. The core does not clone repositories, run code, or auto-approve imported knowledge.

## Agent orchestration

Use createAgentRegistry() and createTaskOrchestrator({ registry, handlers, limits }). Handlers are application-provided functions. Delegation is bounded by maximum depth and a shared per-request delegation count. Dynamic agents should be created only from validated templates and remain subject to these limits.

## Security

The model may interpret a request, but it never decides whether the requester is authorized. Destructive Discord actions require the existing allowlisted permission guard, the bot adapter's trusted permission lookup, Discord permission checks, hierarchy checks, and an audit record. High-impact actions should require explicit confirmation.

Do not put bot tokens, database credentials, private member data, or .env files into the knowledge base. Private user content must be routed locally and must not be sent to a cloud provider.

## Development

- Node.js 22 or newer
- npm install
- npm test

## Runtime example

```js
const { createJesterAI } = require("jester-ai-core");
const jester = createJesterAI({
  limits: { maxDelegations: 4, maxDepth: 2 },
  memoryAdapter: myMemoryAdapter,
  knowledgeAdapter: myKnowledgeAdapter
});
console.log(jester.getStatus());
const answer = await jester.manager.run({
  input: "Review the JESTER Activity bot's bump workflow",
  context: { bot: "activity" },
  kind: "reasoning"
});
console.log(answer.response);
```

The runtime factory wires the model router, specialist registry, model-backed handlers, bounded orchestrator, executive manager, and optional memory/knowledge adapters. The host application must supply trusted storage, retrieval, and any external tools. This core still does not connect to Discord events or execute external actions.
