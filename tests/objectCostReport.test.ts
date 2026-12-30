import { expect, test } from "bun:test";
import { buildObjectCosts, costTotals, type CostRequest, type CostEntry } from "../src/lib/objectCostReport";
const request=(id:string,patch:Partial<CostRequest>={}):CostRequest=>({
 id,description:id,object_id:"o",contractor:"Поставщик",executor:"Иван",request_type:"Товар",request_date:"2026-12-01",
 payment_date:"2026-12-15",payment_percent:50,payment_percentage:80,payment_status:null,amount:100,amount_2:200,amount_3:null,
 invoice_number:"A",invoice_number_2:"B",invoice_number_3:null,...patch
});
const filters={objects:[],contract:"",supplier:"",category:"",executor:"",from:"2026-12-01",to:"2026-12-31"};
const obj=[{id:"o",name:"Объект",contract_number:"К-1"}];
test("separate invoice totals and legacy partial payment are estimated",()=>{
 const rows=buildObjectCosts([request("1")],obj,[],filters);
 expect(rows[0].purchased).toBe(300);expect(rows[0].paid).toBe(150);expect(rows[0].outstanding).toBe(150);expect(rows[0].estimated).toBe(true);
});
test("documented payments replace estimates; expenses and refunds do not double count",()=>{
 const entries:CostEntry[]=[
  {id:"p",request_id:"1",kind:"payment",invoice_slot:2,amount:70,entry_date:"2026-12-20",reference:"P"},
  {id:"l",request_id:"1",kind:"logistics",invoice_slot:null,amount:20,entry_date:"2026-12-21",reference:"L"},
  {id:"r",request_id:"1",kind:"refund",invoice_slot:null,amount:10,entry_date:"2026-12-22",reference:"R"}
 ];
 const rows=buildObjectCosts([request("1")],obj,entries,filters);
 expect(rows[0].paid).toBe(70);expect(rows[0].outstanding).toBe(230);expect(rows[0].estimated).toBe(false);
 expect(costTotals(rows).net).toBe(310);
});
test("duplicate invoices are flagged and excluded; filters honor contracts",()=>{
 const rows=buildObjectCosts([request("1"),request("2")],obj,[],{...filters,contract:"К-1"});
 expect(costTotals(rows).purchased).toBe(300);expect(rows[1].duplicateInvoice).toBe(true);
 expect(buildObjectCosts([request("1")],obj,[],{...filters,contract:"Другой"})).toHaveLength(0);
});
test("unknown payment is not treated as paid",()=>{
 const rows=buildObjectCosts([request("1",{payment_percent:null})],obj,[],filters);
 expect(rows[0].outstanding).toBeNull();expect(rows[0].paid).toBe(0);
});
