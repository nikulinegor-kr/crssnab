import { expect,test } from "bun:test";
import { getSupplierReplies,saveReplyObservation } from "../supabase/functions/_shared/procurementGmail";
test("reply reading requires original message and never sends",async()=>{
 const original=globalThis.fetch;
 const record={id:"r",recipient:"supplier@example.com",gmail_message_id:"original",gmail_thread_id:"thread",sent_at:new Date(1000).toISOString()};
 const msg=(id:string,from:string)=>({id,internalDate:"2000",payload:{headers:[{name:"From",value:from}]}});
 try{
  globalThis.fetch=async (input,init)=>{
   expect(String(input)).toContain("/threads/thread?format=metadata");
   expect(init?.method??"GET").toBe("GET");
   return Response.json({messages:[msg("original","sender@example.com"),msg("reply","Supplier <supplier@example.com>")]});
  };
  expect((await getSupplierReplies(record,"fake","metadata")).map(x=>x.id)).toEqual(["reply"]);
  globalThis.fetch=async()=>Response.json({messages:[msg("reply","supplier@example.com")]});
  await expect(getSupplierReplies(record,"fake","metadata")).rejects.toThrow();
 }finally{globalThis.fetch=original;}
});
test("errors preserve last count and updates are scoped with a lease",async()=>{
 const calls:any[]=[];
 const chain={eq:(...args:any[])=>{calls.push(args);return chain;},or:(...args:any[])=>{calls.push(args);return chain;},
  then:(resolve:Function)=>resolve({error:null})};
 const db={from:(table:string)=>({update:(values:any)=>{calls.push([table,values]);return chain;}})};
 const attempt="2026-12-31T00:00:00.000Z";
 await saveReplyObservation(db,"org","message",attempt,null,true);
 expect(calls[0]).toEqual(["procurement_mail_messages",{reply_check_attempted_at:attempt,reply_check_error:true}]);
 expect(calls).toContainEqual(["organization_id","org"]);
 expect(calls).toContainEqual(["reply_check_attempted_at",attempt]);
});
