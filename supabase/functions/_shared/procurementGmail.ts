import { MaterialAccessError } from "./materialStatementAccess.ts";
import { supplierReplies, validEmail } from "./procurementMail.ts";

const env=(name:string)=>Deno.env.get(name)||"";
const fail=(status:number,message:string):never=>{throw new MaterialAccessError(status,message);};
export function configured(org:string) {
 return env("GMAIL_ORGANIZATION_ID")===org&&!!env("GMAIL_CLIENT_ID")&&!!env("GMAIL_CLIENT_SECRET")&&!!env("GMAIL_REFRESH_TOKEN")&&validEmail(env("GMAIL_SENDER_EMAIL"));
}
export function threadReadEnabled(org:string){return configured(org)&&env("GMAIL_READ_THREADS_ENABLED")==="true";}
export async function token(){
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({
  client_id:env("GMAIL_CLIENT_ID"),client_secret:env("GMAIL_CLIENT_SECRET"),refresh_token:env("GMAIL_REFRESH_TOKEN"),grant_type:"refresh_token"
 }),signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 if(!response.ok||typeof data.access_token!=="string")fail(503,"Подключение Gmail недоступно.");
 return data.access_token as string;
}
export const gmail=async(path:string,access:string,init:RequestInit={})=>{
 const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{...init,
  headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},signal:AbortSignal.timeout(30000)});
 if(!response.ok)fail(502,"Gmail не выполнил запрос.");
 return await response.json();
};
export type MailRecord={id:string;recipient:string;gmail_message_id:string|null;gmail_thread_id:string|null;sent_at:string|null};
export async function getSupplierReplies(record:MailRecord,access:string,format:"metadata"|"full"){
 const threadId=record.gmail_thread_id,originalId=record.gmail_message_id,sentAt=record.sent_at;
 if(!threadId||!originalId||!sentAt)throw new MaterialAccessError(404,"Переписка недоступна.");
 const thread=await gmail("threads/"+encodeURIComponent(threadId)+"?format="+format,access);
 if(!Array.isArray(thread.messages)||!thread.messages.some((m:any)=>m?.id===originalId)||thread.messages.some((m:any)=>!m?.id||!Array.isArray(m.payload?.headers)||!Number.isFinite(Number(m.internalDate))))fail(502,"Не удалось подтвердить состав переписки.");
 return supplierReplies(thread.messages,record.recipient,originalId,sentAt);
}
/** Store observations, never infer an absent reply from a network or auth error. */
export async function saveReplyObservation(db:any,org:string,id:string,attempt:string,count:number|null,claimed=false){
 const values=count===null
  ? {reply_check_attempted_at:attempt,reply_check_error:true}
  : {reply_check_attempted_at:attempt,reply_check_error:false,reply_count:count,reply_checked_at:new Date().toISOString()};
 let update=db.from("procurement_mail_messages").update(values).eq("organization_id",org).eq("id",id).eq("state","sent");
 update=claimed?update.eq("reply_check_attempted_at",attempt):update.or("reply_check_attempted_at.is.null,reply_check_attempted_at.lt."+attempt);
 const {error}=await update;
 if(error)fail(503,"Не удалось сохранить состояние переписки.");
}
