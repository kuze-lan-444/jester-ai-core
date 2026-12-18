"use strict";

const { listConfiguredProviders } = require("../providers/registry");
const { completeWithProvider } = require("../providers/model-gateway");

const DEFAULT_ROUTES = Object.freeze({
  fast: ["groq", "gemini", "ollama"],
  reasoning: ["gemini", "groq", "ollama"],
  coding: ["gemini", "groq", "ollama"],
  private: ["ollama"],
  local: ["ollama"]
});

function selectProviderOrder(task = {}, env = process.env) {
  // Privacy policy is authoritative: caller preferences can never route private data to cloud providers.
  const candidates = ["private", "local"].includes(task.kind)
    ? ["ollama"]
    : (Array.isArray(task.providerPreference) ? task.providerPreference : (DEFAULT_ROUTES[task.kind] || DEFAULT_ROUTES.reasoning));
  const configured = new Set(listConfiguredProviders(env));
  return candidates.filter(name => configured.has(name));
}

function createModelRouter({ env = process.env, complete = completeWithProvider } = {}) {
  return {
    getAvailableProviders() { return listConfiguredProviders(env); },
    async complete(task, options = {}) {
      const order = selectProviderOrder(task, env);
      if (!order.length) {
        const error = new Error("Bu görev için yapılandırılmış uygun bir AI modeli bulunamadı.");
        error.code = "no_available_provider";
        throw error;
      }
      const failures = [];
      for (const provider of order) {
        try { return await complete(provider, { ...options, env }); }
        catch (error) { failures.push({ provider, code: error.code || "provider_error" }); }
      }
      const error = new Error("Uygun AI sağlayıcılarının tamamı başarısız oldu.");
      error.code = "all_providers_failed";
      error.failures = failures;
      throw error;
    }
  };
}

module.exports = { DEFAULT_ROUTES, selectProviderOrder, createModelRouter };
