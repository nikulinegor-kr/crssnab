import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { requireAiOrganization } from "../_shared/aiOrganizationAccess.ts";
import { gmailMime, validEmail, supplierReplies } from "../_shared/procurementMail.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Content-Type":"application/json"};
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("status"),organizationId:z.string().uuid(),check:z.boolean().optional()}),
 z.object({action:z.literal("threads"),organizationId:z.string().uuid(),messageIds:z.array(z.string().uuid()).min(1).max(10)}),
 z.object({action:z.literal("send"),organizationId:z.string().uuid(),operationKey:z.string().uuid(),
  requestIds:z.array(z.string().uuid()).min(1).max(20),supplierId:z.string().uuid(),
  recipient:z.string().max(254),kind:z.enum(["quote","invoice"]),subject:z.string().trim().min(1).max(200),
  body:z.string().trim().min(1).max(20000),cardPath:z.string().max(250),confirmed:z.literal(true)}),
 z.object({action:z.literal("thread"),organizationId:z.string().uuid(),messageId:z.string().uuid()}),
 z.object({action:z.literal("link"),organizationId:z.string().uuid(),messageId:z.string().uuid(),requestId:z.string().uuid(),
  gmailMessageId:z.string().regex(/^[a-zA-Z0-9_-]+$/),attachmentId:z.string().regex(/^[a-zA-Z0-9_-]+$/),confirmed:z.literal(true)})
]);
const fail=(status:number,message:string):never=>{throw new MaterialAccessError(status,message);};
const env=(name:string)=>Deno.env.get(name)||"";
function configured(org:string){return env("GMAIL_ORGANIZATION_ID")===org&&!!env("GMAIL_CLIENT_ID")&&!!env("GMAIL_CLIENT_SECRET")&&!!env("GMAIL_REFRESH_TOKEN")&&validEmail(env("GMAIL_SENDER_EMAIL"));}
async function token(){
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({
  client_id:env("GMAIL_CLIENT_ID"),client_secret:env("GMAIL_CLIENT_SECRET"),refresh_token:env("GMAIL_REFRESH_TOKEN"),grant_type:"refresh_token"
 }),signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 if(!response.ok||typeof data.access_token!=="string")fail(503,"Подключение Gmail недоступно.");
 return data.access_token as string;
}
const gmail=async(path:string,access:string,init:RequestInit={})=>{
 const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{...init,
  headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},signal:AbortSignal.timeout(30000)});
 if(!response.ok)fail(502,"Gmail не выполнил запрос.");
 return await response.json();
};
function attachments(part:any,out:any[]=[]):any[]{
 if(part?.filename&&part.mimeType==="application/pdf"&&part.body?.attachmentId&&Number(part.body.size)<=5242880)
  out.push({id:part.body.attachmentId,name:String(part.filename).slice(0,200),size:part.body.size});
 for(const p of part?.parts??[])attachments(p,out);
 return out;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 try{
  if(req.method!=="POST")fail(405,"Метод не поддерживается.");
  const {db,userId,url}=await materialUserClient(req);
  const parsed=input.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)fail(400,"Проверьте данные письма.");
  const p=parsed.data;
  await requireAiOrganization(db,userId,p.organizationId,"crm.requests");
  await requireAiOrganization(db,userId,p.organizationId,"erp.suppliers");
  const edit=await db.rpc("user_can_edit_requests",{_user_id:userId,_org_id:p.organizationId});
  if(edit.error||edit.data!==true)fail(403,"Нет права на изменение заявок.");
  if(p.action==="status"){
   const ready=configured(p.organizationId), threadRead=ready&&env("GMAIL_READ_THREADS_ENABLED")==="true";
   let connection: "unchecked"|"connected"|"error"="unchecked";
   if(p.check&&ready){try{const access=await token();if(threadRead)await gmail("profile",access);connection="connected";}catch{connection="error";}}
   return Response.json({configured:ready,threadRead,connection},{headers});
  }
  if(!configured(p.organizationId))fail(503,"Gmail для организации не подключён.");
  const key=env("SUPABASE_SERVICE_ROLE_KEY");
  if(!key)fail(503,"Сервис недоступен.");
  const service=createClient(url,key);
  if(p.action==="send"){
   if(!validEmail(p.recipient)||/[\r\n]/.test(p.subject))fail(400,"Проверьте адрес и тему.");
   const ids=[...new Set(p.requestIds)];
   const requests=await db.from("requests").select("id").eq("organization_id",p.organizationId).in("id",ids);
   const supplier=await db.from("suppliers").select("id").eq("organization_id",p.organizationId).eq("id",p.supplierId).maybeSingle();
   if(requests.error||requests.data?.length!==ids.length||supplier.error||!supplier.data)fail(403,"Заявка или поставщик недоступны.");
   const settings=await db.from("procurement_mail_settings").select("card_path").eq("organization_id",p.organizationId).maybeSingle();
   if(settings.error||!settings.data?.card_path||settings.data.card_path!==p.cardPath||
     !p.cardPath.startsWith(p.organizationId+"/")||!p.cardPath.endsWith(".pdf"))fail(409,"Карточка предприятия не настроена или изменилась.");
   const file=await db.storage.from("procurement-company-cards").download(p.cardPath);
   if(file.error||!file.data||file.data.size>5242880)fail(503,"Карточка предприятия недоступна.");
   const pdf=new Uint8Array(await file.data.arrayBuffer());
   if(new TextDecoder().decode(pdf.slice(0,5))!=="%PDF-")fail(400,"Карточка должна быть PDF.");
   const access=await token();
   const raw=gmailMime(p.subject,p.recipient,p.body,pdf,"crss_"+p.operationKey,env("GMAIL_SENDER_EMAIL"));
   const inserted=await service.from("procurement_mail_messages").insert({organization_id:p.organizationId,
    operation_key:p.operationKey,request_ids:ids,supplier_id:p.supplierId,recipient:p.recipient,kind:p.kind,
    subject:p.subject,body:p.body,card_path:p.cardPath,created_by:userId,state:"sending"}).select("id").single();
   if(inserted.error)fail(409,"Запрос уже зарегистрирован. Проверьте историю перед повторной отправкой.");
   const id=inserted.data.id;
   try{
    const sent=await gmail("messages/send",access,{method:"POST",body:JSON.stringify({raw})});
    if(!sent.id||!sent.threadId)throw new Error("unknown");
    const saved=await service.from("procurement_mail_messages").update({state:"sent",gmail_message_id:sent.id,
     gmail_thread_id:sent.threadId,sent_at:new Date().toISOString()}).eq("id",id);
    if(saved.error)throw new Error("unknown");
    return Response.json({id,state:"sent"},{headers});
   }catch{
    await service.from("procurement_mail_messages").update({state:"unknown"}).eq("id",id).eq("state","sending");
    fail(502,"Результат отправки неизвестен. Проверьте отправленные в Gmail перед повтором.");
   }
  }
  if(env("GMAIL_READ_THREADS_ENABLED")!=="true")fail(403,"Чтение ответов не подключено.");
  if(p.action==="threads"){
   const ids=[...new Set(p.messageIds)];
   const records=await db.from("procurement_mail_messages").select("id,recipient,gmail_message_id,gmail_thread_id,sent_at")
    .eq("organization_id",p.organizationId).eq("state","sent").in("id",ids);
   if(records.error||records.data?.length!==ids.length)fail(404,"Переписка недоступна.");
   const access=await token();
   const results=await Promise.all(records.data!.map(async r=>{
    try{
     if(!r.gmail_thread_id)return {id:r.id,count:null};
     const thread=await gmail("threads/"+encodeURIComponent(r.gmail_thread_id)+"?format=metadata",access);
     return {id:r.id,count:supplierReplies(thread.messages??[],r.recipient,r.gmail_message_id??"",r.sent_at).length};
    }catch{return {id:r.id,count:null};}
   }));
   return Response.json({results,checkedAt:new Date().toISOString()},{headers});
  }
  const record=await db.from("procurement_mail_messages").select("id,recipient,gmail_message_id,gmail_thread_id,state,request_ids,sent_at")
    .eq("organization_id",p.organizationId).eq("id",p.messageId).maybeSingle();
  if(record.error||record.data?.state!=="sent"||!record.data.gmail_thread_id)fail(404,"Переписка недоступна.");
  if(p.action==="link"&&(record.data.request_ids.length!==1||record.data.request_ids[0]!==p.requestId))
   fail(403,"Заявка не относится к переписке.");
  const access=await token();
  const thread=await gmail("threads/"+encodeURIComponent(record.data.gmail_thread_id)+"?format=full",access);
  const replies=supplierReplies(thread.messages??[],record.data.recipient,record.data.gmail_message_id??"",record.data.sent_at);
  if(p.action==="thread")return Response.json({replies:replies.map((m:any)=>({id:m.id,snippet:String(m.snippet??"").slice(0,1000),receivedAt:Number.isFinite(Number(m.internalDate))?new Date(Number(m.internalDate)).toISOString():null,attachments:attachments(m.payload)}))},{headers});
  const msg=replies.find((m:any)=>m.id===p.gmailMessageId);
  const item=attachments(msg?.payload).find(a=>a.id===p.attachmentId);
  if(!msg||!item)fail(404,"Вложение ответа недоступно.");
  const data=await gmail("messages/"+encodeURIComponent(msg.id)+"/attachments/"+encodeURIComponent(item.id),access);
  if(typeof data.data!=="string"||data.data.length>7000000)fail(502,"Вложение недоступно.");
  const raw=atob(data.data.replace(/-/g,"+").replace(/_/g,"/"));
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")fail(400,"Вложение не является PDF.");
  const request=await db.from("requests").select("id,document_urls,updated_at").eq("organization_id",p.organizationId).eq("id",p.requestId).maybeSingle();
  if(request.error||!request.data)fail(403,"Заявка недоступна.");
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const path=p.requestId+"/gmail-"+hash+"-response.pdf";
  const documentUrl=db.storage.from("request-documents").getPublicUrl(path).data.publicUrl;
  if((request.data.document_urls??[]).includes(documentUrl))return Response.json({linked:true},{headers});
  const upload=await db.storage.from("request-documents").upload(path,bytes,{contentType:"application/pdf",upsert:false});
  if(upload.error){
   // A retry after a successful upload but failed row update can reuse the same bytes only.
   const existing=await db.storage.from("request-documents").download(path);
   if(existing.error||!existing.data||existing.data.size!==bytes.length)fail(503,"Не удалось сохранить PDF.");
   const existingHash=await crypto.subtle.digest("SHA-256",await existing.data.arrayBuffer());
   if(Array.from(new Uint8Array(existingHash),b=>b.toString(16).padStart(2,"0")).join("")!==hash)fail(409,"Вложение изменилось.");
  }
  let update=db.from("requests").update({document_urls:[...(request.data.document_urls??[]),documentUrl]})
   .eq("organization_id",p.organizationId).eq("id",p.requestId);
  update=request.data.updated_at?update.eq("updated_at",request.data.updated_at):update.is("updated_at",null);
  const linked=await update.select("id").maybeSingle();
  if(linked.error||!linked.data)fail(409,"Заявка изменилась. Проверьте документы перед повтором.");
  const marked=await service.from("procurement_mail_messages").update({response_linked_at:new Date().toISOString()})
   .eq("id",p.messageId).eq("organization_id",p.organizationId);
  if(marked.error)fail(503,"PDF прикреплён, но статус ответа не обновлён.");
  return Response.json({linked:true},{headers});
 }catch(e){return materialErrorResponse(e,headers);}
});
