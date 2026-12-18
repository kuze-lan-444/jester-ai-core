"use strict";
const ALLOWED_EXTENSIONS=new Set([".md",".mdx",".txt",".json",".js",".cjs",".mjs",".ts"]);
const BLOCKED_PARTS=new Set([".git","node_modules","dist","build","coverage","uploads","data","secrets"]);
const SECRET_PATTERNS=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\b(?:api[_-]?key|client[_-]?secret|password|passwd|token)\s*[:=]\s*["']?[^\s"']{8,}/i,/\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,})\b/];
function isSafeRepositoryPath(path) {
 if(typeof path!=="string"||!path||path.length>240||path.startsWith("/")||path.includes("\\")||path.split("/").some(p=>!p||p==="."||p===".."||BLOCKED_PARTS.has(p.toLowerCase()))) return false;
 const name=path.split("/").at(-1);
 if(name.startsWith(".env")||name==="secrets.json"||name.endsWith(".lock")) return false;
 const ext=name.includes(".")?"."+name.split(".").at(-1).toLowerCase():"";
 return ALLOWED_EXTENSIONS.has(ext);
}
function sanitizeRepositoryDocument({path,content,maxBytes=120000}) {
 if(!isSafeRepositoryPath(path)){const e=new Error("Repository dosyası allowlist dışında.");e.code="knowledge_path_rejected";throw e;}
 if(typeof content!=="string"||Buffer.byteLength(content,"utf8")>maxBytes){const e=new Error("Dosya metni geçersiz veya boyut sınırını aşıyor.");e.code="knowledge_document_too_large";throw e;}
 if(SECRET_PATTERNS.some(p=>p.test(content))){const e=new Error("Gizli bilgi olasılığı nedeniyle dosya alınmadı.");e.code="knowledge_sensitive_content_rejected";throw e;}
 return {path,content,source:"github",status:"pending_review"};
}
function createKnowledgeEngine(adapter) {
 for(const m of ["upsertPending","searchApproved","setStatus","listPending"]) if(!adapter||typeof adapter[m]!=="function") throw new TypeError("Knowledge adapter "+m+"() gerekli.");
 return {
  async ingestRepositoryFiles({repository,files,fetchFile}) {
   if(typeof repository!=="string"||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error("Repository owner/name biçiminde olmalı.");
   if(!Array.isArray(files)||files.length>100) throw new Error("En fazla 100 dosya tek seferde taranabilir.");
   if(typeof fetchFile!=="function") throw new TypeError("fetchFile adapter gerekli.");
   const results=[];
   for(const path of [...new Set(files)]) {
    if(!isSafeRepositoryPath(path)){results.push({path,status:"skipped",reason:"path_not_allowlisted"});continue;}
    try {const raw=await fetchFile({repository,path});const doc=sanitizeRepositoryDocument({path,content:raw});const saved=await adapter.upsertPending({...doc,repository,title:path,scope:"bot",scopeId:repository,metadata:{trust:"untrusted_repository_content",requiresApproval:true}});results.push({path,status:"pending_review",id:saved&&saved.id});}
    catch(error){results.push({path,status:"skipped",reason:error.code||"fetch_or_validation_failed"});}
   }
   return results;
  },
  search(query){return adapter.searchApproved({...query,limit:Math.min(Math.max(Number(query.limit)||10,1),50)});},
  approve(id,reviewerId){if(typeof reviewerId!=="string"||!reviewerId.trim())throw new Error("Onaylayan kullanıcı kimliği gerekli.");return adapter.setStatus({id,status:"approved",reviewerId});},
  reject(id,reviewerId){if(typeof reviewerId!=="string"||!reviewerId.trim())throw new Error("Reddeden kullanıcı kimliği gerekli.");return adapter.setStatus({id,status:"rejected",reviewerId});},
  listPending(query={}){return adapter.listPending(query);}
 };
}
module.exports={ALLOWED_EXTENSIONS:[...ALLOWED_EXTENSIONS],isSafeRepositoryPath,sanitizeRepositoryDocument,createKnowledgeEngine};
