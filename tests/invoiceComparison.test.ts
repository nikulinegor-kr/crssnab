import { test, expect } from "bun:test";
import { compareInvoiceToOffer } from "../supabase/functions/_shared/invoiceComparison";
const line = (price: string, article = "A") => ({ article, quantity: "1", unit_price: price, price_includes_vat: false });
const invoice = { currency: "RUB", tax: { mode: "vat", rate: "22" }, items: [line("684000")], source_totals: { gross: "841800" } };
const offer = { currency: "RUB", tax: { mode: "vat", rate: "22" }, items: [line("674400")] };
test("separates arithmetic and commercial differences without double counting", () => {
  const result = compareInvoiceToOffer(invoice, offer);
  expect(result).toMatchObject({ status: "comparable", reason: null, arithmetic_gross: "7320.00",
    commercial_gross: "11712.00", overall_gross: "19032.00", offer_gross: "822768.00", offer_net: "674400.00", offer_vat: "148368.00", commercial_net: "9600.00" });
  expect(result.lines).toEqual([{ name: "A", quantity: "1.00", invoice_net: "684000.00", offer_net: "674400.00", difference_net: "9600.00", difference_gross: "11712.00" }]);
});
test("does not compare different currencies, taxes, quantities or duplicate articles", () => {
  for (const changed of [
    { ...offer, currency: "USD" },
    { ...offer, tax: { mode: "vat", rate: "20" } },
    { ...offer, items: [{ ...line("1"), quantity: "2" }] },
    { ...offer, items: [line("1"), line("2")] },
    { ...offer, items: [{ ...line("1"), price_includes_vat: null }] },
  ]) expect(compareInvoiceToOffer(invoice, changed).status).toBe("undetermined");
});
test("matches reordered lines and handles VAT inclusive prices", () => {
  const current = { ...invoice, items: [line("100"), line("200", "B")], source_totals: { gross: "366" } };
  const agreed = { ...offer, items: [line("200", "B"), { ...line("122"), price_includes_vat: true }] };
  expect(compareInvoiceToOffer(current, agreed).commercial_gross).toBe("0.00");
});
test("separates a second arithmetic and commercial regression", () => {
  const current = { ...invoice, items: [line("100000")], source_totals: { gross: "128100" } };
  const agreed = { ...offer, items: [line("91000")] };
  const result = compareInvoiceToOffer(current, agreed);
  expect(result.arithmetic_gross).toBe("6100.00");
  expect(result.commercial_gross).toBe("10980.00");
  expect(result.overall_gross).toBe("17080.00");
});
import { compareInvoiceTotalToOffer } from "../supabase/functions/_shared/invoiceComparison";
test("compares legacy totals only with explicit scope confirmation", () => {
  const current = { currency: "RUB", sourceGross: "841800", calculatedGross: "834480" };
  const agreed = { currency: "RUB", total: "822768" };
  expect(compareInvoiceTotalToOffer(current, agreed, false).status).toBe("undetermined");
  expect(compareInvoiceTotalToOffer(current, { ...agreed, currency: "USD" }, true).status).toBe("undetermined");
  expect(compareInvoiceTotalToOffer(current, agreed, true)).toEqual({
    status: "comparable", reason: null, arithmetic_gross: "7320.00", commercial_gross: "11712.00", overall_gross: "19032.00",
  });
});

test("structured offer uses line arithmetic and cannot fall back when its basket differs", async () => {
  const { compareSavedOffer } = await import("../supabase/functions/_shared/invoiceComparison");
  expect(compareSavedOffer(invoice, {...offer,total:"1"}, "834480", true).commercial_gross).toBe("11712.00");
  const incompatible = {...offer,total:"822768",items:[line("674400","OTHER")]};
  expect(compareSavedOffer(invoice,incompatible,"834480",true).status).toBe("undetermined");
  expect(compareSavedOffer(invoice,{...offer,total:"822768",items:[]},"834480",true).status).toBe("undetermined");
  expect(compareSavedOffer(invoice,offer,"834480",false).status).toBe("undetermined");
  expect(compareSavedOffer(invoice,{currency:"RUB",total:"822768"},"834480",true).commercial_gross).toBe("11712.00");
});
