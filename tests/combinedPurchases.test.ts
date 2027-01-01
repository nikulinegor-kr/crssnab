import {test,expect} from "bun:test"
import {addRow,groupPurchases,purchaseCsv,priceRequest,type Report} from "../src/lib/combinedPurchases"
import {calculateCoverage} from "../src/lib/requestSupply"
const source={id:"req",site:"Север",siteId:"a",title:"Техобслуживание",status:"В работе"}
const product={id:"p",name:"Фильтр",article:"LF-9009",unit:"шт"}
const stock={product_id:"p",product_unit:"шт",name:"Фильтр",quantity:12,unit:"шт",object_id:"a",match_count:1,min_stock:0,warehouses:[{id:"w",object_id:"a",name:"А",actual:10,reserved:0,available:10,last_movement:null}]}
const snap={status:"В работе",arrived:false,reserved:false,product:null,items:[{id:"l",name:"Фильтр",quantity:12,unit:"шт",price:0}],moves:[],receipts:[{request_item_id:"l",accepted_qty:1,unit:"шт"}],options:{orders:[],balances:[],links:[{id:"x",item:"l",qty:3,order:"o",stale:false},{id:"y",item:"l",qty:4,order:null,stale:false}]}}
function sample(){
 const r:Report={parts:[],review:[]}
 addRow(r,source,calculateCoverage([stock],snap)[0],product)
 return r.parts[0]
}
test("confirmed orders, accepted goods and holds counted once; free stock ignored",()=>{
 expect(sample().buy).toBe(4)
 const r:Report={parts:[],review:[]}
 const row=calculateCoverage([stock],{...snap,status:"В пути",options:undefined,moves:[{product_id:"p",warehouse_id:"w",type:"IN_TRANSIT",quantity:8}]})[0]
 addRow(r,{...source,status:"В пути"},row,product)
 expect(r.parts[0].road).toBe(7)
 expect(r.parts[0].buy).toBe(4)
})
test("split by product and unit; multi-object filter and object drilldown",()=>{
 const a=sample(),b={...a,siteId:"b",line:"b",id:"b",site:"Юг"}
 const parts=[a,b,{...a,line:"c",product:"q",article:"LF-3000"},{...a,line:"d",unit:"уп"}]
 expect(groupPurchases(parts).length).toBe(3)
 expect(groupPurchases(parts,"",true)[0].buy).toBe(8)
 expect(groupPurchases(parts,"b")[0].buy).toBe(4)
 expect(()=>groupPurchases([a,a])).toThrow()
})
test("ambiguous, stale and already billed rows go to review",()=>{
 const r:Report={parts:[],review:[]}
 const row=calculateCoverage([stock],snap)[0]
 addRow(r,source,{...row,issue:"Сверка"},product)
 addRow(r,{...source,status:"Счёт в Бухгалтерии"},row,product)
 addRow(r,source,calculateCoverage([stock],{...snap,options:{...snap.options,links:[{...snap.options.links[0],stale:true}]}})[0],product)
 expect(r.parts.length).toBe(0)
 expect(r.review.length).toBe(3)
})
test("supplier text omits links and objects; escape formula cells and quotes",()=>{
 const list=groupPurchases([{...sample(),title:'=SUM(1;2)"',name:"Фильтр #REQ-001"}])
 const csv=purchaseCsv(list),letter=priceRequest(list)
 expect(csv.includes("'=SUM")).toBe(true)
 expect(csv.includes('/requests?request=req')).toBe(true)
 expect(csv.includes('""')).toBe(true)
 expect(/REQ|Север|SUM|requests/.test(letter)).toBe(false)
 expect(letter.includes("LF-9009")).toBe(true)
})
