"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {loadPremiumData,savePremiumSettings,settingsError}=require("../premium-guild-data");
test("existing settings load even when optional metrics fail without rewriting guild",async()=>{
  const queries=[],errors=[],settings={enabled:true,staff_assistant_enabled:false};
  const pool={query:async sql=>{queries.push(sql);if(sql.includes("ai_guild_settings"))return {rows:[settings]};throw Object.assign(new Error("unavailable"),{code:"42P01"});}};
  const result=await loadPremiumData(pool,"guild",part=>errors.push(part));
  assert.equal(result.settings,settings);
  assert.equal(result.usage,null);
  assert.equal(result.knowledge,null);
  assert.deepEqual(errors.sort(),["knowledge","usage"]);
  assert.ok(!queries.some(q=>q.startsWith("INSERT")));
});
test("settings and audit commit atomically; audit error rolls back",async()=>{
  for(const fail of [false,true]){
    const calls=[],client={query:async sql=>{calls.push(sql);if(sql.includes("UPDATE"))return {rows:[{staff_assistant_enabled:true}]};if(fail&&sql.includes("INSERT"))throw Error("audit unavailable");return {rows:[]};},release(){calls.push("RELEASE");}};
    const pending=savePremiumSettings({connect:async()=>client},"guild","actor",{staff_assistant_enabled:true});
    if(fail){await assert.rejects(pending);assert.ok(calls.includes("ROLLBACK"));assert.ok(!calls.includes("COMMIT"));}
    else{assert.equal((await pending).staff_assistant_enabled,true);assert.ok(calls.includes("COMMIT"));}
    assert.equal(calls.at(-1),"RELEASE");
  }
});
test("schema and database permission errors are separately classified",()=>{
 assert.equal(settingsError({code:"42P01"}),"ai_schema_unavailable");
 assert.equal(settingsError({code:"42501"}),"ai_database_permission_denied");
});
