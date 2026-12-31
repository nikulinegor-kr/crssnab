export type WarehouseAvailability = { id:string; name:string; object_id:string|null; actual:number; reserved:number; available:number; last_movement:string|null };
export type WarehouseInsight = { name:string; quantity:number|null; unit:string|null; product_id:string|null; product_unit:string|null; match_count:number; object_id:string|null; min_stock:number|null; warehouses:WarehouseAvailability[] };
const unitKey=(s:string|null)=>s?.trim().toLowerCase().replace(/\.$/,"")??"";
/** Suggestions only. A missing target, ambiguous match or incompatible unit requires manual review. */
export function warehouseSuggestions(item:WarehouseInsight) {
 if(item.match_count!==1||!item.product_id||!item.object_id||!unitKey(item.unit)||unitKey(item.unit)!==unitKey(item.product_unit)||!(Number(item.quantity)>0))return [];
 const targets=item.warehouses.filter(w=>w.object_id===item.object_id);
 if(targets.length!==1)return [];
 const target=targets[0];
 let need=Math.max(0,Number(item.quantity)-Number(target.available));
 return item.warehouses.filter(w=>w.id!==target.id&&Number(w.available)>0)
  .sort((a,b)=>Number(b.available)-Number(a.available)).flatMap(source=>{
   const quantity=Math.min(need,Number(source.available));need-=quantity;
   return quantity>0?[{source,target,quantity,productId:item.product_id!}]:[];
  });
}
