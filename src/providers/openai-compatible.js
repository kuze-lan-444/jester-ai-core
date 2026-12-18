"use strict";

function readProviderConfig(env = process.env) {
  const baseUrl = (env.JESTER_AI_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (env.JESTER_AI_API_KEY || "").trim();
  const model = (env.JESTER_AI_MODEL || "").trim();

  if (!baseUrl || !apiKey || !model) {
    return { configured: false, reason: "missing_configuration" };
  }

  let parsed;
  try { parsed = new URL(baseUrl); } catch {
    return { configured: false, reason: "invalid_base_url" };
  }
  if (!["https:", "http:"].includes(parsed.protocol)) {
    return { configured: false, reason: "invalid_base_url" };
  }

  return { configured: true, baseUrl, apiKey, model };
}

async function createChatCompletion({
  messages,
  tools,
  temperature = 0.2,
  maxTokens = 700,
  timeoutMs = 30000,
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const config = readProviderConfig(env);
  if (!config.configured) {
    const error = new Error("JESTER AI sağlayıcısı yapılandırılmamış.");
    error.code = config.reason;
    throw error;
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Bu Node.js ortamında fetch desteği bulunamadı.");
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new TypeError("messages boş olmayan bir dizi olmalı.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(Array.isArray(tools) && tools.length ? { tools, tool_choice: "auto" } : {})
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      const error = new Error(`AI sağlayıcı hatası (${response.status}): ${detail}`);
      error.code = "provider_http_error";
      error.status = response.status;
      throw error;
    }

    const payload = await response.json();
    const choice = payload?.choices?.[0];
    if (!choice?.message) {
      const error = new Error("AI sağlayıcısından geçerli yanıt alınamadı.");
      error.code = "invalid_provider_response";
      throw error;
    }

    return {
      message: choice.message,
      usage: payload.usage || null,
      model: payload.model || config.model,
      finishReason: choice.finish_reason || null
    };
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("AI isteği zaman aşımına uğradı.");
      timeoutError.code = "provider_timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { readProviderConfig, createChatCompletion };
