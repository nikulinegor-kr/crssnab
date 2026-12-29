import { createClient } from "npm:@supabase/supabase-js@2";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { requireAiOrganization } from "../_shared/aiOrganizationAccess.ts";
import { validProcurementWav } from "../_shared/procurementAudio.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info,x-organization-id,x-ai-domain","Content-Type":"application/json"};
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response(null,{headers});
 try {
  if(req.method!=="POST") throw new MaterialAccessError(405,"Метод не поддерживается.");
  const {db,userId,url}=await materialUserClient(req);
  const org=req.headers.get("x-organization-id") ?? "";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(org)) throw new MaterialAccessError(400,"Укажите организацию.");
  await requireAiOrganization(db,userId,org,"crm.requests");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), api=Deno.env.get("OPENAI_API_KEY");
  const fee=Number(Deno.env.get("CRSS_AUDIO_MAX_COST_MICRO_USD"));
  if(!key||!api||Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED")!=="true"||!Number.isSafeInteger(fee)||fee<1||fee>1000000)
    throw new MaterialAccessError(503,"Транскрипция и её бюджет не настроены.");
  const ledger=createClient(url,key);
  const domain=req.headers.get("x-ai-domain")??"procurement";
  if(!["procurement","logistics"].includes(domain)) throw new MaterialAccessError(400,"Некорректный профиль.");
  const access=await ledger.rpc("intelligence_domain_allowed",{p_org:org,p_user:userId,p_domain:domain});
  if(access.error||access.data!==true) throw new MaterialAccessError(403,"Нет доступа к AI.");
  if(Number(req.headers.get("content-length")??0)>1920044) throw new MaterialAccessError(413,"Запись слишком большая.");
  // Bound streaming input even if Content-Length is missing.
  const reader=req.body?.getReader(); if(!reader) throw new MaterialAccessError(400,"Нет записи.");
  const chunks:Uint8Array[]=[]; let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
   if(size>1920044){await reader.cancel();throw new MaterialAccessError(413,"Запись слишком большая.");}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  if(!validProcurementWav(bytes)) throw new MaterialAccessError(400,"Некорректная запись.");
  const reservation=await ledger.rpc("reserve_intelligence_audio",{p_org:org,p_user:userId,p_fee:fee});
  const r=reservation.data?.[0];
  if(reservation.error||!r) throw new MaterialAccessError(429,"Бюджет транскрипции недоступен.");
  const providers=intelligenceProviders(n=>Deno.env.get(n));
  if(r.provider!=="openai"||!providers.openai.models.includes(r.model)){
    await ledger.rpc("settle_intelligence_usage",{p_id:r.reservation_id,p_input:null,p_output:null,p_failed:true});
    throw new MaterialAccessError(503,"Профиль OpenAI не настроен.");
  }
  try {
   const form=new FormData();form.set("model","gpt-transcribe");
   form.set("file",new Blob([bytes],{type:"audio/wav"}),"request.wav");
   const response=await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",headers:{Authorization:`Bearer ${api}`},body:form,signal:AbortSignal.timeout(90000)});
   if(!response.ok) throw new Error("provider");
   const body=await response.json();
   if(typeof body.text!=="string") throw new Error("response");
   // Charge the configured conservative ceiling for this duration-bounded request.
   const settled=await ledger.rpc("settle_intelligence_search",{p_id:r.reservation_id,p_input:0,p_output:0});
   if(settled.error) throw new Error("settlement");
   return Response.json({text:body.text.slice(0,30000)},{headers});
  }catch{
   await ledger.rpc("settle_intelligence_usage",{p_id:r.reservation_id,p_input:null,p_output:null,p_failed:true});
   throw new MaterialAccessError(502,"Не удалось распознать запись.");
  }
 }catch(e){return materialErrorResponse(e,headers);}
});
