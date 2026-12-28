import { expect, test } from "bun:test";
import { executeIntelligenceTool } from "../supabase/functions/_shared/intelligenceTools";
const org = "10000000-0000-4000-8000-000000000001";
const user = "20000000-0000-4000-8000-000000000001";
const object = "30000000-0000-4000-8000-000000000001";
function fixture(options: { denied?: string; objectFound?: boolean } = {}) {
  const queries: Array<{ table: string; filters: Array<[string, unknown]> }> = [];
  const db = {
    rpc: async (name: string, args: any) => ({ error: null, data: name === "user_has_permission" && args._permission_key === options.denied ? false : true }),
    from: (table: string) => {
      const query = { table, filters: [] as Array<[string, unknown]> }; queries.push(query);
      const chain: any = {
        select: () => chain, eq: (key: string, value: unknown) => { query.filters.push([key,value]); return chain; },
        ilike: () => chain, order: () => chain, limit: async () => ({ data: table === "requests" ? [{ id: "existing", description: "Шкаф", status: "Новая заявка" }] : [], error: null }),
        maybeSingle: async () => ({ data: table === "request_objects" && options.objectFound ? { id: object } : null, error: null }),
      };
      return chain;
    },
  };
  return { db, queries };
}
test("denied request permission prevents reads and draft creation", async () => {
  const f = fixture({ denied: "crm.requests" }); const drafts: any[] = [];
  await expect(executeIntelligenceTool(f.db,user,org,"prepare_request",{ description:"Шкаф", quantity:3, unit:"шт" },drafts)).rejects.toThrow();
  expect(drafts).toHaveLength(0); expect(f.queries).toHaveLength(0);
});
test("foreign or missing object cannot be added to a draft", async () => {
  const f = fixture(); const drafts: any[] = [];
  await expect(executeIntelligenceTool(f.db,user,org,"prepare_request",{ description:"Шкаф", quantity:3, unit:"шт", object_id:object },drafts)).rejects.toThrow();
  expect(f.queries[0].filters).toContainEqual(["organization_id",org]); expect(drafts).toHaveLength(0);
});
test("drafts include scoped duplicate suggestions and never write requests", async () => {
  const f = fixture({ objectFound:true }); const drafts: any[] = [];
  const result = await executeIntelligenceTool(f.db,user,org,"prepare_request",{ description:"Шкаф электрический", quantity:3, unit:"шт", object_id:object },drafts);
  expect(result.saved).toBe(false); expect(drafts).toHaveLength(1);
  expect(drafts[0].duplicates).toHaveLength(1);
  expect(f.queries.find(q => q.table === "requests")?.filters).toContainEqual(["organization_id",org]);
});

test("warehouse search requires warehouse permission before reading", async () => {
  const f=fixture({denied:"erp.warehouse"});
  await expect(executeIntelligenceTool(f.db,user,org,"search_warehouse",{query:"Труба"},[])).rejects.toThrow();
  expect(f.queries).toHaveLength(0);
});
test("task search requires planner access", async () => {
  const f=fixture();
  f.db.rpc=async (name:string,args:any)=>({error:null,data:false});
  await expect(executeIntelligenceTool(f.db,user,org,"search_tasks",{query:"Задача"},[])).rejects.toThrow();
  expect(f.queries).toHaveLength(0);
});
