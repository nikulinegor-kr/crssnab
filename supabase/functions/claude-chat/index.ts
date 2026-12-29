import { foldChatHistory } from "../_shared/chatHistory.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { generalAiOrganization } from "../_shared/generalAiAccess.ts";
import { materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { intelligenceClaude, IntelligenceGatewayError, intelligenceProfile } from "../_shared/intelligenceGateway.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
import { routeIntelligence } from "../_shared/intelligenceRouting.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { assistantProvider, callAssistantModel } from "../_shared/claude.ts";
Deno.serve(async req=>{
 const json=(error:string,status:number)=>new Response(JSON.stringify({error}),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json("Метод не поддерживается",405);
 try {
 const { db,userId,url }=await materialUserClient(req);
 const body=await req.json().catch(()=>null);
 const parsed=z.object({organizationId:z.string().uuid().optional(),messages:z.array(z.object({role:z.enum(["user","assistant"]),content:z.string().max(10000)})).min(1).max(30)}).safeParse(body);
 if(!parsed.success)return json("Проверьте вопрос",400);
 const messages=foldChatHistory(parsed.data.messages);if(!messages)return json("Проверьте вопрос",400);
 const org=await generalAiOrganization(db,userId,parsed.data.organizationId);
 if(Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED")==="true"){
   const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!serviceKey)return json("Шлюз AI недоступен",503);
   const domain=routeIntelligence("chat",parsed.data.messages.at(-1)?.content??"");
   const reply=await intelligenceClaude({ledger:createClient(url,serviceKey),organizationId:org,userId,domain,
     profile:intelligenceProfile(domain,"chat"),providers:intelligenceProviders(name=>Deno.env.get(name)),
     body:{system:"Отвечай по-русски. Не выдумывай данные CRM.",messages}});
   const text=reply.content.filter((b:any)=>b.type==="text").map((b:any)=>b.text).join("\n");
   return new Response(`data: ${JSON.stringify({choices:[{delta:{content:text},index:0}]})}\n\ndata: [DONE]\n\n`,{headers:{...corsHeaders,"Content-Type":"text/event-stream"}});
 }
 const target=assistantProvider(name=>Deno.env.get(name));if(!target)return json("AI ожидает настройки",503);
 const reply=await callAssistantModel(target,{system:"Отвечай кратко по-русски. Данные CRM не предоставлены: не выдумывай факты, цены, сроки, поставщиков. Для заявки используйте помощника в её карточке.",messages});const text=reply.content.filter((b:any)=>b.type==="text").map((b:any)=>b.text).join("\n");return new Response(`data: ${JSON.stringify({choices:[{delta:{content:text},index:0}]})}\n\ndata: [DONE]\n\n`,{headers:{...corsHeaders,"Content-Type":"text/event-stream"}});}catch(e){if(e instanceof IntelligenceGatewayError)return json(e.message,e.status);return materialErrorResponse(e,corsHeaders);}
});
