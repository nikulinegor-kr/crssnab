import { test, expect } from "bun:test";
import { compareOffers } from "../supabase/functions/_shared/intelligenceComparison";
test("currency comparison preserves missing rates and known costs", () => {
  const result = compareOffers([
    {supplier:"А",currency:"CNY",amount:"10.25",rate:"12.5",extra_cost:"5",incoterm:"fca"},
    {supplier:"Б",currency:"USD",amount:"100"},
  ], "RUB");
  expect(result.offers[0]).toMatchObject({converted:"128.13",known_total:"133.13",incoterm:"FCA"});
  expect(result.offers[1]).toMatchObject({converted:null,known_total:null});
  expect(result.offers[1].warnings).toContain("Не указан курс");
});
test("negative rates and amounts are rejected", () => {
  expect(() => compareOffers([{supplier:"А",currency:"USD",amount:"1",rate:"0"}],"RUB")).toThrow();
  expect(() => compareOffers([{supplier:"А",currency:"RUB",amount:"-1"}],"RUB")).toThrow();
});
import { compareRequestOffers } from "../supabase/functions/_shared/intelligenceComparison";
test("recorded offers are comparable only when scope and terms match", () => {
  const a={supplier:"A",currency:"RUB",total:100,basket:"A × 2",terms:"100%",destination:"N"};
  expect(compareRequestOffers([a,{...a,supplier:"B",total:120}]).comparable).toBe(true);
  expect(compareRequestOffers([a,{...a,currency:"USD"}]).comparable).toBe(false);
  expect(compareRequestOffers([a,{...a,basket:null}]).comparable).toBe(false);
  expect(compareRequestOffers([{...a,total:null}]).offers[0].total).toBeNull();
});
