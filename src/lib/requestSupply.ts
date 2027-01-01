import { requestCoverage, type WarehouseInsight } from "./warehouseIntelligence";
type Item={id:string;name:string;quantity:number|null;unit:string|null;price:number};
type Movement={product_id:string;warehouse_id:string;type:string;quantity:number};
type Receipt={request_item_id:string|null;accepted_qty:number;unit:string};
export type SupplyOptions={
 links:{id:string;item:string;order:string|null;qty:number;stale:boolean}[];
 orders:{id:string;name:string;qty:number;status:string}[];
 balances:{id:string;product:string;name:string;unit:string;qty:number;batch:string}[];
};
export type Snapshot={options?:SupplyOptions;items:Item[];moves:Movement[];receipts:Receipt[];status:string;arrived:boolean;reserved:boolean;product:string|null};
const unit=(s:string|null)=>s?.trim().toLowerCase().replace(/\.$/,"");
const clean=(n:number)=>Number(n.toPrecision(14));
export function calculateCoverage(stock:WarehouseInsight[],snap:Snapshot){
 const transit=["В пути","Доставлено в ТК"].includes(snap.status.trim())&&!snap.arrived;
 const rows=stock.map(item=>{
  const matches=snap.items.filter(l=>l.name===item.name&&l.quantity===item.quantity&&unit(l.unit)===unit(item.unit));
  const line=matches[0];
  const product=item.product_id;
  const q=Number(item.quantity);
  let issue="";
  if(!product||item.match_count!==1||!item.object_id||!unit(item.unit)||unit(item.unit)!==unit(item.product_unit)||!(q>0)||!item.warehouses.length)
   issue="Проверьте номенклатуру, склады, количество и единицу";
  if(snap.items.length&&(matches.length!==1||snap.items.length!==stock.length))issue="Нужна сверка строк заявки";
  const receipts=snap.receipts.filter(r=>r.request_item_id===(line?.id??null));
  if(snap.receipts.some(r=>r.request_item_id===null?snap.items.length>0:!snap.items.some(l=>l.id===r.request_item_id))||
    receipts.some(r=>unit(r.unit)!==unit(item.unit)))issue="Проверьте привязку приёмки";
  const accepted=clean(receipts.reduce((v,r)=>v+r.accepted_qty,0));
  const moves=snap.moves.filter(m=>m.product_id===product);
  const reserves=new Map<string,number>();
  for(const m of moves)if(m.type!=="IN_TRANSIT")reserves.set(m.warehouse_id,clean((reserves.get(m.warehouse_id)??0)+(m.type==="RESERVE"?1:-1)*m.quantity));
  let reserve=0;
  for(const [id,n] of reserves){
   if(!n)continue;
   const w=item.warehouses.find(w=>w.id===id);
   if(!w||w.object_id!==item.object_id||n<0||n>w.reserved||n>w.actual)issue="Требуется сверка резерва";
   reserve+=n;
  }
  if(snap.reserved&&(!snap.product||(snap.product===product&&!reserve)))issue="Проверьте резерв заявки";
  const shipments=moves.filter(m=>m.type==="IN_TRANSIT");
  if(transit&&accepted<q&&shipments.length!==1)issue="Уточните объём в пути";
  if((reserve||transit&&shipments.length)&&stock.filter(i=>i.product_id===product).length>1)issue="Распределите обеспечение между строками";
  const road=transit&&shipments.length===1?clean(Math.max(0,shipments[0].quantity-accepted)):0;
  if(accepted>q||clean(accepted+reserve+road)>q||road>0&&reserve>0)issue="Возможно пересечение поставки и резерва";
  const links=snap.options?.links??[];
  const mine=links.filter(l=>l.item===line?.id);
  const ordered=mine.reduce((v,l)=>v+(l.order?Number(l.qty):0),0);
  const held=mine.reduce((v,l)=>v+(!l.order?Number(l.qty):0),0);
  if(mine.some(l=>l.stale)||links.some(l=>!snap.items.some(x=>x.id===l.item)))
   issue="Данные изменились. Снимите старую привязку и подтвердите остаток заново";
  if(held&&reserve)issue="Сверьте резерв ТМЦ и старый склад";
  reserve+=held;
  if(clean(accepted+reserve+road+ordered)>q)issue="Проверьте заказ и движения";
  const gap=clean(Math.max(0,q-clean(accepted+reserve+road+ordered)));
  return {item,lineId:line?.id,ordered,held,q,accepted,reserve,road,gap,issue,price:line?.price};
 });
 // Received goods can also be present in free stock. Never suggest using them twice.
 const plans=requestCoverage(rows.map(r=>({...r.item,quantity:r.issue?null:r.gap,
  warehouses:rows.some(x=>x.item.product_id===r.item.product_id&&(x.accepted>0||x.held>0||x.issue))
   ?r.item.warehouses.map(w=>({...w,available:0})):r.item.warehouses})));
 return rows.map((r,i)=>({...r,plan:plans.get(i)}));
}
