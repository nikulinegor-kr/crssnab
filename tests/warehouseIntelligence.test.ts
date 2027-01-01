import { expect, test } from "bun:test";
import { requestCoverage, warehouseSuggestions, type WarehouseInsight } from "../src/lib/warehouseIntelligence";
const item:WarehouseInsight={name:"Болт",quantity:10,unit:"шт",product_unit:"шт",product_id:"p",match_count:1,object_id:"o",min_stock:2,warehouses:[
 {id:"a",name:"Объект",object_id:"o",actual:5,reserved:2,available:3,last_movement:null},
 {id:"b",name:"База",object_id:null,actual:8,reserved:3,available:5,last_movement:null},
 {id:"c",name:"Другой",object_id:null,actual:9,reserved:4,available:5,last_movement:null}
]};
test("transfers cover only unmet need using unreserved stock",()=>{
 expect(warehouseSuggestions(item).map(x=>x.quantity)).toEqual([5,2]);
});
test("ambiguous products, incompatible units and missing destination are not transferred",()=>{
 for(const patch of [{match_count:2},{product_unit:"кг"},{object_id:null},{quantity:0}])
  expect(warehouseSuggestions({...item,...patch})).toEqual([]);
});

test("repeated lines share local and remote free quantities",()=>{
 const rows=requestCoverage([item,item]);
 expect([...rows.values()].map(r=>[r.local,r.shortage,r.missing])).toEqual([[3,7,0],[0,10,7]]);
 expect(rows.get(1)?.moves.map(m=>m.quantity)).toEqual([3]);
});
test("multiple local warehouses cover demand together without guessing a destination",()=>{
 const warehouses=item.warehouses.map(w=>w.id==="b"?{...w,object_id:"o"}:w);
 expect(requestCoverage([{...item,warehouses}]).get(0)).toEqual({local:8,shortage:2,missing:2,moves:[]});
});
test("unknown quantities and incompatible units never produce purchase estimates",()=>{
 expect(requestCoverage([{...item,quantity:null},{...item,unit:"кг"},{...item,match_count:2}]).size).toBe(0);
});
