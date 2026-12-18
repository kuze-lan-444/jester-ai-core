"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { selectProviderOrder, createModelRouter } = require("../src/routing/model-router");
const { createAgentRegistry } = require("../src/agents/registry");
const { createTaskOrchestrator } = require("../src/orchestration/task-orchestrator");

test("private tasks are routed only to local Ollama", () => {
  const env = { OLLAMA_BASE_URL: "http://127.0.0.1:11434/v1", OLLAMA_MODEL: "test-model", GROQ_API_KEY: "x", GROQ_MODEL: "fast" };
  assert.deepEqual(selectProviderOrder({ kind: "private" }, env), ["ollama"]);
});

test("private tasks cannot be redirected to cloud providers by preference", () => {\n  const env = { OLLAMA_BASE_URL: "http://127.0.0.1:11434/v1", OLLAMA_MODEL: "local", GROQ_API_KEY: "x", GROQ_MODEL: "fast" };\n  assert.deepEqual(selectProviderOrder({ kind: "private", providerPreference: ["groq"] }, env), ["ollama"]);\n});\n\ntest("router falls back to next configured provider", async () => {
  const env = { GROQ_API_KEY: "x", GROQ_MODEL: "fast", GEMINI_API_KEY: "y", GEMINI_MODEL: "flash" };
  const calls = [];
  const router = createModelRouter({ env, complete: async provider => {
    calls.push(provider);
    if (provider === "groq") throw new Error("temporary");
    return { provider, message: { content: "ok" } };
  }});
  const result = await router.complete({ kind: "fast" }, { messages: [{ role: "user", content: "hi" }] });
  assert.equal(result.provider, "gemini");
  assert.deepEqual(calls, ["groq", "gemini"]);
});

test("agent registry finds specialists by capability", () => {
  const registry = createAgentRegistry();
  assert.equal(registry.findByCapability("coding")[0].id, "coding");
});

test("orchestrator delegates within configured limits", async () => {
  const registry = createAgentRegistry();
  const orchestrator = createTaskOrchestrator({
    registry,
    handlers: {
      coding: async (_task, context) => {
        const review = await context.delegate({ capability: "quality", input: "review" });
        return { reviewed: review.result };
      },
      quality: async () => "passed"
    },
    limits: { maxDelegations: 1, maxDepth: 2 }
  });
  const result = await orchestrator.runTask({ capability: "coding", input: "fix bug" });
  assert.deepEqual(result, { agentId: "coding", result: { reviewed: "passed" } });
});

test("orchestrator rejects unregistered handlers", async () => {
  const orchestrator = createTaskOrchestrator({ registry: createAgentRegistry() });
  await assert.rejects(
    orchestrator.runTask({ capability: "coding" }),
    error => error.code === "agent_handler_unavailable"
  );
});

test("orchestrator enforces a shared delegation budget across siblings", async () => {
  const registry = createAgentRegistry();
  const orchestrator = createTaskOrchestrator({
    registry,
    handlers: {
      coding: async (_task, context) => {
        await context.delegate({ capability: "quality", input: "first" });
        return context.delegate({ capability: "quality", input: "second" });
      },
      quality: async () => "reviewed"
    },
    limits: { maxDelegations: 1, maxDepth: 2 }
  });
  await assert.rejects(
    orchestrator.runTask({ capability: "coding" }),
    error => error.code === "max_delegations_exceeded"
  );
});
