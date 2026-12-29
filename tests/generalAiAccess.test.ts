import { test, expect } from "bun:test";
import { generalAiOrganization } from "../supabase/functions/_shared/generalAiAccess";
const org = "10000000-0000-4000-8000-000000000001";
const user = "20000000-0000-4000-8000-000000000001";
function client(members: string[], allowed = true) {
  const chain: any = { select: () => chain, eq: () => chain, limit: async () => ({ data: members.map(organization_id => ({ organization_id })), error: null }),
    maybeSingle: async () => ({ data: null, error: null }) };
  return { from: () => chain, rpc: async (name: string) => ({ data: name === "user_has_permission" ? allowed : true, error: null }) };
}
test("legacy chat resolves only an unambiguous active organization", async () => {
  expect(await generalAiOrganization(client([org]),user,undefined)).toBe(org);
  await expect(generalAiOrganization(client([org, user]),user,undefined)).rejects.toThrow();
  await expect(generalAiOrganization(client([]),user,undefined)).rejects.toThrow();
});
test("legacy chat requires permission even with an explicit organization", async () => {
  await expect(generalAiOrganization(client([org],false),user,org)).rejects.toThrow();
  await expect(generalAiOrganization(client([org]),user,"invalid")).rejects.toThrow();
});
