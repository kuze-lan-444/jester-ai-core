"use strict";
const SCOPES = new Set(["user","project","bot","guild","global"]);
const TYPES = new Set(["fact","preference","decision","task"]);
const SECRET_PATTERNS = [/\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd)\s*[:=]\s*\S+/i,/\b(?:ghp|github_pat|sk-)[A-Za-z0-9_-]{12,}/i,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/];
function validateMemory(input) {
 if (!input || typeof input!=="object") throw new TypeError("Memory kaydı gerekli.");
 if (!SCOPES.has(input.scope)) throw new Error("Geçersiz memory scope.");
 if (!TYPES.has(input.type)) throw new Error("Geçersiz memory type.");
 if (typeof input.content!=="string" || !input.content.trim() || input.content.length>4000) throw new Error("Memory içeriği 1-4000 karakter olmalı.");
 if (SECRET_PATTERNS.some(p=>p.test(input.content))) { const e=new Error("Gizli bilgi memory içine kaydedilemez."); e.code="sensitive_memory_rejected"; throw e; }
 if (input.scope!=="global" && (typeof input.scopeId!=="string" || !input.scopeId.trim())) throw new Error("Bu scope için scopeId gerekli.");
 return {scope:input.scope,scopeId:input.scope==="global"?null:input.scopeId,type:input.type,content:input.content.trim(),metadata:input.metadata&&typeof input.metadata==="object"?input.metadata:{},source:typeof input.source==="string"?input.source.slice(0,120):"explicit-user-request"};
}
function createMemoryStore(adapter) {
 for (const m of ["insert","find","list","delete"]) if (!adapter || typeof adapter[m]!=="function") throw new TypeError("Memory adapter "+m+"() gerekli.");
 return {
  async remember(input,{explicitlyRequested=false}={}) { if(explicitlyRequested!==true){const e=new Error("Kalıcı memory için açık kullanıcı isteği gerekli.");e.code="explicit_consent_required";throw e;} return adapter.insert({...validateMemory(input),status:"active"}); },
  async recall(q) { if(!q||!SCOPES.has(q.scope)) throw new Error("Geçerli scope gerekli."); return adapter.find({scope:q.scope,scopeId:q.scope==="global"?null:q.scopeId,query:String(q.query||"").slice(0,300),limit:Math.min(Math.max(Number(q.limit)||10,1),50)}); },
  async list(q) { if(!q||!SCOPES.has(q.scope)) throw new Error("Geçerli scope gerekli."); return adapter.list({scope:q.scope,scopeId:q.scope==="global"?null:q.scopeId,limit:Math.min(Math.max(Number(q.limit)||50,1),100)}); },
  async forget(id) { if(typeof id!=="string"||!id.trim()) throw new TypeError("Memory id gerekli."); return adapter.delete(id); }
 };
}
module.exports={SCOPES:[...SCOPES],TYPES:[...TYPES],validateMemory,createMemoryStore};
