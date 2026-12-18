"use strict";

function createControlPlaneClient({
  botId,
  baseUrl = process.env.JESTER_CONTROL_URL,
  token = process.env.JESTER_CONTROL_TOKEN,
  intervalMs = 30_000,
  getMetadata = () => ({}),
  onConfig = () => {},
  onError = () => {}
} = {}) {
  if (!botId || !/^[a-z0-9_-]+$/i.test(botId)) throw new TypeError("Valid botId is required.");
  let timer = null;
  let stopped = true;
  let config = null;
  let running = false;
  let lastError = null;

  function isConfigured() {
    return Boolean(baseUrl && token);
  }

  async function request(path, method = "GET", body) {
    const url = new URL(path, baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
    const response = await fetch(url, {
      method,
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8_000)
    });
    if (!response.ok) {
      const error = new Error("control_plane_http_" + response.status);
      error.code = "control_plane_http_" + response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  async function sync(metadata = {}) {
    if (!isConfigured() || stopped || running) return config;
    running = true;
    try {
      await request("internal/" + encodeURIComponent(botId) + "/heartbeat", "POST", {
        status: "online",
        metadata: { ...getMetadata(), ...metadata }
      });
      const next = await request("internal/" + encodeURIComponent(botId) + "/config");
      config = next;
      lastError = null;
      await onConfig(next);
      return config;
    } catch (error) {
      lastError = error;
      onError(error);
      return config;
    } finally {
      running = false;
    }
  }

  function start(metadata) {
    if (!isConfigured() || !stopped) return false;
    stopped = false;
    void sync(metadata);
    timer = setInterval(() => void sync(), intervalMs);
    timer.unref?.();
    return true;
  }

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    start, stop, sync, isConfigured,
    getConfig: () => config,
    getLastError: () => lastError,
    isAiEnabled: () => config ? config.aiEnabled !== false : true,
    isAgentEnabled: id => config?.agents?.[id] !== false
  };
}

module.exports = { createControlPlaneClient };
