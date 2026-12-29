import { createClient } from "npm:@supabase/supabase-js@2";
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response(null,{status:405});
 const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const hook=req.headers.get("x-automation-hook")??"";
 if(!url||!key||hook.length!==64)return new Response(null,{status:403});
 const db=createClient(url,key);
 const {data,error}=await db.rpc("verify_crm_automation_hook",{candidate:hook});
 if(error||data!==true)return new Response(null,{status:403});
 const result=await db.functions.invoke("notification-worker",{body:{}});
 return Response.json({ok:!result.error},{status:result.error?503:200});
});
