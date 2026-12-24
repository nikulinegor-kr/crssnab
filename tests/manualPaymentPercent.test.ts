import { describe, expect, test } from "bun:test";
import { parseManualPaymentPercent } from "../src/lib/manualPaymentPercent";

describe("manual payment percentage", () => {
  test("accepts custom percentages as well as quick presets", () => {
    for (const value of [0, 1, 25, 30, 50, 75, 100]) {
      expect(parseManualPaymentPercent(String(value))).toBe(value);
    }
  });
  test("rejects empty, invalid and out-of-range values without silently changing them", () => {
    for (const value of ["", " ", "-1", "101", "NaN", "25.5", "1e2"]) {
      expect(parseManualPaymentPercent(value)).toBeNull();
    }
  });
  test("accepts manual prepayment independently of actual payment", () => {
    expect(parseManualPaymentPercent("35")).toBe(35);
    expect(parseManualPaymentPercent("75")).toBe(75);
    expect(parseManualPaymentPercent("0")).toBe(0);
    expect(parseManualPaymentPercent("100")).toBe(100);
  });
});