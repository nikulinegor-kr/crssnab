import { test, expect } from "bun:test";
import fixtures from "./fixtures/intelligenceValidators.json";
import { dec } from "../supabase/functions/_shared/decimal";
import { validateInvoice, validateMaterials, validateLogistics } from "../supabase/functions/_shared/intelligenceValidators";

test("decimal rounding is exact, including negative half values",()=>{
  expect(dec("0.1").add(dec("0.2")).fixed()).toBe("0.30");
  expect(dec("-1.005").fixed()).toBe("-1.01");
  expect(dec("1").div(dec(3)).fixed()).toBe("0.33");
});
for(const [name,validate] of [["invoice",validateInvoice],["materials",validateMaterials],["logistics",validateLogistics]] as const){
  for(const [i,fixture] of fixtures[name].entries()){
    test(`${name} matches Python Decimal reference ${i+1}`,()=>expect(validate(fixture.input)).toEqual(fixture.expected));
  }
}
