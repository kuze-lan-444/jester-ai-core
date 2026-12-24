let csrfToken="";
async function request(url, options={}){const headers={...(options.headers||{})};if(["POST","PATCH","PUT","DELETE"].includes((options.method||"GET").toUpperCase()))headers["x-csrf-token"]=csrfToken;const r=await fetch(url,{credentials:"same-origin",...options,headers});if(!r.ok){const e=await r.json().catch(()=>({}));throw Object.assign(new Error(e.error||"request_failed"),{providerStatus:e.providerStatus,status:r.status})}return r.status===204?null:r.json()}
function number(v){return new Intl.NumberFormat("tr-TR").format(Number(v||0))}
async function boot(){const me=await request("/api/me");const login=document.querySelector("#login"),dash=document.querySelector("#dashboard"),account=document.querySelector("#account");if(!me.authenticated){login.classList.remove("hidden");return}if(!me.isOwner){location.replace("/premium");return}csrfToken=me.csrfToken;dash.classList.remove("hidden");account.textContent=me.user.username+" · Owner";await refresh();await Promise.all([loadAgents(),loadBots(),loadKnowledge(),loadGuilds(),loadAudit(),loadModelRouting(),loadEntitlements()]);document.querySelector("#entitlement-form").addEventListener("submit",saveEntitlement);document.querySelector("#logout").addEventListener("click",async()=>{try{await request("/auth/logout",{method:"POST"});location.reload()}catch(e){alert("Çıkış yapılamadı.")}})}
async function refresh(){const d=await request("/api/overview");document.querySelector("#requests").textContent=number(d.usage.requests);document.querySelector("#tokens").textContent=number(Number(d.usage.input_tokens)+Number(d.usage.output_tokens));document.querySelector("#guilds").textContent=number(d.guilds.total);document.querySelector("#guilds-sub").textContent=number(d.guilds.enabled)+" etkin / toplam";document.querySelector("#knowledge").textContent=number(d.knowledge.approved);document.querySelector("#knowledge-sub").textContent=number(d.knowledge.total)+" belge";document.querySelector("#audit").textContent=number(d.auditedActionsLast7Days)+" denetim kaydı · son 7 gün";document.querySelector("#providers").innerHTML=d.providers.map(p=>'<article class="panel provider"><div><b>'+p.name[0].toUpperCase()+p.name.slice(1)+'</b><div class="status '+(p.configured?'on':'')+'">'+(p.configured?'Yapılandırılmış':'Yapılandırılmamış')+'</div></div><button class="secondary" data-provider="'+p.name+'" '+(!p.configured?'disabled':'')+'>Bağlantıyı test et</button></article>').join("");document.querySelectorAll("[data-provider]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;b.textContent="Test ediliyor…";try{const x=await request("/api/providers/"+b.dataset.provider+"/test",{method:"POST"});b.textContent=(x.latencyMs>=7000?"Yavaş":"Başarılı")+" · "+x.latencyMs+" ms"}catch(e){b.textContent=providerFailure(e)}finally{b.disabled=false}}))}
async function loadAgents(){const d=await request("/api/agents");document.querySelector("#agents").innerHTML=d.agents.map(a=>'<article class="panel"><div class="panel-head"><b>'+a.agent_id+'</b><label class="switch"><input type="checkbox" data-agent="'+a.agent_id+'" '+(a.enabled?'checked':'')+'> Etkin</label></div><p class="muted">'+a.description+'</p><small>'+a.capabilities.join(" · ")+'</small></article>').join("");document.querySelectorAll("[data-agent]").forEach(x=>x.addEventListener("change",async()=>{x.disabled=true;try{await request("/api/agents/"+x.dataset.agent,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled:x.checked})})}catch(e){x.checked=!x.checked;alert("Agent ayarı kaydedilemedi.")}finally{x.disabled=false}}))}
let botsPending;
function loadBots(){
  if(!botsPending)botsPending=fetchBots().finally(()=>{botsPending=null});
  return botsPending;
}
async function fetchBots(){const d=await request("/api/bots");document.querySelector("#bots").innerHTML=d.bots.map(b=>'<article class="panel"><div class="panel-head"><b>'+escapeHtml(b.display_name)+'</b><label class="switch"><input type="checkbox" data-bot="'+b.bot_id+'" '+(b.ai_enabled?'checked':'')+'> AI erişimi</label></div><p class="muted">'+escapeHtml(b.repository||"Repo tanımlanmamış")+'</p><small>Durum: '+escapeHtml(b.last_status)+' · Son sinyal: '+(b.last_seen_at?new Date(b.last_seen_at).toLocaleString("tr-TR"):"Henüz bağlanmadı")+'</small></article>').join("");document.querySelectorAll("[data-bot]").forEach(x=>x.addEventListener("change",async()=>{x.disabled=true;try{await request("/api/bots/"+x.dataset.bot,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({aiEnabled:x.checked})})}catch(e){x.checked=!x.checked;alert("Bot ayarı kaydedilemedi.")}finally{x.disabled=false}}))}
async function loadKnowledge(){const d=await request("/api/knowledge?status=pending");const el=document.querySelector("#knowledge");el.innerHTML=d.documents.length?d.documents.map(k=>'<article class="panel"><div class="panel-head"><b>'+escapeHtml(k.title)+'</b><small>'+k.scope_type+' / '+k.scope_id+'</small></div><p class="muted">'+escapeHtml(k.content.slice(0,360))+'</p><div class="actions"><button class="secondary" data-review="'+k.id+'" data-status="approved">Onayla</button><button class="secondary" data-review="'+k.id+'" data-status="rejected">Reddet</button></div></article>').join(""):'<article class="panel muted">Bekleyen belge yok.</article>';document.querySelectorAll("[data-review]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;try{await request("/api/knowledge/"+b.dataset.review,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:b.dataset.status})});await loadKnowledge();await refresh()}catch(e){b.disabled=false;alert("İşlem kaydedilemedi.")}}))}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
document.querySelector("#refresh").addEventListener("click",()=>refresh().catch(()=>alert("Veriler alınamadı.")));
boot().catch(()=>{document.querySelector("#login").classList.remove("hidden")});
function pollBots(){
  if(!document.hidden&&!document.querySelector("#dashboard").classList.contains("hidden"))loadBots().catch(()=>{});
}
document.addEventListener("visibilitychange",pollBots);
setInterval(pollBots,60000);
async function loadGuilds(){const d=await request("/api/guilds");const el=document.querySelector("#guild-settings");el.innerHTML=d.guilds.length?d.guilds.map(g=>'<article class="panel"><div class="panel-head"><b>Sunucu '+escapeHtml(g.guild_id)+'</b><label class="switch"><input type="checkbox" data-guild="'+escapeHtml(g.guild_id)+'" '+(g.enabled?'checked':'')+'> AI etkin</label></div><div class="settings-row"><label>Ticket AI <input type="checkbox" data-guild-flag="ticket_enabled" data-id="'+escapeHtml(g.guild_id)+'" '+(g.ticket_enabled?'checked':'')+'></label><label>Yetkili asistanı <input type="checkbox" data-guild-flag="staff_assistant_enabled" data-id="'+escapeHtml(g.guild_id)+'" '+(g.staff_assistant_enabled?'checked':'')+'></label><label>Aylık mesaj limiti <input type="number" min="0" max="100000" data-guild-limit="monthly_message_limit" data-id="'+escapeHtml(g.guild_id)+'" value="'+Number(g.monthly_message_limit)+'"></label><button class="secondary" data-save-guild="'+escapeHtml(g.guild_id)+'">Kaydet</button></div><small class="muted">Dil: '+escapeHtml(g.language)+' · Son güncelleme: '+new Date(g.updated_at).toLocaleString("tr-TR")+'</small></article>').join(""):'<article class="panel muted">Henüz AI ayarı oluşturulmuş sunucu yok. Sunucular ilk AI etkinleştirme akışıyla burada görünecek.</article>';
document.querySelectorAll("[data-guild]").forEach(x=>x.addEventListener("change",async()=>{try{await request("/api/guilds/"+x.dataset.guild,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled:x.checked})})}catch(e){x.checked=!x.checked;alert("Sunucu ayarı kaydedilemedi.")}}));
document.querySelectorAll("[data-save-guild]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.saveGuild;const ticket=document.querySelector('[data-guild-flag="ticket_enabled"][data-id="'+id+'"]').checked;const staff=document.querySelector('[data-guild-flag="staff_assistant_enabled"][data-id="'+id+'"]').checked;const limit=Number(document.querySelector('[data-guild-limit][data-id="'+id+'"]').value);if(!Number.isInteger(limit)||limit<0||limit>100000){alert("Mesaj limiti 0–100000 arasında tam sayı olmalı.");return}b.disabled=true;try{await request("/api/guilds/"+id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket_enabled:ticket,staff_assistant_enabled:staff,monthly_message_limit:limit})});b.textContent="Kaydedildi"}catch(e){alert("Sunucu ayarları kaydedilemedi.")}finally{b.disabled=false}}))}
async function loadAudit(){const d=await request("/api/audit");document.querySelector("#audit-events").innerHTML=d.events.length?d.events.slice(0,12).map(e=>'<article class="panel audit-row"><div><b>'+escapeHtml(e.action)+'</b><small class="muted"> · '+escapeHtml(e.guild_id)+'</small></div><small>'+new Date(e.created_at).toLocaleString("tr-TR")+'</small></article>').join(""):'<article class="panel muted">Henüz denetim kaydı bulunmuyor.</article>'}

async function loadModelRouting(){
 const d=await request("/api/models");
 const el=document.querySelector("#model-routing");
 const kinds=["reasoning","fast","coding"];
 el.innerHTML=kinds.map(k=>'<label class="route-row"><span>'+k+'</span><select data-route="'+k+'">'+["gemini","groq","ollama"].map(p=>'<option value="'+p+'" '+(d.routes[k]?.[0]===p?'selected':'')+'>'+p+'</option>').join("")+'</select><small class="muted">Yedek sırası: '+(d.routes[k]||[]).slice(1).join(" → ")+'</small></label>').join("")+'<button id="save-routes" class="secondary">Yönlendirmeyi kaydet</button>';
 document.querySelector("#save-routes").addEventListener("click",async()=>{
  const routes={};
  for(const k of kinds){const first=document.querySelector('[data-route="'+k+'"]').value;const old=d.routes[k]||[];routes[k]=[first,...old.filter(p=>p!==first)];}
  try{await request("/api/models",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({routes})});alert("Model yönlendirmesi kaydedildi. Botlar en geç 30 saniye içinde alır.");}
  catch(e){alert("Model yönlendirmesi kaydedilemedi.");}
 });
}

