import { test, expect } from "bun:test";
import { validateLogistics, validateMaterials } from "../supabase/functions/_shared/intelligenceValidators";
test("does not assume a missing cargo count", () => {
  const result = validateLogistics({ cargo: [{ rate: 10, rate_basis: "place" }] });
  expect(result.status).toBe("undetermined");
  expect(result.rows[0].transport_cost).toBeUndefined();
});
test("preserves small cubic volumes before multiplying by count", () => {
  const result = validateLogistics({ cargo: [{ quantity: 3, length: 80, width: 60, height: 110,
    length_unit: "cm", width_unit: "cm", height_unit: "cm", gross_mass: 2, volumetric_coefficient: 250, rate: 10, rate_basis: "kg" }] });
  expect(result.rows[0].total_volume_m3).toBe("1.584");
  expect(result.rows[0].chargeable_mass_kg).toBe("396.00");
  expect(result.rows[0].transport_cost).toBe("3960.00");
});
test("unmerged material rows still contribute to known totals", () => {
  const result = validateMaterials({ items: [{ name: "Pipe", quantity: 2, unit: "pcs", unit_price: 12, merge: false }] });
  expect(result.calculated.total_cost).toBe("24.00");
});
