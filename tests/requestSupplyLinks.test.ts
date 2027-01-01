import {test,expect} from "bun:test";
import {calculateCoverage,type Snapshot} from "../src/lib/requestSupply";
const item={name:"Цепи",quantity:10,unit:"шт",product_unit:"шт",product_id:"p",match_count:1,object_id:"o",min_stock:null,warehouses:[
 {id:"w",name:"База",object_id:"o",actual:5,reserved:0,available:5,last_movement:null}]};
const link={id:"a",item:"i",order:"l",qty:1,stale:false};
const snap:Snapshot={items:[{id:"i",name:"Цепи",quantity:10,unit:"шт",price:30}],moves:[{product_id:"p",warehouse_id:"w",type:"IN_TRANSIT",quantity:4}],receipts:[{request_item_id:"i",unit:"шт",accepted_qty:2}],status:"В пути",arrived:false,reserved:false,product:"p"};
test("separate outstanding order, QR reservation, shipment and receipt",()=>{
 const r=calculateCoverage([item],{...snap,options:{links:[link,{...link,id:"b",order:null}],orders:[],balances:[]}})[0];
 expect([r.issue,r.accepted,r.reserve,r.ordered,r.road,r.gap]).toEqual(["",2,1,1,2,4]);
});
test("reconcile stale links and exclude unconfirmed drafts",()=>{
 expect(calculateCoverage([item],{...snap,options:{links:[{...link,stale:true}],orders:[],balances:[]}})[0].issue).toBeTruthy();
 expect(calculateCoverage([item],{...snap,options:{links:[],orders:[{id:"l",name:"Цепи",qty:4,status:"draft"}],balances:[]}})[0].ordered).toBe(0);
});
