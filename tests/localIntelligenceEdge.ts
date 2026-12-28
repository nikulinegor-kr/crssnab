import { intelligenceClaude } from "../supabase/functions/_shared/intelligenceGateway";
// Disposable local Supabase only. Pipe supabase status -o json to this script.
import { selectedRequestDetails } from "../supabase/functions/_shared/intelligenceTools";
import { collectIntelligenceSources, sourceAppendix } from "../supabase/functions/_shared/intelligenceSources";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
const cfg = JSON.parse(await Bun.stdin.text());
assert.equal(cfg.API_URL, "http://127.0.0.1:54321");
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, options);
const client = createClient(cfg.API_URL, cfg.ANON_KEY, options);
const email = crypto.randomUUID()+"@example.org", password = crypto.randomUUID()+"Az1!";
const account = await service.auth.admin.createUser({email,password,email_confirm:true});
assert.ok(account.data.user);
const session = await client.auth.signInWithPassword({email,password});
assert.ok(session.data.session);
const jwt = session.data.session.access_token;
const user_id = account.data.user.id, org = crypto.randomUUID(), other = crypto.randomUUID();
await service.from("organizations").insert([org,other].map(id => ({id,name:"Edge fixture"}))).throwOnError();
await service.from("user_organizations").insert({user_id,organization_id:org,role:"admin"}).throwOnError();
async function call(body: object, expected: number, token = jwt, fn = "ai-intelligence-settings") {
  const response = await fetch(cfg.API_URL+"/functions/v1/"+fn, {
    method:"POST", headers: { apikey:cfg.ANON_KEY, "Content-Type":"application/json",
      ...(token ? {Authorization:"Bearer "+token} : {}) },
    body:JSON.stringify({organizationId:org,...body}),
  });
  assert.equal(response.status,expected,fn+" HTTP "+response.status+" expected "+expected);
  return response.json();
}
const read = {action:"read"};
for (const fn of ["ai-intelligence-settings","recognize-materials","classify-document","extract-material-statement","crss-intelligence","ai-validate-invoice","ai-request-fill"]) {
  await call({},401,"",fn);
}
await call({...read,organizationId:other},403);
const objectId = crypto.randomUUID(), statementId = crypto.randomUUID();
const path = other+"/2026/"+objectId+"/sample.pdf";
await service.from("material_objects").insert({id:objectId,organization_id:other,name:"Foreign project"}).throwOnError();
await service.from("material_statements").insert({
  id:statementId,organization_id:other,object_id:objectId,file_name:"sample.pdf",
  file_url:service.storage.from("material-statements").getPublicUrl(path).data.publicUrl,
}).throwOnError();
for (const fn of ["recognize-materials","classify-document","extract-material-statement"]) {
  await call({organizationId:other,statementId,objectId,path,mime:"application/pdf"},404,jwt,fn);
}
const requests = Array.from({length:21}, (_, i) => ({
  id:crypto.randomUUID(), organization_id:i===20 ? other : org, request_number:"fixture-"+crypto.randomUUID(),
  request_date:new Date().toISOString().slice(0,10),description:"Synthetic pump "+i,
}));
await service.from("requests").insert(requests).throwOnError();
const ids = requests.slice(0,20).reverse().map(r=>r.id);
const selected = await selectedRequestDetails(client,user_id,org,ids);
assert.deepEqual(selected.map(r=>r.id),ids);
const appendix = sourceAppendix(collectIntelligenceSources("search_requests",{},selected));
for (const row of selected) {
  assert.ok(appendix.includes("/requests/"+row.id));
  assert.ok(!("request_number" in row));
}
assert.ok(!appendix.includes(requests[20].id));
await assert.rejects(selectedRequestDetails(client,user_id,org,[ids[0],requests[20].id]),{status:403});
console.log("PASS 20 selected requests, ordered sources, mixed organization denied");
const write = {action:"knowledge",title:"Synthetic",content:"Fixture"};
await call(write,200);
assert.equal((await call(read,200)).knowledge.length,1);
await service.from("ai_intelligence_access").insert({organization_id:org,user_id,domain:"knowledge",allowed:false}).throwOnError();
assert.equal((await call(read,200)).knowledge.length,0);
await call(write,403);
const limits = (amount: number) => service.from("ai_intelligence_limits").upsert({
  organization_id:org, monthly_budget_micro_usd:amount, user_budget_micro_usd:amount,
}).throwOnError();
await limits(10000);
await service.from("ai_intelligence_profiles").insert({
  organization_id:org,profile:"fast",provider:"openai",model:"gpt-6-luna",
  input_micro_usd_per_million:100000,output_micro_usd_per_million:500000,max_output_tokens:2048,
}).throwOnError();
let providerCalls = 0;
const probe = () => intelligenceClaude({
  ledger:service,organizationId:org,userId:user_id,profile:"fast",domain:"crm",maxOutput:64,
  expectedProvider:"openai",expectedReply:"OK",
  providers:{openai:{key:"fixture",models:["gpt-6-luna"]}},
  body:{messages:[{role:"user",content:"OK"}]},
  fetcher:async () => {
    providerCalls++;
    return Response.json({
      choices:[{finish_reason:"stop",message:{content:"OK"}}],
      usage:{prompt_tokens:100,completion_tokens:2},
    });
  },
});
await probe();
const usage = await service.rpc("intelligence_monthly_usage",{p_org:org}).throwOnError();
assert.equal(Number(usage.data[0].charged_micro_usd),11);
assert.equal(Number(usage.data[0].requests),1);
await limits(1);
await assert.rejects(probe(),{status:429});
assert.equal(providerCalls,1);
const request = await service.from("requests").select("updated_at").eq("id",ids[0]).single().throwOnError();
const proposal = await service.from("ai_action_proposals").insert({
  organization_id:org, user_id, request_id:ids[0], request_updated_at:request.data.updated_at,
  payload:{title:"Synthetic AI task",priority:"medium"},
}).select("id,canonical_hash").single().throwOnError();
const confirm = (hash = proposal.data.canonical_hash) => client.rpc("confirm_intelligence_task",{
  p_id:proposal.data.id,p_hash:hash,p_patch:{},
});
assert.ok((await confirm("invalid")).error);
const confirmations = await Promise.all([confirm(),confirm()]);
assert.ok(confirmations.every(result=>!result.error), confirmations.map(r=>r.error?.message).join(" | "));
assert.ok(confirmations[0].data);
assert.equal(confirmations[0].data,confirmations[1].data);
const tasks = await service.from("planner_tasks").select("id").eq("request_id",ids[0]).eq("title","Synthetic AI task").throwOnError();
assert.deepEqual(tasks.data,[{id:confirmations[0].data}]);
console.log("PASS concurrent task confirmation creates one task");
await service.from("user_organizations").update({is_active:false}).eq("organization_id",org).throwOnError();
await call(read,403);
assert.equal((await confirm()).error?.code,"42501");
await assert.rejects(selectedRequestDetails(client,user_id,org,ids),{status:403});
await assert.rejects(probe(),{status:403});
assert.equal(providerCalls,1);
console.log("PASS real PostgreSQL accounting and provider suppression for budget and revocation");
console.log("PASS local Edge authorization and knowledge permissions");
