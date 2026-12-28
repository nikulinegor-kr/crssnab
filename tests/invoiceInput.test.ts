import { test, expect } from "bun:test";
import { invoiceInput } from "../supabase/functions/_shared/invoiceInput";
test("recognition accepts local data and spreadsheet text", () => {
  expect(invoiceInput({ file: "data:image/png;base64,YWJj", mode: "all" }).file).toBe("data:image/png;base64,YWJj");
  expect(invoiceInput({ textContent: "a,b", file: "https://example.com" }).file).toBeUndefined();
});
test("recognition rejects URLs and invalid base64", () => {
  for (const file of ["https://example.com/file.png", "data:image/svg+xml;base64,YWJj", "data:image/png;base64,abc", "file:///etc/passwd"])
    expect(() => invoiceInput({ file })).toThrow();
});
test("recognition bounds text size", () => {
  expect(() => invoiceInput({ textContent: "a".repeat(200001) })).toThrow();
});
