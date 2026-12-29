import { test, expect } from "bun:test";
import { reconcileLogistics,calculateFreight } from "../src/lib/logisticsReconciliation";

test("partial shipments and receipts stay separate",()=>{
 const result=reconcileLogistics([{id:"a",name:"Цепи",unit:"шт.",quantity:10}],
  [{material_name:" цепи ",unit:"шт",quantity:6}],
  [{request_item_id:"a",accepted_qty:4,defect_qty:1}]);
 expect(result.lines[0]).toMatchObject({sent:6,accepted:4,defect:1,remaining:4,over:false});
});
test("ambiguous or missing units never silently match",()=>{
 const result=reconcileLogistics([{id:"a",name:"Цепи",unit:"шт",quantity:3},{id:"b",name:"Цепи",unit:"шт",quantity:2}],
  [{material_name:"Цепи",unit:"шт",quantity:1},{material_name:"Цепи",unit:null,quantity:1}],
  [{request_item_id:null,accepted_qty:1,defect_qty:0}]);
 expect(result.unresolved).toBe(3); expect(result.lines[0].sent).toBe(0);
});
test("freight requires a valid supplied tariff",()=>{
 expect(calculateFreight(120,15.5,200)).toBe(2060);
 expect(calculateFreight(-1,10,0)).toBeNull();
});
