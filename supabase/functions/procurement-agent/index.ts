import { stockCoversRequest } from "../_shared/procurementPlanning.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { requireAiOrganization } from "../_shared/aiOrganizationAccess.ts";
import { selectedRequestDetails } from "../_shared/intelligenceTools.ts";
import { intelligenceClaude, IntelligenceGatewayError } from "../_shared/intelligenceGateway.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
import { findingSchema, normalizeFindings, findingOffer, type SupplierFinding } from "../_shared/procurementWorkspace.ts";
import { matchCrmSuppliers, type CrmSupplier } from "../_shared/procurementWork.ts";
import { publicProductQuery, completedSearch, rfqDraft } from "../_shared/procurementAgent.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Content-Type":"application/json"};
const input=z.union([
 z.object({action:z.literal("start"),organizationId:z.string().uuid(),requestId:z.string().uuid(),publicQuery:z.string().max(200).default(""),approved:z.boolean().default(false)}),
 z.object({action:z.enum(["advance","cancel","get","review"]),organizationId:z.string().uuid(),jobId:z.string().uuid()}),
 z.object({action:z.literal("followup"),organizationId:z.string().uuid(),jobId:z.string().uuid(),
   command:z.string().trim().min(3).max(1000),deep:z.boolean().default(false),publicQuery:z.string().max(200).default(""),approved:z.boolean().default(false)}),
 z.object({action:z.enum(["save_offers","prepare_rfqs"]),organizationId:z.string().uuid(),jobId:z.string().uuid(),
   offerIds:z.array(z.string().uuid()).min(1).max(10)}),
 z.object({action:z.literal("stage"),organizationId:z.string().uuid(),jobId:z.string().uuid(),
   stage:z.enum(["Ожидаются ответы","Сравнение предложений","Готово к согласованию закупки","Требуется уточнение","Запрошены КП"])})
]);
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response(null,{headers});
 try {
  if(req.method!=="POST") throw new MaterialAccessError(405,"Метод не поддерживается.");
  const {db,userId,url}=await materialUserClient(req);
  const parsed=input.safeParse(await req.json().catch(()=>null));
  if(!parsed.success) throw new MaterialAccessError(400,"Проверьте поручение.");
  const p=parsed.data;
  await requireAiOrganization(db,userId,p.organizationId,"crm.requests");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!key) throw new MaterialAccessError(503,"Сервис недоступен.");
  const service=createClient(url,key);
  const access=await service.rpc("intelligence_domain_allowed",{p_org:p.organizationId,p_user:userId,p_domain:"procurement"});
  if(access.error||access.data!==true) throw new MaterialAccessError(403,"Нет доступа к агенту снабжения.");
  if(p.action==="start"){
    const query=p.publicQuery ? publicProductQuery(p.publicQuery) : "";
    if(p.publicQuery && (!query || !p.approved)) throw new MaterialAccessError(400,"Подтвердите публичный запрос без реквизитов.");
    await selectedRequestDetails(db,userId,p.organizationId,[p.requestId]);
    const {data,error}=await service.from("ai_procurement_jobs").insert({organization_id:p.organizationId,request_id:p.requestId,user_id:userId,public_query:query||""}).select("*").single();
    if(error?.code==="23505"){
      const existing=await service.from("ai_procurement_jobs").select("*").eq("organization_id",p.organizationId).eq("request_id",p.requestId).eq("user_id",userId).in("status",["queued","running"]).single();
      if(existing.error) throw new MaterialAccessError(503,"Поручение недоступно.");
      if(existing.data.status==="queued") schedule(req,url,existing.data.id,p.organizationId);
      return Response.json(existing.data,{headers});
    }
    if(error) throw new MaterialAccessError(503,"Не удалось создать поручение.");
    schedule(req,url,data.id,p.organizationId);
    return Response.json(data,{headers});
  }
  const {data:job,error}=await service.from("ai_procurement_jobs").select("*").eq("id",p.jobId).eq("organization_id",p.organizationId).eq("user_id",userId).single();
  if(error||!job) throw new MaterialAccessError(404,"Поручение недоступно.");
  const [request]=await selectedRequestDetails(db,userId,p.organizationId,[job.request_id]);
  if(p.action==="get") {
    if(job.status==="queued") schedule(req,url,job.id,p.organizationId);
    if(job.status==="running" && job.lease_until && new Date(job.lease_until).getTime()<Date.now()) {
      const {data}=await service.from("ai_procurement_jobs").update({status:"failed",error:"Выполнение прервано. Проверьте расходы перед повторным запуском.",lease_until:null})
        .eq("id",job.id).eq("status","running").eq("lease_until",job.lease_until).select("*").maybeSingle();
      return Response.json(data??job,{headers});
    }
    return Response.json(job,{headers});
  }
  if(p.action==="followup"){
    if(job.status!=="completed") throw new MaterialAccessError(409,"Дождитесь окончания текущего этапа.");
    const query=p.publicQuery ? publicProductQuery(p.publicQuery) : "";
    if(p.publicQuery&&(!query||!p.approved))throw new MaterialAccessError(400,"Подтвердите публичный запрос без закрытых данных.");
    const revisions=Array.isArray(job.result?.revisions)?job.result.revisions:[];
    if(revisions.length>=30)throw new MaterialAccessError(409,"Достигнут лимит продолжений поручения.");
    const stamp=new Date().toISOString();
    const {data:locked,error:lockError}=await service.from("ai_procurement_jobs")
      .update({status:"running",lease_until:new Date(Date.now()+180000).toISOString(),updated_at:stamp})
      .eq("id",job.id).eq("status","completed").eq("updated_at",job.updated_at).select("*").maybeSingle();
    if(lockError||!locked)throw new MaterialAccessError(409,"Поручение уже обновляется. Обновите страницу.");
    try{
      let revision:any={command:p.command,createdAt:stamp};
      if(query){
        revision.search=await searchPublic(query,service,p.organizationId,userId);
        revision.publicQuery=query;
      }else{
        if(Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED")!=="true")throw new IntelligenceGatewayError(503,"Шлюз AI выключен.");
        const reply=await intelligenceClaude({ledger:service,organizationId:p.organizationId,userId,domain:"procurement",profile:p.deep?"work":await geminiProfile(service,p.organizationId),deepOpenai:p.deep,expectedProvider:p.deep?"openai":"lovable",
          providers:intelligenceProviders(n=>Deno.env.get(n)),maxOutput:900,
          body:{messages:[{role:"user",content:JSON.stringify({
            instruction:"Ответь кратко обычным текстом без Markdown. Выполни поручение по имеющемуся контексту. Не заявляй о поиске, отправке или изменении данных. Для нового интернет-поиска предложи подтвердить публичный запрос.",
            command:p.command,analysis:job.result?.analysis,offers:allFindings(job.result),
            previous:revisions.slice(-5).map((r:any)=>({command:r.command,text:r.text,publicQuery:r.publicQuery}))
          })}]}});
        revision.text=reply.content.filter((b:any)=>b.type==="text").map((b:any)=>b.text).join("\n").slice(0,5000);
        if(!revision.text)throw new Error("empty");
      }
      const result={...job.result,revisions:[...revisions,revision],
        ...(query?{workflowStage:"Предложения найдены"}:{})};
      const {data,error}=await service.from("ai_procurement_jobs").update({result,status:"completed",lease_until:null,updated_at:new Date().toISOString()})
        .eq("id",job.id).eq("status","running").eq("updated_at",stamp).select("*").maybeSingle();
      if(error||!data)throw new Error("save");
      return Response.json(data,{headers});
    }catch(e){
      await service.from("ai_procurement_jobs").update({status:"completed",lease_until:null,updated_at:new Date().toISOString()})
       .eq("id",job.id).eq("status","running").eq("updated_at",stamp);
      if(e instanceof IntelligenceGatewayError)throw e;
      throw new MaterialAccessError(503,"Не удалось сохранить продолжение. Предыдущие результаты сохранены.");
    }
  }
  if(p.action==="save_offers"||p.action==="prepare_rfqs"||p.action==="stage"){
    if(job.status!=="completed")throw new MaterialAccessError(409,"Поручение ещё выполняется.");
    if(p.action==="stage"){
      const {data,error}=await service.from("ai_procurement_jobs").update({result:{...job.result,workflowStage:p.stage},updated_at:new Date().toISOString()})
        .eq("id",job.id).eq("status","completed").eq("updated_at",job.updated_at).select("*").maybeSingle();
      if(error||!data)throw new MaterialAccessError(409,"Поручение изменилось. Обновите страницу.");
      return Response.json(data,{headers});
    }
    const findings=allFindings(job.result);
    const selected=[...new Set(p.offerIds)].map(id=>findings.find(f=>f.id===id));
    if(selected.some(f=>!f))throw new MaterialAccessError(400,"Предложение недоступно.");
    if(p.action==="prepare_rfqs"){
      const rfqs=(selected as SupplierFinding[]).map(f=>({offerId:f.id,supplier:f.name||new URL(f.sourceUrl).hostname,
        text:`Добрый день, команда ${f.name||"поставщика"}! ${rfqDraft(request.description,request.quantity,request.unit).replace(/^Добрый день! /,"")}`}));
      const {data,error}=await service.from("ai_procurement_jobs").update({result:{...job.result,rfqs,workflowStage:"Предложения найдены"},updated_at:new Date().toISOString()})
       .eq("id",job.id).eq("status","completed").eq("updated_at",job.updated_at).select("*").maybeSingle();
      if(error||!data)throw new MaterialAccessError(409,"Поручение изменилось. Обновите страницу.");
      return Response.json(data,{headers});
    }
    // Use the caller's RLS client. Compare updated_at to avoid overwriting concurrent edits.
    await requireAiOrganization(db,userId,p.organizationId,"crm.requests");
    const {data:current,error:readError}=await db.from("requests").select("commercial_offers,updated_at")
      .eq("id",job.request_id).eq("organization_id",p.organizationId).single();
    if(readError||!current||!current.updated_at)throw new MaterialAccessError(409,"Заявка недоступна для обновления.");
    const old=Array.isArray(current.commercial_offers)?current.commercial_offers:[];
    const additions=(selected as SupplierFinding[]).filter(f=>!old.some((o:any)=>o.id===f.id)).map(findingOffer);
    if(old.length+additions.length>5)throw new MaterialAccessError(409,"В заявке может быть не более пяти предложений. Освободите место в форме заявки.");
    if(additions.length){
      const {data:changed,error:updateError}=await db.from("requests").update({commercial_offers:[...old,...additions]})
        .eq("id",job.request_id).eq("organization_id",p.organizationId).eq("updated_at",current.updated_at).select("id").maybeSingle();
      if(updateError||!changed)throw new MaterialAccessError(409,"Заявка изменена или недоступна для записи. Повторите после обновления.");
    }
    const {data,error}=await service.from("ai_procurement_jobs").update({result:{...job.result,
      savedOfferIds:[...new Set([...(job.result?.savedOfferIds??[]),...p.offerIds])]},updated_at:new Date().toISOString()})
      .eq("id",job.id).eq("status","completed").eq("updated_at",job.updated_at).select("*").maybeSingle();
    if(error||!data)throw new MaterialAccessError(409,"Предложения сохранены в заявке. Обновите поручение.");
    return Response.json(data,{headers});
  }
  if(p.action==="review"){
    if(job.status!=="completed") throw new MaterialAccessError(409,"Поручение ещё не завершено.");
    const {data,error}=await service.from("ai_procurement_jobs")
      .update({result:{...job.result,reviewedAt:new Date().toISOString()},updated_at:new Date().toISOString()})
      .eq("id",job.id).eq("status","completed").select("*").single();
    if(error) throw new MaterialAccessError(503,"Не удалось подтвердить результат.");
    return Response.json(data,{headers});
  }
  if(p.action==="cancel"){
    const {data}=await service.from("ai_procurement_jobs").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",job.id).in("status",["queued","running","failed"]).select("*").maybeSingle();
    return Response.json(data??job,{headers});
  }
  if(["completed","cancelled","failed"].includes(job.status)) return Response.json(job,{headers});
  if(job.status==="running" && job.lease_until && new Date(job.lease_until).getTime()<Date.now()){
    const {data:expired}=await service.from("ai_procurement_jobs").update({status:"failed",error:"Выполнение прервано. Проверьте расходы перед повторным запуском.",lease_until:null})
      .eq("id",job.id).eq("status","running").eq("lease_until",job.lease_until).select("*").maybeSingle();
    return Response.json(expired??job,{headers});
  }
  // Lease prevents concurrent tabs or retries from executing the same step twice.
  const now=new Date().toISOString();
  const {data:locked}=await service.from("ai_procurement_jobs").update({status:"running",lease_until:new Date(Date.now()+180000).toISOString(),updated_at:now})
    .eq("id",job.id).eq("step",job.step).in("status",["queued","running"]).or(`lease_until.is.null,lease_until.lt.${now}`).select("*").maybeSingle();
  if(!locked) return Response.json(job,{headers});
  try {
    const result={...job.result};
    if(job.step===0){
      const term=String(request.description).match(/[\p{L}\p{N}]{4,}/gu)?.sort((a,b)=>b.length-a.length)[0] ?? "";
      let history:any[]=[];
      if(term){
        const prior=await db.from("requests").select("id,description,status,amount,invoice_number,contractor,request_date")
          .eq("organization_id",p.organizationId).neq("id",request.id).ilike("description",`%${term}%`).limit(50);
        if(prior.error) throw new Error("history");
        history=prior.data??[];
      }
      let stock:unknown=null;
      try{
        const insight=await db.rpc("request_warehouse_insight",{_request:request.id});
        if(insight.error)throw insight.error;
        stock=insight.data;
      }catch{/* Warehouse access or insight may be unavailable. */}
      const itemRead=await db.from("request_items").select("id,name,article,quantity,unit")
        .eq("organization_id",p.organizationId).eq("request_id",request.id).limit(100);
      if(itemRead.error)throw new Error("items");
      const items=itemRead.data??[];
      let crmSuppliers:CrmSupplier[]|null=null;
      try {
        await requireAiOrganization(db,userId,p.organizationId,"erp.suppliers");
        const description=[request.description,...items.map((i:any)=>i.name+" "+(i.article??""))].join(" ");
        const terms=[...new Set(description.match(/[\p{L}\p{N}]{4,}/gu)??[])].sort((a,b)=>b.length-a.length).slice(0,5);
        if(terms.length){
          const found=await db.from("suppliers").select("id,name,category,nomenclature,city,phone,email,reliability,status")
            .eq("organization_id",p.organizationId).eq("status","Активный").eq("reliability","Надёжный")
            .or(terms.map(t=>`nomenclature.ilike.%${t}%`).join(",")).limit(100);
          if(found.error)throw found.error;
          crmSuppliers=matchCrmSuppliers(description,found.data??[]);
        }else crmSuppliers=[];
      } catch {/* No access or unavailable: do not expose supplier records. */}
      let advice:any={}, aiNotice="";
      try {
        if(Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED")!=="true") throw new IntelligenceGatewayError(503,"Шлюз AI выключен.");
        const analysis=await intelligenceClaude({ledger:service,organizationId:p.organizationId,userId,
          domain:"procurement",profile:await geminiProfile(service,p.organizationId),expectedProvider:"lovable",providers:intelligenceProviders(n=>Deno.env.get(n)),maxOutput:1024,
          body:{messages:[{role:"user",content:JSON.stringify({
            task:"Определи недостающие технические характеристики для закупки. Верни JSON с массивами missing, questions, characteristics и строкой recommendation. Указывай только известные характеристики и обоснованные рекомендации. Не выдумывай данные.",
            description:request.description,quantity:request.quantity,unit:request.unit,
            items:items.map((i:any)=>({name:i.name,article:i.article,quantity:i.quantity,unit:i.unit})),
            previous:history.filter((r:any)=>r.amount>0||r.invoice_number).slice(0,10).map((r:any)=>({description:r.description,status:r.status})),
            stock:stockContext(stock),crmSupplierCount:crmSuppliers?.length??null
          })}]}});
        try { const raw=analysis.content.filter((b:any)=>b.type==="text").map((b:any)=>b.text).join("").trim();
          advice=JSON.parse(raw.slice(raw.indexOf("{"),raw.lastIndexOf("}")+1)); } catch { /* retain deterministic checks */ }
      } catch(e) {
        aiNotice=e instanceof IntelligenceGatewayError?e.message:"Анализ Gemini временно недоступен.";
      }
      result.analysis={items,crmSuppliers,aiNotice,description:request.description,quantity:request.quantity,unit:request.unit,
        characteristics:Array.isArray(advice.characteristics)?advice.characteristics.filter((v:any)=>typeof v==="string").slice(0,15):[],
        recommendation:typeof advice.recommendation==="string"?advice.recommendation.slice(0,1000):"",
        missing:[!request.quantity&&"Количество",!request.unit&&"Единица измерения"].filter(Boolean),
        questions:Array.isArray(advice.questions)?advice.questions.filter((v:any)=>typeof v==="string").slice(0,10):[],
        missingCharacteristics:Array.isArray(advice.missing)?advice.missing.filter((v:any)=>typeof v==="string").slice(0,10):[],
        previous:(history??[]).filter((r:any)=>r.id!==request.id&&(r.amount>0||r.invoice_number)).slice(0,20),stock};
    } else if(job.step===1){
      result.search=stockCoversRequest(result.analysis?.stock)
        ? {sources:[],note:"Доступных остатков достаточно. Проверьте перемещение до новой закупки."}
        : job.public_query ? await searchPublic(job.public_query,service,p.organizationId,userId) : {sources:[],note:"Публичный запрос не подтверждён."};
    } else if(job.step===2){
      result.rfq=rfqDraft(String(request.description),request.quantity,request.unit);
    }
    const step=job.step+1;
    const {data:updated,error:saveError}=await service.from("ai_procurement_jobs").update({result,step,status:step===3?"completed":"queued",lease_until:null,updated_at:new Date().toISOString()})
      .eq("id",job.id).eq("step",job.step).eq("status","running").select("*").maybeSingle();
    if(saveError) throw new Error("save");
    return Response.json(updated??{...job,status:"cancelled"},{headers});
  }catch(e){
    const message=e instanceof IntelligenceGatewayError?e.message:"Не удалось выполнить этап. Проверьте доступ и настройки AI.";
    await service.from("ai_procurement_jobs").update({status:"failed",error:message,lease_until:null,updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","running");
    return Response.json({...job,status:"failed",error:message},{headers});
  }
 }catch(e){return materialErrorResponse(e,headers);}
});
function allFindings(result:any):SupplierFinding[]{
 const lists=[result?.search?.offers,...(Array.isArray(result?.revisions)?result.revisions.map((r:any)=>r.search?.offers):[])];
 return lists.flatMap(x=>Array.isArray(x)?x:[]).slice(0,310);
}
async function searchPublic(query:string,ledger:any,org:string,user:string){
 const key=Deno.env.get("OPENAI_API_KEY");
 if(!key||Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED")!=="true") throw new MaterialAccessError(503,"OpenAI не настроен.");
 const {data,error}=await ledger.rpc("reserve_intelligence_search",{p_org:org,p_user:user,p_input:272000,p_output:1500});
 const r=data?.[0]; const providers=intelligenceProviders(n=>Deno.env.get(n));
 if(error||!r) throw new IntelligenceGatewayError(429,"Бюджет поиска недоступен.");
 if(r.provider!=="openai"||!providers.openai.models.includes(r.model)){
   await ledger.rpc("settle_intelligence_usage",{p_id:r.reservation_id,p_input:null,p_output:null,p_failed:true});
   throw new IntelligenceGatewayError(503,"Для поиска нужен профиль OpenAI.");
 }
 let settledUsage=false;
 try{
  const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},
   signal:AbortSignal.timeout(100000),body:JSON.stringify({model:r.model,store:false,max_output_tokens:Math.min(1500,r.max_output_tokens),max_tool_calls:1,
    ...(r.model==="gpt-6-luna" ? {reasoning:{effort:"none"}} : {reasoning:{effort:"low"}}),
    tools:[{type:"web_search",search_context_size:"low"}],tool_choice:"required",include:["web_search_call.action.sources"],
    text:{format:{type:"json_schema",name:"supplier_findings",strict:true,schema:findingSchema}},
    input:`Найди до пяти публичных предложений поставщиков по запросу: ${query}. Верни структурированные предложения. sourceUrl должен быть точным URL из источников выполненного поиска. Используй только реальные найденные ссылки. Не придумывай сведения, неизвестные поля null. match оцени относительно запроса: exact только при подтверждении характеристик, possible для аналога, unsuitable при противоречии, unknown при нехватке данных. Цена за указанную единицу, без пересчёта.`})});
  if(!response.ok) throw new Error("provider");
  const body=await response.json();
  if(!Number.isSafeInteger(body.usage?.input_tokens)||!Number.isSafeInteger(body.usage?.output_tokens)) throw new Error("usage");
  const settled=await ledger.rpc("settle_intelligence_search",{p_id:r.reservation_id,p_input:body.usage.input_tokens,p_output:body.usage.output_tokens});
  if(settled.error) throw new Error("settlement");
  settledUsage=true;
  const result=completedSearch(body.status,body.output);
  if(!result)
    throw new IntelligenceGatewayError(502,"Поиск не вернул подтверждаемых источников. Уточните запрос и повторите позже.");
  const checkedAt=new Date().toISOString();
  let parsed:unknown;try{parsed=JSON.parse(result.text);}catch{parsed=null;}
  const offers=normalizeFindings(parsed,body.output,checkedAt);
  return {offers,sources:result.sources,checkedAt,verified:false,
    ...(offers.length?{}:{note:"Структурированные сведения не подтверждены. Откройте источники для проверки."})};
 }catch(e){
  // Retain the reservation on unknown provider usage to prevent overspending.
  if(!settledUsage) await ledger.rpc("settle_intelligence_usage",{p_id:r.reservation_id,p_input:null,p_output:null,p_failed:true});
  if(e instanceof IntelligenceGatewayError) throw e;
  throw new IntelligenceGatewayError(502,"Поиск OpenAI недоступен.");
 }
}

