import { createClient } from "npm:@supabase/supabase-js@2";
import { forbidden, isSchedulerCall, UUID_RE } from "../_shared/callerAuth.ts";
import { threadReadEnabled, token, getSupplierReplies, saveReplyObservation, type MailRecord } from "../_shared/procurementGmail.ts";

Deno.serve(async req=>{
 if(req.method!=="POST")return new Response(null,{status:405});
 // The same service-role or private scheduler hook used by other scheduled functions.
 if(!(await isSchedulerCall(req)))return forbidden({});
 const org=Deno.env.get("GMAIL_ORGANIZATION_ID")??"";
 if(!UUID_RE.test(org)||!threadReadEnabled(org))return Response.json({ok:true,skipped:true});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return Response.json({ok:false},{status:503});
 const db=createClient(url,key);
 try{
  const {data,error}=await db.rpc("claim_procurement_mail_checks",{p_org:org});
  if(error)throw error;
  const rows=(data??[]) as (MailRecord&{reply_check_attempted_at:string})[];
  if(!rows.length)return Response.json({ok:true,checked:0});
  let access:string|null=null;
  try{access=await token();}catch{/* record check failures, not zero replies */}
  const results=await Promise.all(rows.map(async row=>{
   let count:number|null=null;
   try{if(access)count=(await getSupplierReplies(row,access,"metadata")).length;}catch{/* no result */}
   await saveReplyObservation(db,org,row.id,row.reply_check_attempted_at,count,true);
   return count!==null;
  }));
  return Response.json({ok:results.every(Boolean),checked:results.filter(Boolean).length,failed:results.filter(x=>!x).length});
 }catch{
  // Do not log recipients, messages, or credentials.
  console.error("procurement-mail-sync failed");
  return Response.json({ok:false},{status:503});
 }
});
