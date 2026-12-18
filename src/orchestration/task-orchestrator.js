"use strict";

const DEFAULT_LIMITS = Object.freeze({ maxDelegations: 4, maxDepth: 2 });

function createTaskOrchestrator({ registry, handlers = {}, limits = DEFAULT_LIMITS } = {}) {
  if (!registry) throw new TypeError("Agent registry gerekli.");
  const safeLimits = {
    maxDelegations: Math.max(0, Math.min(10, limits.maxDelegations ?? DEFAULT_LIMITS.maxDelegations)),
    maxDepth: Math.max(0, Math.min(3, limits.maxDepth ?? DEFAULT_LIMITS.maxDepth))
  };

  async function execute(task, depth, budget, requestContext) {
    if (!task || typeof task !== "object" || typeof task.capability !== "string") throw new TypeError("Görev capability alanı içeren bir nesne olmalı.");
    const candidates = registry.findByCapability(task.capability);
    const agent = task.agentId ? registry.get(task.agentId) : candidates[0];
    if (!agent || !agent.capabilities.includes(task.capability) || (registry.isEnabled && !registry.isEnabled(agent.id))) {
      const error = new Error("Bu görev için uygun uzman ajan bulunamadı."); error.code = "agent_not_found"; throw error;
    }
    const handler = handlers[agent.id];
    if (typeof handler !== "function") {
      const error = new Error("Ajan henüz çalıştırıcıya bağlanmamış: " + agent.id); error.code = "agent_handler_unavailable"; throw error;
    }
    if (depth > safeLimits.maxDepth) {
      const error = new Error("Ajan görev derinliği sınırına ulaşıldı."); error.code = "max_depth_exceeded"; throw error;
    }
    const result = await handler(task, {
      requestContext, depth,
      delegate: async childTask => {
        if (budget.delegationsUsed >= safeLimits.maxDelegations) {
          const error = new Error("Ajan görev paylaşımı sınırına ulaşıldı."); error.code = "max_delegations_exceeded"; throw error;
        }
        budget.delegationsUsed += 1;
        return execute(childTask, depth + 1, budget, requestContext);
      }
    });
    return { agentId: agent.id, result };
  }

  return {
    runTask(task, context = {}) {
      const budget = { delegationsUsed: 0 };
      return execute(task, 0, budget, context.requestContext ?? context);
    },
    limits: safeLimits
  };
}

module.exports = { DEFAULT_LIMITS, createTaskOrchestrator };
