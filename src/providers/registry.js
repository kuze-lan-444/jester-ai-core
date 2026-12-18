"use strict";

const PROVIDERS = Object.freeze({
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKeyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL"
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    apiKeyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL"
  },
  ollama: {
    baseUrlEnv: "OLLAMA_BASE_URL",
    apiKeyEnv: "OLLAMA_API_KEY",
    modelEnv: "OLLAMA_MODEL",
    optionalApiKey: true
  }
});

function getProviderConfig(name, env = process.env) {
  const definition = PROVIDERS[name];
  if (!definition) return { configured: false, reason: "unknown_provider" };
  const baseUrl = (definition.baseUrl || env[definition.baseUrlEnv] || "").trim().replace(/\/+$/, "");
  const apiKey = (env[definition.apiKeyEnv] || "").trim();
  const model = (env[definition.modelEnv] || "").trim();
  if (!baseUrl || !model || (!apiKey && !definition.optionalApiKey)) {
    return { configured: false, reason: "missing_configuration", provider: name };
  }
  let parsed;
  try { parsed = new URL(baseUrl); } catch {
    return { configured: false, reason: "invalid_base_url", provider: name };
  }
  if (!["https:", "http:"].includes(parsed.protocol)) {
    return { configured: false, reason: "invalid_base_url", provider: name };
  }
  return { configured: true, provider: name, baseUrl, apiKey, model };
}

function listConfiguredProviders(env = process.env) {
  return Object.keys(PROVIDERS).filter(name => getProviderConfig(name, env).configured);
}

module.exports = { PROVIDERS, getProviderConfig, listConfiguredProviders };
