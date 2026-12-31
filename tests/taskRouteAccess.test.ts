import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// The hook module imports the browser client, so load only its pure resolver.
const source = readFileSync(new URL("../src/hooks/useUserPermissions.ts", import.meta.url), "utf8");
const start = source.indexOf("export const resolvePermission");
const body = source.slice(start, source.indexOf("export const useUserPermissions"));
const js = new Bun.Transpiler({ loader: "ts" }).transformSync(body.replace("export const", "const") + "\nreturn resolvePermission;");
const resolvePermission = new Function(js)() as (k: string, p: Record<string, boolean>, a: boolean, pl: boolean) => boolean;

test("tasks follow the planner flag, not a stored key without a checkbox", () => {
  expect(resolvePermission("planner.access", { "planner.access": false, planner: false }, false, true)).toBe(true);
  expect(resolvePermission("planner.access", {}, false, true)).toBe(true);
  expect(resolvePermission("planner.access", { "planner.access": true }, false, false)).toBe(false);
});

test("section keys keep stored rights", () => {
  expect(resolvePermission("crm.requests", { "crm.requests": true }, false, false)).toBe(true);
  expect(resolvePermission("crm.requests", { crm: false, "crm.requests": true }, false, false)).toBe(false);
  expect(resolvePermission("ai.use", {}, false, true)).toBe(false);
});
