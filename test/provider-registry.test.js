"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { OLLAMA_CLOUD_BASE_URL, getProviderConfig, listConfiguredProviders } = require("../src/providers/registry");

test("Ollama Cloud uses the official OpenAI-compatible base URL when a key is present", () => {
  const config = getProviderConfig("ollama", {
    OLLAMA_API_KEY: "cloud-test-key",
    OLLAMA_MODEL: "deepseek-v4.1-flash"
  });
  assert.equal(config.configured, true);
  assert.equal(config.baseUrl, OLLAMA_CLOUD_BASE_URL);
  assert.equal(config.apiKey, "cloud-test-key");
  assert.equal(config.model, "deepseek-v4.1-flash");
});

test("Ollama Cloud cannot be configured without its API key", () => {
  const config = getProviderConfig("ollama", {
    OLLAMA_BASE_URL: OLLAMA_CLOUD_BASE_URL,
    OLLAMA_MODEL: "deepseek-v4.1-flash"
  });
  assert.equal(config.configured, false);
  assert.equal(config.reason, "missing_api_key");
});

test("local Ollama remains usable without an API key when its URL is explicit", () => {
  const config = getProviderConfig("ollama", {
    OLLAMA_BASE_URL: "http://127.0.0.1:11434/v1",
    OLLAMA_MODEL: "llama3.2"
  });
  assert.equal(config.configured, true);
  assert.equal(config.apiKey, "");
});

test("Ollama Cloud is listed with the other configured cloud providers", () => {
  assert.deepEqual(listConfiguredProviders({
    GEMINI_API_KEY: "g",
    GEMINI_MODEL: "gemini-model",
    GROQ_API_KEY: "q",
    GROQ_MODEL: "groq-model",
    OLLAMA_API_KEY: "o",
    OLLAMA_MODEL: "deepseek-v4.1-flash"
  }), ["gemini", "groq", "ollama"]);
});

test("provider model defaults are used when model overrides are omitted", () => {
  assert.equal(getProviderConfig("gemini", { GEMINI_API_KEY: "g" }).model, "gemini-3.8-flash");
  assert.equal(getProviderConfig("groq", { GROQ_API_KEY: "g" }).model, "openai/gpt-oss-120b");
  assert.equal(getProviderConfig("ollama", { OLLAMA_API_KEY: "o" }).model, "deepseek-v4.1-flash");
});

test("explicit model environment values override provider defaults", () => {
  assert.equal(getProviderConfig("gemini", {
    GEMINI_API_KEY: "g",
    GEMINI_MODEL: "custom-gemini"
  }).model, "custom-gemini");
});
