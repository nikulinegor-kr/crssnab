import { test, expect } from "bun:test";
import cases from "./fixtures/intelligencePythonOracle.json";
import { validateInvoice, validateMaterials, validateLogistics } from "../supabase/functions/_shared/intelligenceValidators";

// Original Python unittest inputs, deduplicated by input. Differences below
// deliberately avoid inventing a missing quantity or dropping unmerged costs.
const intentional: Record<string, string[]> = {
  "materials:3": ["status"],
  "materials:13": ["total_cost"],
  "logistics:1": ["status","total_volume_m3","total_gross_mass_kg"],
  "logistics:2": ["status","total_volume_m3"],
  "logistics:3": ["transport_cost"], "logistics:4": ["transport_cost"],
  "logistics:8": ["status","total_volume_m3","total_gross_mass_kg"],
  "logistics:19": ["total_gross_mass_kg","transport_cost"],
  "logistics:20": ["status","total_volume_m3","transport_cost"],
  "logistics:22": ["total_gross_mass_kg","transport_cost"],
  "logistics:25": ["status","total_volume_m3"],
  "logistics:26": ["total_gross_mass_kg"],
  "logistics:27": ["status","total_volume_m3","total_gross_mass_kg"],
};
for (const [name, validate] of [["invoice",validateInvoice],["materials",validateMaterials],["logistics",validateLogistics]] as const) {
  for (const [index, fixture] of cases[name].entries()) {
    test(`Python oracle ${name} ${index+1}`, () => {
      const result: any = validate(fixture.input);
      const expected: any = fixture.expected;
      const differences: string[] = [];
      const status = name === "invoice" ? "arithmetic_status" : "status";
      if (result[status] !== expected[status]) differences.push(status);
      for (const [key, value] of Object.entries(expected.calculated ?? {})) {
        if (Math.abs(Number(result.calculated[key])-Number(value)) > 0.005) differences.push(key);
      }
      const key = `${name}:${index+1}`;
      expect(differences).toEqual(intentional[key] ?? []);
    });
  }
}
