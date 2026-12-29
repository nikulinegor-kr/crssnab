import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import * as guards from "../supabase/functions/_shared/verifiedCallback";
import { maxDocumentPath } from "../supabase/functions/_shared/maxDocument";

// Run the actual Deno handler with a synthetic client and no outbound network.
function handler(name:string, db:unknown = {}) {
  const src=readFileSync(new URL("../supabase/functions/"+name+"/index.ts",import.meta.url),"utf8");
  const js=new Bun.Transpiler({loader:"ts"}).transformSync(src.replace(/^import .*$/gm,""));
  let serve!:(req:Request)=>Promise<Response>;
  let sends=0;
  const deps={...guards,maxDocumentPath,createClient:()=>db,
    Deno:{env:{get:(k:string)=>k==="SUPABASE_URL"?"https://crm.invalid":"fixture"},serve:(fn:typeof serve)=>{serve=fn;}},
    fetch:()=>{sends++;throw Error("unexpected network call");}};
  const auth=readFileSync(new URL("../supabase/functions/_shared/callerAuth.ts",import.meta.url),"utf8");
  const prelude=src.includes("callerAuth.ts") ? new Bun.Transpiler({loader:"ts"}).transformSync(
    auth.replace(/^import .*$/gm,"").replace(/^export /gm,"").replaceAll("SUPABASE_URL","CALLER_URL").replace('"CALLER_URL"','"SUPABASE_URL"')
  ) : "";
  new Function(...Object.keys(deps),prelude+"\n"+js)(...Object.values(deps));
  return async (body:object,auth="Bearer user")=>{
    const response=await serve(new Request("https://crm.invalid/"+name,{method:"POST",
      headers:{authorization:auth},body:JSON.stringify(body)}));
    expect(sends).toBe(0);
    return response.status;
  };
}
for(const name of ["assign-executor","invoice-route","notify-dispatch","max-webhook","check-shipment-notifications"]){
  test(name+" denies unauthorised events before effects",async()=>{
    const run=handler(name,{auth:{getClaims:()=>({error:true})}});
    const expected=["notify-dispatch","check-shipment-notifications"].includes(name)?401:403;
    expect(await run({})).toBe(expected);
    expect(await run({},"")).toBe(expected);
  });
}
test("user cannot initiate another tenant's reminders",async()=>{
  const run=handler("check-shipment-notifications",{
    auth:{getClaims:()=>({data:{claims:{sub:"user"}}})},rpc:()=>({data:false}),
  });
  expect(await run({organizationId:"11111111-1111-4111-8111-111111111111",force:true})).toBe(403);
});
test("no MAX send with unrelated chat, request or callback",async()=>{
  const db={auth:{getClaims:()=>({data:{claims:{sub:"user"}}})},rpc:()=>({data:true}),
    from:()=>({select(){return this;},eq(){return this;},limit(){return {data:[]};}})};
  const run=handler("max-direct-send",db);
  const body={organization_id:"org",chat_id:1,request_id:"req"};
  expect(await run(body)).toBe(403);
  expect(await run({...body,buttons:[{payload:"delivrcv:other"}]})).toBe(403);
  expect(await handler("max-direct-send",{...db,from:()=>({
    select(){return this;},eq(){return this;},limit(){return {data:[{group_id:"1"}]};},
    maybeSingle(){return {data:null};},
  })})(body)).toBe(403);
});
