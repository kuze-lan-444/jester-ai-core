"use strict";
let csrfToken="";
let selectedGuild="";
const $=id=>document.getElementById(id);
async function api(url,options={}){
  const headers={...(options.headers||{})};
  if(["POST","PATCH","PUT","DELETE"].includes((options.method||"GET").toUpperCase()))headers["x-csrf-token"]=csrfToken;
  const response=await fetch(url,{credentials:"same-origin",...options,headers});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(data.error||"request_failed"),{status:response.status,retryAfter:data.retryAfter});
  return data;
}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderTokens(usage){
  const split=(row)=>number(row.input)+" giriş · "+number(row.output)+" çıkış";
  $("usage-split").textContent=usage?split(usage):"";
  const list=$("usage-models");
  list.replaceChildren();
  if(!usage?.models?.length){
    list.textContent=usage?"Bu ay model bazında token kaydı yok.":"Kullanım bilgisi alınamadı.";
    return;
  }
  for(const row of usage.models){
    const line=document.createElement("p");
    const label=document.createElement("strong");
    label.textContent=[row.provider,row.model||"Model bilinmiyor"].filter(Boolean).join(" / ");
    line.append(label," · "+split(row)+" · "+number(Number(row.input)+Number(row.output))+" toplam");
    list.append(line);
  }
}
function number(value){return value==null?"—":new Intl.NumberFormat("tr-TR").format(Number(value));}
function errorMessage(error){
  switch(error.message){
    case "premium_required": return ["Premium erişimi gerekli","Bu sunucuda aktif Premium AI erişimi bulunmuyor."];
    case "guild_manage_permission_required": case "guild_access_denied": return ["Sunucu yönetim izni gerekli","Discord sunucu yönetim iznini kontrol et."];
    case "discord_session_expired": case "unauthorized": return ["Oturumun sona erdi","Çıkış yapıp Discord hesabınla tekrar giriş yap."];
    case "discord_rate_limited": return ["Discord geçici olarak meşgul","Discord çok sayıda istek aldı. "+(error.retryAfter||3)+" saniye sonra tekrar dene."];
    case "guild_authorization_unavailable": case "guild_list_unavailable": return ["Discord doğrulaması yapılamadı","Premium durumun değişmedi. Biraz sonra tekrar dene."];
    case "ai_schema_unavailable": return ["AI veritabanı hazır değil","Dashboard ve Moderation servisinin aynı AI veritabanını kullandığını kontrol et."];
    case "ai_database_permission_denied": return ["Veritabanı erişim hatası","Dashboard AI veritabanına erişemiyor. Servis yapılandırmasını kontrol et."];
    case "guild_settings_unavailable": return ["AI ayarları yüklenemedi","Sunucu ayarları şu anda okunamıyor. Biraz sonra tekrar dene."];
    case "csrf_failed": return ["Oturum doğrulanamadı","Sayfayı yenileyip tekrar dene."];
    default: return ["Sunucu bilgileri yüklenemedi","Biraz sonra tekrar dene."];
  }
}
function showGuildError(error){
  const [title,description]=errorMessage(error);
  $("locked").querySelector("h2").textContent=title;
  $("locked").querySelector("p").textContent=description;
  show("locked",true);
}
function show(id,visible){$(id).classList.toggle("hidden",!visible);}
async function boot(){
  const me=await api("/api/me");
  if(!me.authenticated){show("login",true);return;}
  csrfToken=me.csrfToken;
  $("account").textContent=me.user.username;
  show("logout",true);
  show("owner-console",me.isOwner===true);
  show("premium-app",true);
  $("logout").addEventListener("click",async()=>{await api("/auth/logout",{method:"POST"});location.reload();});
  try{await loadGuilds();}catch(error){showGuildError(error);}
}
async function loadGuilds(){
  const data=await api("/api/premium/guilds");
  const select=$("guild-select");
  select.innerHTML='<option value="">Sunucu seç…</option>'+data.guilds.map(g=>'<option value="'+escapeHtml(g.id)+'">'+escapeHtml(g.name)+(g.premium?" · Premium":" · Premium yok")+'</option>').join("");
  if(!data.guilds.length){select.innerHTML='<option value="">Yönetme yetkin olan sunucu bulunamadı</option>';return;}
  select.onchange=()=>loadGuild(select.value);
  const first=data.guilds.find(g=>g.premium)||data.guilds[0];
  select.value=first.id;
  await loadGuild(first.id);
}
async function loadGuild(id){
  selectedGuild=id;
  show("locked",false);show("guild-dashboard",false);
  if(!id)return;
  $("knowledge-list").textContent="Bilgi merkezi yükleniyor…";
  const guild=Array.from($("guild-select").selectedOptions)[0];
  $("guild-badge").textContent=guild?.textContent||"Sunucu";
  try{
    const d=await api("/api/premium/guilds/"+encodeURIComponent(id));
    if(selectedGuild!==id)return;
    $("guild-badge").textContent=d.guild.tier==="premium_plus"?"PREMIUM PLUS":"PREMIUM";
    $("usage-messages").textContent=number(d.usage?.messages);
    renderTokens(d.usage);
    $("usage-tokens").textContent=number(d.usage?.tokens);
    $("knowledge-approved").textContent=number(d.knowledge?.approved);
    $("knowledge-pending").textContent=number(d.knowledge?.pending);
    $("setting-enabled").checked=d.settings.enabled;
    $("setting-ticket").checked=d.settings.ticket_enabled;
    $("setting-staff").checked=d.settings.staff_assistant_enabled;
    $("setting-guardian").checked=d.settings.guardian_enabled===true;
    $("setting-guardian-timeout").checked=d.settings.guardian_auto_timeout===true;
    $("setting-language").value=d.settings.language||"auto";
    $("settings-message").textContent="";
    show("guild-dashboard",true);
  }catch(error){
    if(selectedGuild===id)showGuildError(error);
    return;
  }
  await loadKnowledge(id).catch(error=>{
    if(selectedGuild===id)$("knowledge-list").textContent="Bilgi merkezi yüklenemedi. "+errorMessage(error)[1];
  });
}
$("retry-guild").addEventListener("click",async()=>{
  const button=$("retry-guild");button.disabled=true;
  try{if(selectedGuild)await loadGuild(selectedGuild);else await loadGuilds();}
  catch(error){showGuildError(error);}
  finally{button.disabled=false;}
});
$("save-settings").addEventListener("click",async()=>{
  const button=$("save-settings"),id=selectedGuild;if(!id)return;button.disabled=true;
  const body={enabled:$("setting-enabled").checked,ticket_enabled:$("setting-ticket").checked,staff_assistant_enabled:$("setting-staff").checked,guardian_enabled:$("setting-guardian").checked,guardian_auto_timeout:$("setting-guardian-timeout").checked,language:$("setting-language").value};
  try{await api("/api/premium/guilds/"+encodeURIComponent(id)+"/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(selectedGuild===id)$("settings-message").textContent="Ayarlar kaydedildi.";}
  catch(error){if(selectedGuild===id)$("settings-message").textContent="Kaydedilemedi: "+errorMessage(error)[1];}
  finally{button.disabled=false;}
});
async function loadKnowledge(id=selectedGuild){
  const data=await api("/api/premium/guilds/"+encodeURIComponent(id)+"/knowledge");
  if(selectedGuild!==id)return;
  $("knowledge-list").innerHTML=data.documents.length?data.documents.map(doc=>'<article class="knowledge-item"><div><b>'+escapeHtml(doc.title)+'</b><span class="tag">'+escapeHtml(doc.status)+'</span></div><p>'+escapeHtml(doc.content.slice(0,320))+'</p><small>'+new Date(doc.created_at).toLocaleString("tr-TR")+'</small></article>').join(""):'<p class="muted">Henüz sunucuya özel bilgi eklenmemiş.</p>';
}
$("knowledge-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const id=selectedGuild;if(!id)return;
  const button=event.submitter;button.disabled=true;
  try{
    await api("/api/premium/guilds/"+encodeURIComponent(id)+"/knowledge",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:$("knowledge-title").value,content:$("knowledge-content").value})});
    if(selectedGuild!==id)return;
    $("knowledge-title").value="";$("knowledge-content").value="";
    $("knowledge-message").textContent="Belge incelemeye gönderildi. Onaylanana kadar AI kullanmaz.";
    await loadKnowledge(id);
  }catch(error){if(selectedGuild===id)$("knowledge-message").textContent="Gönderilemedi: "+errorMessage(error)[1];}
  finally{button.disabled=false;}
});
boot().catch(()=>show("login",true));
