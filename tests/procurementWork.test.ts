import { expect, test } from "bun:test";
import { procurementActions, matchCrmSuppliers, comparableOfferOrder } from "../supabase/functions/_shared/procurementWork";

test("closed and archived requests never enter the queue",()=>{
 for(const r of [{status:"Доставлено"},{status:"В работе",archived:true},{status:"Отменено"}])
  expect(procurementActions(r,[],null,"2026-12-31")).toEqual([]);
});
test("partial receipts only flag outstanding lines; unknown is not zero",()=>{
 const lines=[{id:"a",quantity:5},{id:"b",quantity:3}];
 const r={status:"Иной статус",actual_arrival_date:"2026-12-30"};
 expect(procurementActions(r,lines,[{request_item_id:"a",accepted_qty:5,defect_qty:0}],"2026-12-31")[0].reason).toContain("1");
 expect(procurementActions(r,lines,[{request_item_id:"a",accepted_qty:5,defect_qty:0},{request_item_id:"b",accepted_qty:3,defect_qty:0}],"2026-12-31")).toEqual([]);
 expect(procurementActions({status:"Иной статус"},lines,null,"2026-12-31")).toEqual([]);
});
test("only reliable active catalogue matches are suggested",()=>{
 const s={id:"1",name:"Поставщик",category:"",nomenclature:"Цепи CAT160",city:null,phone:null,email:null,reliability:"Надёжный",status:"Активный"};
 expect(matchCrmSuppliers("Цепи CAT160",[s,{...s,id:"2",status:"Архив"}]).map(x=>x.id)).toEqual(["1"]);
});
test("no false price comparison across currencies or units",()=>{
 const a={name:"A",price:10,currency:"RUB",unit:"шт",match:"exact"};
 expect(comparableOfferOrder([a,{...a,name:"B",price:5}]).cheapest?.name).toBe("B");
 expect(comparableOfferOrder([a,{...a,currency:"USD"}]).cheapest).toBeNull();
 expect(comparableOfferOrder([a,{...a,unit:"комплект"}]).cheapest).toBeNull();
});
