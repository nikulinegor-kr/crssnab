import { test } from "bun:test";
import assert from "node:assert/strict";
import { explicitPriority, referenceMatches, suggestedPriority, voiceEditTargets } from "../supabase/functions/_shared/requestIntake.ts";

test("priority requires evidence and respects explicit wording", () => {
  assert.equal(suggestedPriority("Техника простаивает из-за аварии")?.value, "Аварийно");
  assert.equal(suggestedPriority("Срочно нужны фильтры")?.value, "Приоритетно");
  assert.equal(suggestedPriority("Неотложно нужны фильтры")?.value, "Приоритетно");
  assert.equal(suggestedPriority("Нет аварии. Плановая закупка"), null);
  assert.equal(explicitPriority("Срочно нужны фильтры, поставь приоритет плановый"), "Планово");
});
test("voice corrections target only the named field", () => {
  assert.deepEqual(voiceEditTargets("Поменяй количество на пять").fields, ["quantity"]);
  assert.equal(voiceEditTargets("Поменяй количество на пять").quantity, 5);
  assert.equal(voiceEditTargets("Поставь приоритет плановый").priority, "Планово");
  assert.deepEqual(voiceEditTargets("Назначь другого исполнителя").fields, ["executor"]);
  assert.deepEqual(voiceEditTargets("Нужно пять фильтров на объект").fields, []);
});
test("reference matching retains ambiguity", () => {
  const refs=[{id:"1",name:"Иванов Петр"},{id:"2",name:"Иванов Сергей"}];
  assert.deepEqual(referenceMatches("заявитель Иванов",refs).sort(),["1","2"]);
  assert.deepEqual(referenceMatches("заявитель Иванов Петр",refs),["1"]);
  assert.deepEqual(referenceMatches("неизвестный",refs),[]);
  assert.deepEqual(referenceMatches("контракт 12345",[{id:"x",name:"Объект",contract_number:"12345"}]),["x"]);
});
