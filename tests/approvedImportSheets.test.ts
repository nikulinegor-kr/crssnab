import { describe, expect, test } from "bun:test";
import { resolveApprovedSheet } from "../supabase/functions/import-sheets-data/approvedSheets";

const ORG_A = "00000000-0000-0000-0000-00000000000a";
const ORG_B = "00000000-0000-0000-0000-00000000000b";
const SHEET_A = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const SHEET_B = "1ZyXwVuTsRqPoNmLkJiHgFeDcBa543210";
const approved = [
  { organization_id: ORG_A, spreadsheet_id: SHEET_A },
  { organization_id: ORG_B, spreadsheet_id: SHEET_B },
];

describe("импорт только из утверждённых Google-таблиц", () => {
  test("таблица, закреплённая за организацией, разрешена", () => {
    expect(resolveApprovedSheet(approved, ORG_A, SHEET_A)).toBe(SHEET_A);
  });

  test("таблица другой организации и произвольная таблица отклоняются", () => {
    expect(resolveApprovedSheet(approved, ORG_A, SHEET_B)).toBeNull();
    expect(resolveApprovedSheet(approved, ORG_A, "1NotApprovedSheetIdentifier000000")).toBeNull();
  });

  test("пустой список, чужой формат и путь вместо идентификатора отклоняются", () => {
    expect(resolveApprovedSheet([], ORG_A, SHEET_A)).toBeNull();
    expect(resolveApprovedSheet(null, ORG_A, SHEET_A)).toBeNull();
    expect(resolveApprovedSheet(approved, ORG_A, `${SHEET_A}/values/A1?x=`)).toBeNull();
    expect(resolveApprovedSheet(approved, ORG_A, undefined)).toBeNull();
  });
});