// The access token is used only for this invocation chain and is never persisted.
// A later authenticated read resumes queued work after an interrupted worker.
function schedule(req:Request,url:string,jobId:string,organizationId:string) {
 const runtime=(globalThis as any).EdgeRuntime;
 if(!runtime?.waitUntil) return;
 const authorization=req.headers.get("Authorization");
 if(!authorization) return;
 runtime.waitUntil((async()=>{
   for(let i=0;i<3;i++){
     const res=await fetch(url+"/functions/v1/procurement-agent",{method:"POST",
       headers:{Authorization:authorization,"Content-Type":"application/json"},
       body:JSON.stringify({action:"advance",organizationId,jobId}),signal:AbortSignal.timeout(150000)});
     if(!res.ok) return;
     const job=await res.json();
     if(job.status!=="queued") return;
   }
 })().catch(()=>{/* queued jobs can be resumed by an authenticated client */}));
}

// Select an existing Gemini profile without silently falling back to a paid provider.
async function geminiProfile(ledger:any,org:string):Promise<"work"|"fast"> {
 const {data,error}=await ledger.from("ai_intelligence_profiles").select("profile,provider,model")
  .eq("organization_id",org).eq("provider","lovable").in("profile",["work","fast"]);
 if(error)throw new IntelligenceGatewayError(503,"Настройки Gemini недоступны.");
 const profile=["work","fast"].find(p=>data?.some((r:any)=>r.profile===p&&String(r.model).startsWith("google/gemini-")));
 if(!profile)throw new IntelligenceGatewayError(503,"Настройте профиль Gemini в AI-центре.");
 return profile as "work"|"fast";
}
// Do not transmit supplier contacts, invoice numbers or internal IDs to the model.
function stockContext(value:unknown):unknown {
 if(!Array.isArray(value))return null;
 return value.slice(0,50).map((r:any)=>({
   name:typeof r?.name==="string"?r.name:undefined,
   quantity:Number(r?.quantity)||null,unit:typeof r?.unit==="string"?r.unit:undefined,
   matched:r?.match_count===1,
   available:r?.match_count===1&&Array.isArray(r.warehouses)
    ?r.warehouses.reduce((sum:number,w:any)=>sum+Math.max(0,Number(w.available)||0),0):null
 }));
}
