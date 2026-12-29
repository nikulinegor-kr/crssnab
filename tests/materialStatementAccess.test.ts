import { test, expect } from "bun:test";
import { authorizeMaterialStatement, downloadMaterialPdf, materialStoragePath, MaterialAccessError } from "../supabase/functions/_shared/materialStatementAccess";

const org = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const object = "33333333-3333-4333-8333-333333333333";
const id = "44444444-4444-4444-8444-444444444444";
const user = "55555555-5555-4555-8555-555555555555";
const base = "https://example.supabase.co";
const path = `${org}/2026/${object}/file.pdf`;
const url = `${base}/storage/v1/object/public/material-statements/${path}`;
function fixture(options: { visible?: boolean; member?: boolean; permission?: boolean; admin?: boolean; parent?: boolean; rpcError?: boolean; project?: boolean; fileUrl?: string } = {}) {
  const calls: string[] = [];
  const rows = [{ name: "already purchased", procurement_request_id: "purchase" }];
  const db: any = {
    rpc: async (name: string) => {
      calls.push(name);
      if (options.rpcError) return { error: new Error("unavailable") };
      return { data: name === "user_has_org_access" ? options.member !== false :
        name === "user_has_permission" ? options.permission !== false : options.admin === true, error: null };
    },
    from: (table: string) => {
      calls.push(table);
      const chain: any = {};
      chain.select = () => chain; chain.eq = () => chain;
      chain.maybeSingle = async () => ({ error: null, data: table === "material_statements" ?
        options.visible === false ? null : { id, organization_id: org, object_id: object, file_url: options.fileUrl ?? url, file_type: "pdf" } :
        table === "material_objects" ? options.project === false ? null : { id: object } :
        table === "user_permissions" ? { allowed: options.parent !== false } : null });
      return chain;
    },
    storage: { from: (bucket: string) => ({ download: async (key: string) => {
      calls.push(`download:${bucket}:${key}`);
      return { data: new Blob(["%PDF-1.7 test"]), error: null };
    } }) },
    rows,
  };
  return { db, calls, rows };
}
async function status(promise: Promise<unknown>, expected: number) {
  try { await promise; throw new Error("expected rejection"); }
  catch (e) { expect(e).toBeInstanceOf(MaterialAccessError); expect((e as MaterialAccessError).status).toBe(expected); }
}
test("1 invalid identity rejected before lookup", async () => {
  const { db, calls } = fixture(); await status(authorizeMaterialStatement(db, "", id, base), 400); expect(calls).toEqual([]);
});
test("2 invisible statement", async () => { const {db}=fixture({visible:false}); await status(authorizeMaterialStatement(db,user,id,base),404); });
test("3 body organization and object cannot override stored values", async () => {
  const {db}=fixture(); await status(authorizeMaterialStatement(db,user,id,base,{organizationId:other}),403);
  await status(authorizeMaterialStatement(db,user,id,base,{objectId:other}),403);
});
test("4 missing permission denied", async () => { const {db}=fixture({permission:false}); await status(authorizeMaterialStatement(db,user,id,base),403); });
test("5 parent denial applies to non-admin", async () => { const {db}=fixture({parent:false}); await status(authorizeMaterialStatement(db,user,id,base),403); });
test("6 inactive membership denied", async () => { const {db}=fixture({member:false}); await status(authorizeMaterialStatement(db,user,id,base),403); });
test("7 unavailable permission RPC fails closed", async () => { const {db}=fixture({rpcError:true}); await status(authorizeMaterialStatement(db,user,id,base),503); });
test("8 body path cannot override stored path", async () => { const {db}=fixture(); await status(authorizeMaterialStatement(db,user,id,base,{path:"https://evil.test/a.pdf"}),403); });
test("9 reject external, traversal, wrong tenant and bucket paths", () => {
  for (const bad of [url.replace(base,"https://evil.test"),url.replace(org,other),url.replace(object,other),
    url.replace("file.pdf","../file.pdf"),url.replace("file.pdf","%2e%2e/file.pdf"),url.replace("file.pdf","a%2fb.pdf"),url.replace("material-statements","other")])
    expect(()=>materialStoragePath(bad,base,org,object)).toThrow();
});
test("10 download failure leaves purchased rows intact", async () => {
  const {db,rows}=fixture(); db.storage.from=()=>({download:async()=>({error:Error("offline")})});
  await status(downloadMaterialPdf(db,path),404); expect(rows[0].procurement_request_id).toBe("purchase");
});
test("11 concurrent and repeated prepares never mutate purchased rows", async () => {
  const {db,rows}=fixture(); const before=JSON.stringify(rows);
  await Promise.all([1,2,3].map(async()=>{const {path:p}=await authorizeMaterialStatement(db,user,id,base); await downloadMaterialPdf(db,p);}));
  expect(JSON.stringify(rows)).toBe(before);
});
test("12 administrator and permitted member can read", async () => {
  for(const admin of [true,false]) { const {db}=fixture({admin,parent:admin?false:true});
    expect((await authorizeMaterialStatement(db,user,id,base)).path).toBe(path); }
});
test("13 missing or foreign object denied", async () => { const {db}=fixture({project:false}); await status(authorizeMaterialStatement(db,user,id,base),403); });
test("14 PDF signature and size checked", async () => {
  const {db}=fixture(); db.storage.from=()=>({download:async()=>({data:new Blob(["not a PDF"])})});
  await status(downloadMaterialPdf(db,path),422); await status(downloadMaterialPdf(db,path,2),413);
});
test("15 handlers expose no database writes or service role", async () => {
  for(const name of ["recognize-materials","classify-document"]) {
    const source=await Bun.file(`supabase/functions/${name}/index.ts`).text();
    expect(source).not.toMatch(/SERVICE_ROLE|\.(delete|insert|update|upsert)\s*\(/);
    expect(source).toContain('...PREPARE_FLAGS');
    expect((await import('../supabase/functions/_shared/legacyStatementAccess')).PREPARE_FLAGS.saved).toBe(false);
  }
});

test("unlinked legacy downloads require the caller organization and the legacy path shape", () => {
  const org = "10000000-0000-4000-8000-000000000001";
  const key = "10000000-0000-4000-8000-000000000002";
  const base = "https://storage.example";
  const path = org+"/2026/"+key+"/legacy.pdf";
  const url = base+"/storage/v1/object/public/material-statements/"+path;
  expect(materialStoragePath(url,base,org,null)).toBe(path);
  expect(() => materialStoragePath(url,base,key,null)).toThrow();
  expect(() => materialStoragePath(url.replace("/2026/","/wrong/"),base,org,null)).toThrow();
  expect(() => materialStoragePath(url.replace("legacy.pdf","%2e%2e"),base,org,null)).toThrow();
});
