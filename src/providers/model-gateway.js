"use strict";

const { getProviderConfig } = require("./registry");
const { createChatCompletion } = require("./openai-compatible");

async function completeWithProvider(provider, options = {}) {
  const config = getProviderConfig(provider, options.env || process.env);
  if (!config.configured) {
    const error = new Error(`JESTER AI sağlayıcısı hazır değil: ${provider}`);
    error.code = config.reason;
    throw error;
  }
  const env = {
    JESTER_AI_BASE_URL: config.baseUrl,
    JESTER_AI_API_KEY: config.apiKey || "ollama-local",
    JESTER_AI_MODEL: config.model
  };
  const result = await createChatCompletion({ ...options, env });
  return { ...result, provider };
}

module.exports = { completeWithProvider };
