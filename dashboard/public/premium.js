"use strict";
let csrfToken="";
let selectedGuild="";
const $=id=>document.getElementById(id);
async function api(url,options={}){
  const headers={...(options.headers||{})};
  if(["POST","PATCH","PUT","DELETE"].includes((options.method||"GET").toUpperCase()))headers["x-csrf-token"]=csrfToken;
  const response=await fetch(url,{credentials:"same-origin",...options,headers});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"request_failed");
  return data;
}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function number(value){return new Intl.NumberFormat("tr-TR").format(Number(value||0));}
function show(id,visible){$(id).classList.toggle("hidden",!visible);}
async function boot(){
  const me=await api("/api/me");
  if(!me.authenticated){show("login",true);return;}
  if(me.isOwner){location.replace("/");return;}
  csrfToken=me.csrfToken;
  $("account").textContent=me.user.username;
  show("logout",true);
  show("premium-app",true);
  $("logout").addEventListener("click",async()=>{await api("/auth/logout",{method:"POST"});location.reload();});
  await loadGuilds();
}
async function loadGuilds(){
  const data=await api("/api/premium/guilds");
  const select=$("guild-select");
  select.innerHTML='<option value="">Sunucu seç…</option>'+data.guilds.map(g=>'<option value="'+escapeHtml(g.id)+'">'+escapeHtml(g.name)+(g.premium?" · Premium":" · Premium yok")+'</option>').join("");
  if(!data.guilds.length){select.innerHTML='<option value="">Yönetme yetkin olan sunucu bulunamadı</option>';return;}
  select.addEventListener("change",()=>loadGuild(select.value));
  const first=data.guilds.find(g=>g.premium)||data.guilds[0];
  select.value=first.id;
  await loadGuild(first.id);
}
async function loadGuild(id){
  selectedGuild=id;
  show("locked",false);show("guild-dashboard",false);
  const guild=Array.from($("guild-select").selectedOptions)[0];
  $("guild-badge").textContent=guild?.textContent||"Sunucu";
  try{
    const d=await api("/api/premium/guilds/"+encodeURIComponent(id));
    $("guild-badge").textContent=d.guild.tier==="premium_plus"?"PREMIUM PLUS":"PREMIUM";
    $("usage-messages").textContent=number(d.usage.messages);
    $("usage-tokens").textContent=number(d.usage.tokens);
    $("knowledge-approved").textContent=number(d.knowledge.approved);
    $("knowledge-pending").textContent=number(d.knowledge.pending);
    $("setting-enabled").checked=d.settings.enabled;
    $("setting-ticket").checked=d.settings.ticket_enabled;
    $("setting-staff").checked=d.settings.staff_assistant_enabled;
    $("setting-language").value=d.settings.language||"auto";
    show("guild-dashboard",true);
    await loadKnowledge();
  }catch(error){
    if(error.message==="premium_required"){show("locked",true);return;}
    if(error.message==="guild_manage_permission_required"||error.message==="guild_access_denied"){show("locked",true);$("locked").querySelector("p").textContent="Bu sunucuyu yönetme yetkin doğrulanamadı. Discord sunucu izinlerini kontrol et.";return;}
    $("locked").querySelector("p").textContent="Sunucu bilgileri yüklenemedi. Sayfayı yenileyip tekrar dene.";
    show("locked",true);
  }
}
$("save-settings").addEventListener("click",async()=>{
  const button=$("save-settings");button.disabled=true;
  const body={enabled:$("setting-enabled").checked,ticket_enabled:$("setting-ticket").checked,staff_assistant_enabled:$("setting-staff").checked,language:$("setting-language").value};
  try{await api("/api/premium/guilds/"+encodeURIComponent(selectedGuild)+"/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});$("settings-message").textContent="Ayarlar kaydedildi.";}
  catch(error){$("settings-message").textContent="Kaydedilemedi: "+error.message;}
  finally{button.disabled=false;}
});
async function loadKnowledge(){
  const data=await api("/api/premium/guilds/"+encodeURIComponent(selectedGuild)+"/knowledge");
  $("knowledge-list").innerHTML=data.documents.length?data.documents.map(doc=>'<article class="knowledge-item"><div><b>'+escapeHtml(doc.title)+'</b><span class="tag">'+escapeHtml(doc.status)+'</span></div><p>'+escapeHtml(doc.content.slice(0,320))+'</p><small>'+new Date(doc.created_at).toLocaleString("tr-TR")+'</small></article>').join(""):'<p class="muted">Henüz sunucuya özel bilgi eklenmemiş.</p>';
}
$("knowledge-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=event.submitter;button.disabled=true;
  try{
    await api("/api/premium/guilds/"+encodeURIComponent(selectedGuild)+"/knowledge",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:$("knowledge-title").value,content:$("knowledge-content").value})});
    $("knowledge-title").value="";$("knowledge-content").value="";
    $("knowledge-message").textContent="Belge incelemeye gönderildi. Onaylanana kadar AI kullanmaz.";
    await loadKnowledge();
  }catch(error){$("knowledge-message").textContent="Gönderilemedi: "+error.message;}
  finally{button.disabled=false;}
});
boot().catch(()=>show("login",true));
