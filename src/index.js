"use strict";

const permissionGuard=require("./security/permission-guard");
const provider=require("./providers/openai-compatible");
const providerRegistry=require("./providers/registry");
const modelGateway=require("./providers/model-gateway");
const modelRouter=require("./routing/model-router");
const capabilities=require("./capabilities/registry");
const agents=require("./agents/registry");
const agentHandlers=require("./agents/handlers");
const orchestration=require("./orchestration/task-orchestrator");
const executive=require("./orchestration/executive-manager");
const memory=require("./memory/memory-store");
const knowledge=require("./knowledge/knowledge-engine");
const controlPlane=require("./control-plane/client");

function createJesterAI({env=process.env,limits,handlers:customHandlers={},memoryAdapter=null,knowledgeAdapter=null}={}) {
 const router=modelRouter.createModelRouter({env});
 const registry=agents.createAgentRegistry();
 const handlers={...agentHandlers.createAgentHandlers({router}),...customHandlers};
 const orchestrator=orchestration.createTaskOrchestrator({registry,handlers,limits});
 const manager=executive.createExecutiveManager({router,orchestrator});
 const memoryStore=memoryAdapter?memory.createMemoryStore(memoryAdapter):null;
 const knowledgeEngine=knowledgeAdapter?knowledge.createKnowledgeEngine(knowledgeAdapter):null;
 return {
  router,registry,orchestrator,manager,memory:memoryStore,knowledge:knowledgeEngine,
  getStatus(){return {providers:router.getAvailableProviders(),agents:registry.list().map(({id,capabilities})=>({id,capabilities})),limits:orchestrator.limits,memoryEnabled:Boolean(memoryStore),knowledgeEnabled:Boolean(knowledgeEngine)};}
 };
}
module.exports={
 createJesterAI,
 security:{...permissionGuard},
 providers:{...provider,...providerRegistry,...modelGateway},
 routing:{...modelRouter},
 capabilities:{...capabilities},
 agents:{...agents,...agentHandlers},
 orchestration:{...orchestration,...executive},
 memory:{...memory},
 knowledge:{...knowledge},
 controlPlane:{...controlPlane}
};
