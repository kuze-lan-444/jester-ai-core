"use strict";

const BUILT_IN_AGENTS = Object.freeze([
  { id: "research", description: "Araştırma, kaynak inceleme ve bilgi doğrulama.", capabilities: ["research", "analysis"] },
  { id: "coding", description: "Kod inceleme, hata ayıklama ve geliştirme planları.", capabilities: ["coding", "repository"] },
  { id: "memory", description: "Bilgi düzenleme, hafıza ve proje bağlamı.", capabilities: ["memory", "knowledge"] },
  { id: "security", description: "Yetki, güvenlik ve risk değerlendirmesi.", capabilities: ["security", "permissions"] },
  { id: "discord", description: "JESTER Discord botlarının özellikleri ve operasyonları.", capabilities: ["discord", "moderation", "game", "activity", "tickets"] },
  { id: "quality", description: "Çıktı denetimi, test planı ve tutarlılık kontrolü.", capabilities: ["review", "testing", "quality"] }
]);

function createAgentRegistry(initialAgents = BUILT_IN_AGENTS) {
  const agents = new Map();
  const enabled = new Map();
  for (const agent of initialAgents) registerAgent(agent);
  function registerAgent(agent) {
    if (!agent || typeof agent.id !== "string" || !agent.id.trim()) throw new TypeError("Ajan için geçerli id gerekli.");
    if (!Array.isArray(agent.capabilities)) throw new TypeError("Ajan capabilities dizisi gerekli.");
    agents.set(agent.id, Object.freeze({ ...agent, capabilities: [...new Set(agent.capabilities)] }));
    if (!enabled.has(agent.id)) enabled.set(agent.id, true);
  }
  return {
    register: registerAgent,
    get(id) { return agents.get(id) || null; },
    list() { return [...agents.values()].map(agent => ({ ...agent, enabled: enabled.get(agent.id) !== false })); },
    setEnabled(id, value) { if (!agents.has(id) || typeof value !== "boolean") return false; enabled.set(id, value); return true; },
    isEnabled(id) { return enabled.get(id) !== false && agents.has(id); },
    findByCapability(capability) {
      return [...agents.values()].filter(agent => enabled.get(agent.id) !== false && agent.capabilities.includes(capability));
    }
  };
}

module.exports = { BUILT_IN_AGENTS, createAgentRegistry };
