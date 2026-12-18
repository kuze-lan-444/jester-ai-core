"use strict";

const permissionGuard = require("./security/permission-guard");
const provider = require("./providers/openai-compatible");
const providerRegistry = require("./providers/registry");
const modelGateway = require("./providers/model-gateway");
const modelRouter = require("./routing/model-router");
const capabilities = require("./capabilities/registry");
const agents = require("./agents/registry");
const orchestration = require("./orchestration/task-orchestrator");

module.exports = {
  security: { ...permissionGuard },
  providers: { ...provider, ...providerRegistry, ...modelGateway },
  routing: { ...modelRouter },
  capabilities: { ...capabilities },
  agents: { ...agents },
  orchestration: { ...orchestration }
};
