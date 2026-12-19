"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createDiscordGuildLookup}=require("../discord-guild-lookup");
const req=(sessionID="one",token="test-token")=>({sessionID,session:{discordAccessToken:token,user:{id:"user"}}});
const ok=guilds=>({ok:true,status:200,json:async()=>guilds});
test("one verified Discord list serves navigation reads, but writes recheck",async()=>{
  let calls=0,time=0;
  const lookup=createDiscordGuildLookup({now:()=>time,fetchImpl:async()=>ok([{id:String(++calls)}])});
  assert.equal((await lookup(req()))[0].id,"1");
  assert.equal((await lookup(req()))[0].id,"1");
  assert.equal((await lookup(req(),{fresh:true}))[0].id,"2");
  assert.equal((await lookup(req()))[0].id,"2");
  time=8001;
  assert.equal((await lookup(req()))[0].id,"3");
  assert.equal((await lookup(req("other")))[0].id,"4");
  assert.equal((await lookup(req("one","other-token")))[0].id,"5");
});
test("concurrent navigation is deduplicated",async()=>{
  let calls=0;
  const lookup=createDiscordGuildLookup({fetchImpl:async()=>{calls++;return ok([{id:"guild"}]);}});
  await Promise.all([lookup(req()),lookup(req()),lookup(req())]);
  assert.equal(calls,1);
});
test("429 preserves retry-after, clears stale verification after fresh request, and bounds further requests",async()=>{
  let calls=0,time=0;
  const lookup=createDiscordGuildLookup({now:()=>time,fetchImpl:async()=>++calls===2?{ok:false,status:429,headers:{get:()=> "2"}}:ok([])});
  await lookup(req());
  await assert.rejects(lookup(req(),{fresh:true}),e=>e.status===429&&e.retryAfter===2);
  await assert.rejects(lookup(req()),e=>e.status===429);
  assert.equal(calls,2);
  time=2001;
  await lookup(req());
  assert.equal(calls,3);
});
test("expired OAuth session never falls back to cached permission after fresh rejection",async()=>{
  let calls=0;
  const lookup=createDiscordGuildLookup({fetchImpl:async()=>++calls===1?ok([{id:"guild"}]):{ok:false,status:401}});
  await lookup(req());
  await assert.rejects(lookup(req(),{fresh:true}),e=>e.status===401);
  await assert.rejects(lookup(req()),e=>e.status===401);
});
