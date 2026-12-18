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
  for (const agent of initialAgents) registerAgent(agent);
  function registerAgent(agent) {
    if (!agent || typeof agent.id !== "string" || !agent.id.trim()) throw new TypeError("Ajan için geçerli id gerekli.");
    if (!Array.isArray(agent.capabilities)) throw new TypeError("Ajan capabilities dizisi gerekli.");
    agents.set(agent.id, Object.freeze({ ...agent, capabilities: [...new Set(agent.capabilities)] }));
  }
  return {
    register: registerAgent,
    get(id) { return agents.get(id) || null; },
    list() { return [...agents.values()]; },
    findByCapability(capability) {
      return [...agents.values()].filter(agent => agent.capabilities.includes(capability));
    }
  };
}

module.exports = { BUILT_IN_AGENTS, createAgentRegistry };
