import { expect, test } from "bun:test";
import { warehouseSuggestions, type WarehouseInsight } from "../src/lib/warehouseIntelligence";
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
