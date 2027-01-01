import {expect,test} from "bun:test";
import {calculateCoverage,type Snapshot} from "../src/lib/requestSupply";
const item={name:"Цепи",quantity:10,unit:"шт",product_unit:"шт",product_id:"p",match_count:1,object_id:"o",min_stock:null,warehouses:[
 {id:"w",name:"База",object_id:"o",actual:5,reserved:3,available:2,last_movement:null}]};
const reserve={product_id:"p",warehouse_id:"w",type:"RESERVE",quantity:3};
const snap:Snapshot={items:[{id:"i",name:"Цепи",quantity:10,unit:"шт",price:30}],moves:[reserve],receipts:[],status:"В работе",arrived:false,reserved:true,product:"p"};
test("own reserve and free balance counted once",()=>{
 const r=calculateCoverage([item],snap)[0];
 expect([r.issue,r.reserve,r.gap,r.plan?.shortage]).toEqual(["",3,7,5]);
});
test("partial receipt reduces transit and never reuses free receipts",()=>{
 const r=calculateCoverage([item],{...snap,reserved:false,status:"В пути",moves:[{...reserve,type:"IN_TRANSIT",quantity:7}],receipts:[{request_item_id:"i",unit:"шт",accepted_qty:4}]})[0];
 expect([r.issue,r.accepted,r.road,r.gap,r.plan?.shortage]).toEqual(["",4,3,3,3]);
});
test("conflicting or repeated rows require review",()=>{
 expect(calculateCoverage([item,item],{...snap,items:[]}).every(r=>!!r.issue)).toBe(true);
 expect(calculateCoverage([item],{...snap,moves:[]})[0].issue).toBeTruthy();
});
