"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createAgentRegistry}=require("../src/agents/registry");
const {createTaskOrchestrator}=require("../src/orchestration/task-orchestrator");
const {createControlPlaneClient}=require("../src/control-plane/client");

test("central registry toggles agents at runtime",()=>{
 const registry=createAgentRegistry();
 assert.equal(registry.isEnabled("coding"),true);
 assert.equal(registry.setEnabled("coding",false),true);
 assert.equal(registry.isEnabled("coding"),false);
 assert.equal(registry.findByCapability("coding").length,0);
 assert.equal(registry.setEnabled("missing",false),false);
});

test("orchestrator refuses a centrally disabled agent",async()=>{
 const registry=createAgentRegistry();
 registry.setEnabled("coding",false);
 const orchestrator=createTaskOrchestrator({registry,handlers:{coding:async()=>"should-not-run"}});
 await assert.rejects(orchestrator.runTask({capability:"coding"}),error=>error.code==="agent_not_found");
});

test("control-plane client is inert until both URL and token exist",()=>{
 const client=createControlPlaneClient({botId:"moderation",baseUrl:"",token:""});
 assert.equal(client.isConfigured(),false);
 assert.equal(client.start(),false);
 assert.equal(client.getConfig(),null);
 client.stop();
});

test("control-plane client validates bot identifiers",()=>{
 assert.throws(()=>createControlPlaneClient({botId:"../admin",baseUrl:"https://example.com",token:"secret"}),TypeError);
});
