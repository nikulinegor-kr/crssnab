import { expect, test } from "bun:test";
import { reviewMaterialStatement } from "../src/lib/materialStatementReview";
test("review identifies incomplete rows without editing the worksheet", () => {
  const row = { name:"Труба",quantity:2,unit:"м",standard:null,type_mark:null,item_type:"material" };
  const rows = [Object.freeze(row),Object.freeze({...row,name:"",quantity:null,unit:" "})];
  expect(reviewMaterialStatement(rows)).toEqual({
    count:2,issues:[{index:1,name:"",messages:["Нет наименования.","Проверьте количество.","Укажите единицу измерения."]}],
  });
});
