import { expect, test } from "bun:test";
import { intelligenceRequestIds, intelligenceRequestPath } from "../src/lib/intelligenceRequests";

const first = "3de154d8-b070-4b6b-9dff-2ca151c6608f";
const second = "d045ac7b-6c9d-4453-9a75-bc40f494d450";

test("request selection survives navigation and reload", () => {
  const path = intelligenceRequestPath([first, second, first, "invalid"]);
  expect(path).toBe(`/intelligence?request=${first}&request=${second}`);
  expect(intelligenceRequestIds(path.split("?")[1], ["invalid"])).toEqual([first, second]);
});
test("legacy navigation is supported and URL selection takes precedence", () => {
  expect(intelligenceRequestIds("", [first, null])).toEqual([first]);
  expect(intelligenceRequestIds(`?request=${second}`, [first])).toEqual([second]);
  expect(intelligenceRequestIds("?request=invalid", [first])).toEqual([]);
});
test("selection is bounded to twenty requests", () => {
  const ids = Array.from({length: 25}, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);
  expect(intelligenceRequestIds("", ids)).toHaveLength(20);
});
