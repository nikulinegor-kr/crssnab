import { test, expect } from "bun:test";
import { kpStoragePath, receiptStoragePath, requireAiOrganization } from "../supabase/functions/_shared/aiOrganizationAccess";
import { MaterialAccessError } from "../supabase/functions/_shared/materialStatementAccess";

const org = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
const base = "https://example.supabase.co";
const url = `${base}/storage/v1/object/public/material-statements/${org}/kp/123_file.pdf`;
test("KP files must be in the caller organization and KP folder", () => {
  expect(kpStoragePath(url, base, org)).toBe(`${org}/kp/123_file.pdf`);
  for (const bad of [url.replace(base, "https://evil.test"), url.replace("/kp/", "/other/"),
    url.replace(org, user), url.replace("123_file.pdf", "../file.pdf"),
    url.replace("123_file.pdf", "%2e%2e/file.pdf"), url.replace("123_file.pdf", "a%2fb.pdf")])
    expect(() => kpStoragePath(bad, base, org)).toThrow(MaterialAccessError);
});
test("AI organization permission failures stop before model access", async () => {
  for (const result of [{ data: false, error: null }, { data: null, error: Error("offline") }]) {
    const calls: string[] = [];
    const db = { rpc: async (name: string) => { calls.push(name); return result; } };
    await expect(requireAiOrganization(db, user, org, "analytics.dashboard")).rejects.toBeInstanceOf(MaterialAccessError);
    expect(calls).toEqual(["user_has_org_access"]);
  }
});
test("explicit parent denial is enforced", async () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { allowed: false }, error: null }) };
  const db = { rpc: async (name: string) => ({ data: name !== "user_is_org_admin", error: null }), from: () => chain };
  await expect(requireAiOrganization(db, user, org, "analytics.dashboard")).rejects.toBeInstanceOf(MaterialAccessError);
});

test("receipt links are confined to the organization's receipt folder", () => {
  const receipt = `${base}/storage/v1/object/sign/request-documents/receipts/${org}/2026-12/file.pdf?token=opaque`;
  expect(receiptStoragePath(receipt, base, org)).toBe(`receipts/${org}/2026-12/file.pdf`);
  for (const bad of [receipt.replace(base, "https://evil.test"), receipt.replace(org, user),
    receipt.replace("file.pdf", "../file.pdf"), receipt.replace("file.pdf", "a%2fb.pdf")])
    expect(() => receiptStoragePath(bad, base, org)).toThrow(MaterialAccessError);
});
