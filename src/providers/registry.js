"use strict";

const OLLAMA_CLOUD_BASE_URL = "https://ollama.com/v1";

const PROVIDERS = Object.freeze({
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKeyEnv: "GEMINI_API_KEY",
    modelEnv: "GEMINI_MODEL",
    defaultModel: "gemini-3.8-flash"
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    apiKeyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    defaultModel: "openai/gpt-oss-120b"
  },
  ollama: {
    baseUrlEnv: "OLLAMA_BASE_URL",
    apiKeyEnv: "OLLAMA_API_KEY",
    modelEnv: "OLLAMA_MODEL",
    defaultModel: "deepseek-v4.1-flash",
    optionalApiKey: true
  }
});

function getProviderConfig(name, env = process.env) {
  const definition = PROVIDERS[name];
  if (!definition) return { configured: false, reason: "unknown_provider" };

  const apiKey = (env[definition.apiKeyEnv] || "").trim();
  const configuredBaseUrl = (definition.baseUrl || env[definition.baseUrlEnv] || "").trim();
  // A key with no explicit URL means Ollama Cloud. Local Ollama still requires its own URL.
  let baseUrl = configuredBaseUrl || (name === "ollama" && apiKey ? OLLAMA_CLOUD_BASE_URL : "");
  while (baseUrl.endsWith("/")) baseUrl = baseUrl.slice(0, -1);
  const model = (env[definition.modelEnv] || definition.defaultModel || "").trim();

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
  if (parsed.hostname === "ollama.com" && !apiKey) {
    return { configured: false, reason: "missing_api_key", provider: name };
  }

  return { configured: true, provider: name, baseUrl, apiKey, model };
}

function listConfiguredProviders(env = process.env) {
  return Object.keys(PROVIDERS).filter(name => getProviderConfig(name, env).configured);
}

module.exports = { OLLAMA_CLOUD_BASE_URL, PROVIDERS, getProviderConfig, listConfiguredProviders };