async function loadEntitlements(){
 const d=await request("/api/entitlements");
 document.querySelector("#entitlements").innerHTML=d.entitlements.length?d.entitlements.map(e=>'<article class="panel audit-row"><div><b>'+escapeHtml(e.guild_id)+'</b><small class="muted"> · '+escapeHtml(e.tier)+' · '+(e.active?'Aktif':'Pasif')+'</small></div><small>'+(e.valid_until?new Date(e.valid_until).toLocaleDateString("tr-TR"):"Süresiz")+'</small></article>').join(""):'<article class="panel muted">Henüz Premium erişimi tanımlanmamış.</article>';
}
async function saveEntitlement(event){
 event.preventDefault();
 const guildId=document.querySelector("#entitlement-guild").value.trim();
 const tier=document.querySelector("#entitlement-tier").value;
 const active=document.querySelector("#entitlement-active").checked;
 const validUntil=document.querySelector("#entitlement-expiry").value||null;
 const button=document.querySelector("#entitlement-save");button.disabled=true;
 try{
  await request("/api/entitlements/"+encodeURIComponent(guildId),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({tier,active,validUntil})});
  document.querySelector("#entitlement-message").textContent="Premium erişimi güncellendi.";
  await loadEntitlements();
 }catch(error){document.querySelector("#entitlement-message").textContent="Kaydedilemedi: "+error.message;}
 finally{button.disabled=false;}
}

function providerFailure(error){
  if(error.status===429)return "Test sınırı doldu";
  const status=error.providerStatus;
  if(status===401||status===403)return "Yetki hatası · "+status;
  if(status===404)return "Model veya adres bulunamadı · 404";
  if(status===429)return "Kota veya hız sınırı · 429";
  if(status)return "Sağlayıcı hatası · "+status;
  return ({
    provider_timeout:"Zaman aşımı",
    invalid_provider_response:"Geçersiz yanıt",
    empty_provider_response:"Boş yanıt",
    connection_failed:"Bağlantı kurulamadı",
    provider_not_configured:"Ayarlar eksik"
  })[error.message]||"Test başarısız";
}
