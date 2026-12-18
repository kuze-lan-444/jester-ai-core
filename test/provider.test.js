"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readProviderConfig, createChatCompletion } = require("../src/providers/openai-compatible");

test("provider remains disabled when credentials or model are missing", () => {
  assert.deepEqual(readProviderConfig({}), {
    configured: false,
    reason: "missing_configuration"
  });
});

test("provider rejects invalid URL protocols", () => {
  const result = readProviderConfig({
    JESTER_AI_BASE_URL: "file:///tmp",
    JESTER_AI_API_KEY: "secret",
    JESTER_AI_MODEL: "model"
  });
  assert.equal(result.configured, false);
  assert.equal(result.reason, "invalid_base_url");
});

test("provider sends an OpenAI-compatible request and returns the assistant message", async () => {
  let requested;
  const result = await createChatCompletion({
    messages: [{ role: "user", content: "Merhaba" }],
    env: {
      JESTER_AI_BASE_URL: "https://api.example.test/v1",
      JESTER_AI_API_KEY: "test-key",
      JESTER_AI_MODEL: "test-model"
    },
    fetchImpl: async (url, options) => {
      requested = { url, options };
      return {
        ok: true,
        json: async () => ({
          model: "test-model",
          choices: [{ message: { role: "assistant", content: "Merhaba!" }, finish_reason: "stop" }],
          usage: { total_tokens: 10 }
        })
      };
    }
  });

  assert.equal(requested.url, "https://api.example.test/v1/chat/completions");
  assert.equal(requested.options.headers.Authorization, "Bearer test-key");
  assert.equal(result.message.content, "Merhaba!");
  assert.equal(result.usage.total_tokens, 10);
});
