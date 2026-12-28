// Pipe local supabase status -o json into this script on a disposable stack only.
import { createClient } from "@supabase/supabase-js";
import { readStatementFile } from "../src/lib/materialFile";
import assert from "node:assert/strict";
const cfg = JSON.parse(await Bun.stdin.text());
assert.equal(cfg.API_URL, "http://127.0.0.1:54321");
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin = createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,options);
const bucket = "material-statements";
async function member() {
  const email = crypto.randomUUID()+"@example.org", password = crypto.randomUUID()+"Az1!";
  const {error} = await admin.auth.admin.createUser({email,password,email_confirm:true});
  if (error) throw Error(error.message);
  const db = createClient(cfg.API_URL,cfg.ANON_KEY,options);
  const login = await db.auth.signInWithPassword({email,password});
  assert.ok(login.data.user);
  const org = crypto.randomUUID();
  await admin.from("organizations").insert({id:org,name:"Storage fixture"}).throwOnError();
  await admin.from("user_organizations").insert({organization_id:org,user_id:login.data.user.id,role:"admin"}).throwOnError();
  return {db,org,files:db.storage.from(bucket)};
}
const a = await member(), b = await member();
const object = crypto.randomUUID();
const path = a.org+"/files/"+object+"/fixture.txt";
const upload = await a.files.upload(path, new Blob(["fixture"],{type:"text/plain"}));
if (upload.error) throw Error(upload.error.message);
assert.equal(await (await a.files.download(path)).data?.text(),"fixture");
const signed = await a.files.createSignedUrl(path,60);
assert.ok(signed.data);
assert.equal(await (await fetch(signed.data.signedUrl)).text(),"fixture");
const legacy = a.files.getPublicUrl(path).data.publicUrl;
for (const url of [legacy, signed.data.signedUrl]) {
  assert.equal(await (await readStatementFile(a.db,url,a.org,object)).text(),"fixture");
  await assert.rejects(readStatementFile(b.db,url,a.org,object));
  await assert.rejects(readStatementFile(a.db,url,a.org,crypto.randomUUID()));
}
const publicRead = await fetch(a.files.getPublicUrl(path).data.publicUrl);
assert.ok([400,403,404].includes(publicRead.status));
async function denied(files: typeof a.files) {
  assert.ok((await files.download(path)).error);
  assert.ok((await files.createSignedUrl(path,60)).error);
  assert.ok((await files.upload(path+".other",new Blob(["blocked"]))).error);
}
await denied(b.files);
await admin.from("user_organizations").update({is_active:false}).eq("organization_id",a.org).throwOnError();
await denied(a.files);
await assert.rejects(readStatementFile(a.db,legacy,a.org,object));
await assert.rejects(readStatementFile(a.db,signed.data.signedUrl,a.org,object));
console.log("Existing signed URL HTTP status after revocation", (await fetch(signed.data.signedUrl)).status);
console.log("PASS local Auth, upload, download, signed URL, public denial, tenant isolation, revocation");
