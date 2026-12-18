"use strict";

const DEFAULT_LIMITS = Object.freeze({ maxDelegations: 4, maxDepth: 2 });

function createTaskOrchestrator({ registry, handlers = {}, limits = DEFAULT_LIMITS } = {}) {
  if (!registry) throw new TypeError("Agent registry gerekli.");
  const safeLimits = {
    maxDelegations: Math.max(0, Math.min(10, limits.maxDelegations ?? DEFAULT_LIMITS.maxDelegations)),
    maxDepth: Math.max(0, Math.min(3, limits.maxDepth ?? DEFAULT_LIMITS.maxDepth))
  };

  async function runTask(task, context = {}) {
    if (!task || typeof task !== "object" || typeof task.capability !== "string") {
      throw new TypeError("Görev capability alanı içeren bir nesne olmalı.");
    }
    const candidates = registry.findByCapability(task.capability);
    const agent = task.agentId ? registry.get(task.agentId) : candidates[0];
    if (!agent || !agent.capabilities.includes(task.capability)) {
      const error = new Error("Bu görev için uygun uzman ajan bulunamadı.");
      error.code = "agent_not_found";
      throw error;
    }
    const handler = handlers[agent.id];
    if (typeof handler !== "function") {
      const error = new Error(`Ajan henüz çalıştırıcıya bağlanmamış: ${agent.id}`);
      error.code = "agent_handler_unavailable";
      throw error;
    }
    const depth = Number.isInteger(context.depth) ? context.depth : 0;
    if (depth > safeLimits.maxDepth) {
      const error = new Error("Ajan görev derinliği sınırına ulaşıldı.");
      error.code = "max_depth_exceeded";
      throw error;
    }
    const result = await handler(task, {
      ...context,
      depth,
      delegate: async (childTask) => {
        const used = Number.isInteger(context.delegationsUsed) ? context.delegationsUsed : 0;
        if (used >= safeLimits.maxDelegations) {
          const error = new Error("Ajan görev paylaşımı sınırına ulaşıldı.");
          error.code = "max_delegations_exceeded";
          throw error;
        }
        return runTask(childTask, {
          ...context,
          depth: depth + 1,
          delegationsUsed: used + 1
        });
      }
    });
    return { agentId: agent.id, result };
  }

  return { runTask, limits: safeLimits };
}

module.exports = { DEFAULT_LIMITS, createTaskOrchestrator };
