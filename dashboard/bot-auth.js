"use strict";
const crypto=require("node:crypto");

function readBotTokens(env=process.env){
  try{
    const parsed=JSON.parse(env.DASHBOARD_BOT_TOKENS||"{}");
    return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed:{};
  }catch{return {};}
}
function safeTokenEqual(a,b){
  const left=Buffer.from(String(a||""));
  const right=Buffer.from(String(b||""));
  return left.length>0&&left.length===right.length&&crypto.timingSafeEqual(left,right);
}
function isAuthorizedBot(botId,authorization,env=process.env){
  const expected=readBotTokens(env)[botId];
  const supplied=String(authorization||"").replace(/^Bearer\s+/i,"");
  return typeof expected==="string"&&safeTokenEqual(supplied,expected);
}
module.exports={readBotTokens,safeTokenEqual,isAuthorizedBot};
