"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {createControlPlaneClient}=require("../src/control-plane/client");

test("control client posts heartbeat and applies latest central config",async()=>{
 const originalFetch=global.fetch;
 const calls=[];
 global.fetch=async(url,options)=>{
  calls.push({url:String(url),method:options.method,body:options.body});
  const data=String(url).endsWith("/config")
   ? {botId:"moderation",aiEnabled:false,agents:{coding:false},providerRoutes:{reasoning:["groq"]}}
   : {ok:true};
  return new Response(JSON.stringify(data),{status:200,headers:{"Content-Type":"application/json"}});
 };
 let applied=null;
 const client=createControlPlaneClient({
  botId:"moderation",baseUrl:"https://control.example",token:"test-token",intervalMs:60000,
  getMetadata:()=>({guildCount:3}),onConfig:async value=>{applied=value;}
 });
 try{
  assert.equal(client.start(),true);
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(calls.length,2);
  assert.match(calls[0].url,/internal\/moderation\/heartbeat$/);
  assert.match(calls[1].url,/internal\/moderation\/config$/);
  assert.equal(client.isAiEnabled(),false);
  assert.equal(client.isAgentEnabled("coding"),false);
  assert.deepEqual(applied.providerRoutes.reasoning,["groq"]);
 }finally{
  client.stop();
  global.fetch=originalFetch;
 }
});
