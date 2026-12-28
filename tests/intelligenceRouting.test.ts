import { test, expect } from "bun:test";
import { intelligenceDomains, intelligenceGuidance, routeIntelligence } from "../supabase/functions/_shared/intelligenceRouting";

test("explicit actions take priority over text", () => {
  expect(routeIntelligence("parse_invoice", "доставка")).toBe("finance");
  expect(routeIntelligence("supplier_letter", "счёт")).toBe("documents");
  expect(routeIntelligence("summary", "")).toBe("executive");
});
test("routes representative questions with a safe fallback", () => {
  for (const [question, domain] of [
    ["Проверь НДС", "finance"], ["Когда отгрузка?", "logistics"],
    ["Сравни поставщиков", "procurement"], ["Рассчитай массу", "materials"],
    ["Переведи на китайском", "international"], ["Найди регламент", "knowledge"],
    ["Что дальше?", "crm"],
  ] as const) expect(routeIntelligence("chat", question)).toBe(domain);
});
test("guidance does not grant tools or permissions", () => {
  for (const domain of Object.keys(intelligenceDomains) as (keyof typeof intelligenceDomains)[]) {
    expect(intelligenceGuidance(domain)).toContain("только предоставленные инструменты");
  }
});
