import { allocateNeeds, type PlannedStock, type PlannedWarehouse } from "../../supabase/functions/_shared/procurementPlanning";
export type WarehouseAvailability = { id:string; name:string; object_id:string|null; actual:number; reserved:number; available:number; last_movement:string|null };
export type WarehouseInsight = { name:string; quantity:number|null; unit:string|null; product_id:string|null; product_unit:string|null; match_count:number; object_id:string|null; min_stock:number|null; warehouses:WarehouseAvailability[] };
const unitKey=(s:string|null)=>s?.trim().toLowerCase().replace(/\.$/,"")??"";

/** One stock pool per product and warehouse for the entire request. */
export function requestCoverage(items:WarehouseInsight[]) {
 const stock=new Map<string,PlannedStock>();
 const warehouses=new Map<string,PlannedWarehouse>();
 const needs=items.flatMap((item,index)=>{
  const product_id=item.product_id, object_id=item.object_id;
  if(item.match_count!==1||!product_id||!object_id||!unitKey(item.unit)||
    unitKey(item.unit)!==unitKey(item.product_unit)||!Number.isFinite(item.quantity)||
    Number(item.quantity)<=0||!item.warehouses?.length||
    item.warehouses.some(w=>!Number.isFinite(w.available)))return [];
  for(const w of item.warehouses){
   warehouses.set(w.id,{id:w.id,object_id:w.object_id});
   stock.set(product_id+":"+w.id,{product_id,warehouse_id:w.id,warehouse_name:w.name,object_id:w.object_id,available:w.available});
  }
  // Same priority for all rows. Preserve the order of this snapshot.
  return [{id:String(index).padStart(12,"0"),product_id,object_id,quantity:Number(item.quantity),needed_by:"",lead_days:0}];
 });
 const rows=allocateNeeds(needs,[...stock.values()],[...warehouses.values()]);
 const clean=(n:number,qty:number)=>Math.abs(n)<=Number.EPSILON*qty*8?0:Number(n.toPrecision(15));
 return new Map(rows.map(row=>{
  const index=Number(row.id), list=items[index].warehouses;
  const moves=row.moves.map(m=>({
   source:list.find(w=>w.id===m.from.warehouse_id)!,
   target:list.find(w=>w.id===m.to)!,
   quantity:clean(m.qty,row.quantity),productId:row.product_id
  })).filter(m=>m.quantity>0&&m.source&&m.target);
  return [index,{local:clean(row.local,row.quantity),shortage:clean(row.quantity-row.local,row.quantity),
   missing:clean(row.missing,row.quantity),moves}] as const;
 }));
}

export function warehouseSuggestions(item:WarehouseInsight) {
 return requestCoverage([item]).get(0)?.moves??[];
}
