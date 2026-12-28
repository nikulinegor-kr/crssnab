import { test, expect } from "bun:test";
import { safeOffers, safeShipments } from "../supabase/functions/_shared/intelligenceProjection";
test("omits private offer URLs and unknown fields", () => {
  expect(safeOffers([{supplier:"A",total:10,currency:"RUB",url:"secret",bank_account:"secret"}]))
    .toEqual([{supplier:"A",total:10,currency:"RUB"}]);
});
test("filters cross-organization shipment items and removes organization metadata", () => {
  expect(safeShipments([{id:"a",organization_id:"A",shipment_items:[
    {material_name:"x",quantity:1,organization_id:"A"},{material_name:"y",organization_id:"B"}
  ]},{id:"b",organization_id:"B"}],"A")).toEqual([{id:"a",shipment_items:[{material_name:"x",quantity:1}]}]);
});
