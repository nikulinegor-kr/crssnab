import { test, expect } from "bun:test";
import { possibleInvoiceDuplicate } from "../supabase/functions/_shared/invoiceDuplicates";
const a = { supplier_inn: "1234567890", invoice_number: "№ 001-А", invoice_date: "2026-12-01" };
test("matches only the same supplier, number and compatible date", () => {
  expect(possibleInvoiceDuplicate(a, { ...a, invoice_number: "001-а" })).toBe("same_identity");
  expect(possibleInvoiceDuplicate(a, { ...a, invoice_number: "1-А" })).toBeNull();
  expect(possibleInvoiceDuplicate(a, { ...a, invoice_date: "2026-12-02" })).toBeNull();
  expect(possibleInvoiceDuplicate(a, { ...a, supplier_inn: "0987654321" })).toBeNull();
  expect(possibleInvoiceDuplicate(a, { ...a, invoice_date: null })).toBe("date_unknown");
});
