import { test, expect } from "bun:test";
import { compareInvoiceBankDetails } from "../supabase/functions/_shared/invoiceBankCheck";
const supplier = { bik: "123456789", bank_account: "12345678901234567890" };
test("flags changes without disclosing bank details", () => {
  expect(compareInvoiceBankDetails({ ...supplier, bik: "987654321" }, supplier)).toEqual({ status: "review", changed: ["bik"] });
  expect(compareInvoiceBankDetails({ ...supplier, bank_account: "1234" }, supplier).status).toBe("undetermined");
  expect(compareInvoiceBankDetails({ ...supplier, bik: "123 456 789" }, supplier).status).toBe("matched");
  expect(compareInvoiceBankDetails(supplier, null).status).toBe("undetermined");
});
