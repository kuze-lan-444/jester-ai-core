"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const code=fs.readFileSync(path.join(__dirname,"../public/premium.js"),"utf8").replace(/boot\(\)\.catch\(\(\)=>show\("login",true\)\);/,"");
function setup(error, data){
 const nodes=new Map();
 const elem=id=>{if(!nodes.has(id))nodes.set(id,{children:[],append(...values){this.children.push(...values);},classList:{toggle(_name,hidden){this.hidden=hidden;}},addEventListener(){},selectedOptions:[{textContent:"Jester · Premium"}],querySelector:tag=>elem(id+"-"+tag)});return nodes.get(id);};
 const context={document:{getElementById:elem,createElement:()=>({children:[],append(...values){this.children.push(...values);}})},fetch:async url=>({ok:!error&&!url.endsWith("/knowledge"),status:error?429:500,json:async()=>error?{error,retryAfter:2}:data}),Intl,Date,encodeURIComponent};
 vm.createContext(context);vm.runInContext(code,context);
 return {elem,load:()=>vm.runInContext('loadGuild("guild")',context)};
}
test("failed Discord recheck no longer labels active Premium as missing",async()=>{
 const f=setup("discord_rate_limited");
 await f.load();
 assert.match(f.elem("locked-h2").textContent,/Discord/);
 assert.equal(f.elem("locked").classList.hidden,false);
});
test("unavailable optional knowledge does not hide working settings",async()=>{
 const f=setup(null,{guild:{tier:"premium"},settings:{enabled:true,ticket_enabled:true,staff_assistant_enabled:true,language:"tr"},usage:null,knowledge:null});
 await f.load();
 assert.equal(f.elem("guild-dashboard").classList.hidden,false);
 assert.equal(f.elem("locked").classList.hidden,true);
 assert.equal(f.elem("setting-staff").checked,true);
 assert.equal(f.elem("usage-messages").textContent,"—");
 assert.match(f.elem("knowledge-list").textContent,/yüklenemedi/);
});

test("monthly model split shows legacy totals and keeps labels as plain text",async()=>{
 const f=setup(null,{guild:{tier:"premium"},settings:{enabled:true,language:"tr"},usage:{
   messages:2,input:14,output:7,tokens:21,
   models:[{provider:"groq",model:"<example>",input:10,output:5},{input:4,output:2}]
 }});
 await f.load();
 assert.equal(f.elem("usage-split").textContent,"14 giriş · 7 çıkış");
 const rows=f.elem("usage-models").children;
 assert.equal(rows.length,2);
 assert.equal(rows[0].children[0].textContent,"groq / <example>");
 assert.equal(rows[1].children[0].textContent,"Model bilinmiyor");
 assert.match(rows[1].children[1],/6 toplam/);
});
