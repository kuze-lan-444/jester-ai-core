"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePlan, createExecutiveManager } = require("../src/orchestration/executive-manager");

test("manager plan accepts only allowlisted agent-capability pairs", () => {
  const plan = parsePlan(JSON.stringify({ response: "I will research.", tasks: [
    { capability: "research", agentId: "research", input: "Find facts", kind: "fast" }
  ] }));
  assert.equal(plan.tasks.length, 1);
});

test("manager plan rejects unknown or mismatched agents", () => {
  assert.throws(() => parsePlan(JSON.stringify({ tasks: [
    { capability: "ban", agentId: "discord", input: "ban member", kind: "reasoning" }
  ] })));
});

test("manager enforces specialist task cap", () => {
  const tasks = Array.from({length:4},()=>({capability:"research",agentId:"research",input:"x",kind:"fast"}));
  assert.throws(() => parsePlan(JSON.stringify({tasks})));
});

test("executive manager plans and runs validated specialist tasks", async () => {
  const calls = [];
  const manager = createExecutiveManager({
    router: { complete: async (_task, options) => {
      calls.push(options.messages[0].role);
      return { provider:"gemini", model:"test", message:{content:JSON.stringify({
        response:"I checked this with a specialist.",
        tasks:[{capability:"research",agentId:"research",input:"Check details",kind:"fast"}]
      })}};
    }},
    orchestrator: { runTask: async task => ({agentId:task.agentId,result:"verified"}) }
  });
  const result = await manager.run({input:"Please research this"});
  assert.equal(result.tasks[0].result, "verified");
  assert.deepEqual(calls, ["system", "system"]);
});
