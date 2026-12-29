import { expect, test } from "bun:test";
import { extractOfferPricing } from "../src/lib/requestOfferPricing";
import { compareSavedOffer } from "../supabase/functions/_shared/invoiceComparison";
const line = { article:"A", name:"Насос", quantity:"2", unit_price:"100.25", discount:"2", price_includes_vat:false };
const source = { tax:{mode:"vat",rate:"20"},items:[line] };
test("retains exact prices of recognized offers for invoice comparison", () => {
  const pricing = extractOfferPricing(source);
  expect(pricing.items).toEqual([line]);
  const invoice = { currency:"RUB", ...pricing, source_totals:{gross:"238.20"} };
  expect(compareSavedOffer(invoice,{currency:"RUB",...pricing},"238.20",true).commercial_gross).toBe("0.00");
});
test("partial recognition does not create a partial priced basket or invent tax", () => {
  expect(extractOfferPricing({...source,items:[line,{...line,quantity:null}]})).toEqual({});
  expect(extractOfferPricing({...source,tax:{mode:"unknown",rate:null}})).toEqual({});
  expect(extractOfferPricing({...source,items:[{...line,price_includes_vat:null}]})).toEqual({});
});
