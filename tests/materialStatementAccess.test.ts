import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  AccessError, bearerToken, parseScopeBody, parseStatementSource,
} from "../supabase/functions/_shared/materialStatementAccess";

const ORG = "00000000-0000-0000-0000-0000000000a1";
const OTHER = "00000000-0000-0000-0000-0000000000b2";
const OBJECT = "00000000-0000-0000-0000-00000000a0b1";
const url = (path: string, bucket = "material-statements", kind = "public") =>
  `https://host.invalid/storage/v1/object/${kind}/${bucket}/${path}`;
const record = (file_url: string | null, file_type = "pdf") =>
  ({ id: "s", organization_id: ORG, object_id: OBJECT, file_url, file_type });
const status = (run: () => unknown) => {
  try { run(); } catch (error) { return error instanceof AccessError ? error.status : -1; }
  return 0;
};

describe("material statement source binding", () => {
  test("accepts both upload layouts of the bound organization and object", () => {
    expect(parseStatementSource(record(url(`${ORG}/2026/${OBJECT}/incoming/1_a.pdf`)))).toBe(`${ORG}/2026/${OBJECT}/incoming/1_a.pdf`);
    expect(parseStatementSource(record(url(`${ORG}/2026/${OBJECT}/x.pdf?token=1`, "material-statements", "sign")))).toBe(`${ORG}/2026/${OBJECT}/x.pdf`);
    expect(parseStatementSource(record(url(`${ORG}/2026/${OBJECT}/x.xlsx`), "xlsx"), ["pdf", "xlsx"])).toBe(`${ORG}/2026/${OBJECT}/x.xlsx`);
  });

  test("rejects anything not bound to the record", () => {
    const bad = [
      null, "", "https://evil.invalid/file.pdf", "file:///etc/passwd",
      url(`${ORG}/2026/${OBJECT}/x.pdf`, "request-documents"),
      url(`${OTHER}/2026/${OBJECT}/x.pdf`),
      url(`${ORG}/2026/${OTHER}/x.pdf`),
      url(`${ORG}/2026/${OBJECT}/../${OBJECT}/x.pdf`),
      url(`${ORG}/2026/${OBJECT}/%2e%2e/x.pdf`),
      url(`${ORG}/2026/${OBJECT}//x.pdf`),
      url(`${ORG}/2026/${OBJECT}/x.exe`),
      url(`${ORG}/${OBJECT}/x.pdf`),
    ];
    for (const value of bad) expect(status(() => parseStatementSource(record(value)))).toBe(422);
    expect(status(() => parseStatementSource(record(url(`${ORG}/2026/${OBJECT}/x.xlsx`), "xlsx")))).toBe(422);
    expect(status(() => parseStatementSource(record(url(`${ORG}/2026/${OBJECT}/x.pdf`), "image"), ["pdf", "xlsx"]))).toBe(422);
  });
});

describe("request envelope", () => {
  test("requires a bearer token", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    for (const value of [null, "", "abc", "Basic abc", "Bearer "]) expect(status(() => bearerToken(value))).toBe(401);
  });

  test("validates identifiers and ignores fileUrl", () => {
    expect(parseScopeBody({ statementId: ORG.toUpperCase(), fileUrl: "https://evil.invalid" })).toEqual({
      statementId: ORG, organizationId: undefined, objectId: undefined,
    });
    for (const body of [null, [], "x", {}, { statementId: "1" }, { statementId: ORG, organizationId: "x" }, { statementId: ORG, objectId: 5 }]) {
      expect(status(() => parseScopeBody(body))).toBe(400);
    }
  });
});

describe("legacy handlers stay read-only", () => {
  test("no service role, row writes or body-supplied URLs in the sources", () => {
    for (const name of ["recognize-materials", "classify-document", "_shared/materialStatementAccess"]) {
      const file = name.startsWith("_") ? `${name}.ts` : `${name}/index.ts`;
      const source = readFileSync(new URL(`../supabase/functions/${file}`, import.meta.url), "utf8");
      for (const banned of ["SERVICE_ROLE", ".delete(", ".update(", ".upsert(", ".insert(", "save_material_statement_rows", "createSignedUrl", "fetch(fileUrl", "fetch(url"]) {
        expect(source.includes(banned)).toBe(false);
      }
    }
  });
});
