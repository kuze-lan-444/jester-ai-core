"use strict";

const permissionGuard = require("./security/permission-guard");
const provider = require("./providers/openai-compatible");
const providerRegistry = require("./providers/registry");
const modelGateway = require("./providers/model-gateway");
const modelRouter = require("./routing/model-router");
const capabilities = require("./capabilities/registry");
const agents = require("./agents/registry");
const agentHandlers = require("./agents/handlers");
const orchestration = require("./orchestration/task-orchestrator");
const executive = require("./orchestration/executive-manager");

function createJesterAI({ env = process.env, limits, handlers: customHandlers = {} } = {}) {
  const router = modelRouter.createModelRouter({ env });
  const registry = agents.createAgentRegistry();
  const handlers = { ...agentHandlers.createAgentHandlers({ router }), ...customHandlers };
  const orchestrator = orchestration.createTaskOrchestrator({ registry, handlers, limits });
  const manager = executive.createExecutiveManager({ router, orchestrator });
  return {
    router, registry, orchestrator, manager,
    getStatus() { return { providers: router.getAvailableProviders(), agents: registry.list().map(({ id, capabilities }) => ({ id, capabilities })), limits: orchestrator.limits }; }
  };
}

module.exports = {
  createJesterAI,
  security: { ...permissionGuard },
  providers: { ...provider, ...providerRegistry, ...modelGateway },
  routing: { ...modelRouter },
  capabilities: { ...capabilities },
  agents: { ...agents, ...agentHandlers },
  orchestration: { ...orchestration, ...executive }
};
