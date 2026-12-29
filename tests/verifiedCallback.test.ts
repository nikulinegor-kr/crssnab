import { expect, test } from "bun:test";
import { internalCaller, verifiedMax, callbackOrg } from "../supabase/functions/_shared/verifiedCallback";

const assignment = { source:"max", request_id:"r", chat_id:23, message_id:"mid", executor_id:"e" };
const invoice = { source:"telegram", request_id:"r", chat_id:23, message_id:12, choice:"pay", action:"confirm" };

function fixture(invoice = false, org = "org") {
  const queue = {
    organization_id:"org", entity_type:"request", entity_id:"r", status:"delivered",
    event_type: invoice ? "invoice.created" : "request.incoming", group_id:"23",
    platform: invoice ? "telegram" : "max", provider_message_id:invoice ? "12" : "mid",
    payload:{ buttons:invoice ? [{data:"invroute:r:pay"}] : [{id:"e"}] },
  };
  return {from(name:string) {
    const row:Record<string,unknown> = name === "notification_queue" ? queue : {id:"r",organization_id:org};
    let match=true;
    return {
      select(){return this;},
      eq(key:string,val:unknown){match &&= row[key] === val; return this;},
      maybeSingle(){return {data:match ? row : null};},
    };
  }};
}
test("server and MAX credentials are separate and mandatory",()=>{
  const h = new Headers({authorization:"Bearer internal","X-Max-Bot-Api-Secret":"provider"});
  expect(internalCaller(h,"internal")).toBe(true);
  expect(verifiedMax(h,"provider")).toBe(true);
  for (const key of [undefined,"","wrong"]) {
    expect(internalCaller(h,key)).toBe(false);
    expect(verifiedMax(h,key)).toBe(false);
  }
  expect(verifiedMax(new Headers(),"provider")).toBe(false);
  expect(internalCaller(new Headers(),"internal")).toBe(false);
});
test("assignment matches original button, request, delivery and organization",async()=>{
  expect(await callbackOrg(fixture(),assignment,"assign")).toBe("org");
  for (const diff of [{source:"telegram"},{chat_id:24},{message_id:"other"},{executor_id:"other"},{request_id:"other"}]) {
    expect(await callbackOrg(fixture(),{...assignment,...diff},"assign")).toBeNull();
  }
  expect(await callbackOrg(fixture(false,"other"),assignment,"assign")).toBeNull();
});
test("invoice can only follow an offered route",async()=>{
  for (const action of ["select","confirm","cancel"]) {
    expect(await callbackOrg(fixture(true),{...invoice,action},"invoice")).toBe("org");
  }
  for (const diff of [{action:"other"},{choice:"to"},{choice:"other"},{chat_id:55},{message_id:33}]) {
    expect(await callbackOrg(fixture(true),{...invoice,...diff},"invoice")).toBeNull();
  }
  expect(await callbackOrg(fixture(true,"other"),invoice,"invoice")).toBeNull();
});

import { maxDocumentPath } from "../supabase/functions/_shared/maxDocument";
test("MAX accepts only project documents linked to the request folder",()=>{
  const base="https://crm.invalid";
  const root=base+"/storage/v1/object/public/request-documents/";
  const path=(url:string)=>maxDocumentPath(url,base,"r","123");
  expect(path(root+"r/a%20b.pdf")).toBe("r/a b.pdf");
  expect(path(root+"123/file.pdf")).toBe("123/file.pdf");
  for (const value of ["foreign/f.pdf","r/%2e%2e/f.pdf","r/..","r/%252F","r/%5c","r/f%2fp","r/x/y"]) {
    expect(path(root+value)).toBeNull();
  }
  expect(path(root.replace("crm.invalid","other.invalid")+"r/f")).toBeNull();
});

import { telegramEditor } from "../supabase/functions/_shared/verifiedCallback";
test("Telegram requires a linked account, matching chat and CRM rights",async()=>{
  const db = {
    from(table:string) {
      let value:unknown;
      return {
        select(){return this;},
        eq(_key:string,v:unknown){value=v;return this;},
        maybeSingle(){return {data:table==="profiles" ? (value===98 ? {id:"u"} : null) :
          (value==="org" ? {chat_id:"12",invoice_chat_id:"13"} : null)};},
      };
    },
    rpc(name:string){return {data:name==="user_can_edit_requests" || name==="user_has_org_access"};},
  };
  expect(await telegramEditor(db,"org",98,13,true)).toBe(true);
  expect(await telegramEditor(db,"other",98,13,true)).toBe(false);
  expect(await telegramEditor(db,"org",99,13,true)).toBe(false);
  expect(await telegramEditor(db,"org",98,12,true)).toBe(false);
  expect(await telegramEditor({...db,rpc:()=>({data:false})},"org",98,13,true)).toBe(false);
  expect(await telegramEditor(db,"org",98,12,false,{created_by:"other"})).toBe(false);
  expect(await telegramEditor(db,"org",98,12,false,{created_by:"u"})).toBe(true);
});
