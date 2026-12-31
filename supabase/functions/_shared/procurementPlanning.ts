export type PlannedNeed={id:string;object_id:string;product_id:string;quantity:number;needed_by:string;lead_days:number};
export type PlannedStock={product_id:string;warehouse_id:string;object_id:string|null;warehouse_name:string;available:number};
export type PlannedWarehouse={id:string;object_id:string|null};
/** Allocate local needs first. Transfers are proposals and never mutate the ledger. */
export function allocateNeeds(needs:PlannedNeed[],stock:PlannedStock[],warehouses:PlannedWarehouse[]){
 const supply=stock.map(x=>({...x,left:Math.max(0,Number(x.available))}));
 const rows=[...needs].sort((a,b)=>a.needed_by.localeCompare(b.needed_by)||a.id.localeCompare(b.id))
  .map(n=>({...n,local:0,moves:[] as {from:PlannedStock;to:string;qty:number}[],missing:Number(n.quantity)}));
 for(const n of rows)for(const s of supply)if(s.product_id===n.product_id&&s.object_id===n.object_id&&n.missing>0){
  const take=Math.min(s.left,n.missing);s.left-=take;n.local+=take;n.missing-=take;
 }
 for(const n of rows){
  const destinations=warehouses.filter(w=>w.object_id===n.object_id);
  if(destinations.length!==1)continue;
  for(const s of supply)if(s.product_id===n.product_id&&s.object_id!==n.object_id&&s.left>0&&n.missing>0){
   const qty=Math.min(s.left,n.missing);s.left-=qty;n.missing-=qty;n.moves.push({from:s,to:destinations[0].id,qty});
  }
 }
 return rows;
}

/** A stock match is sufficient only when the product and units are unambiguous. */
export function stockCoversRequest(value:unknown):boolean{
 if(!Array.isArray(value)||!value.length)return false;
 const unit=(x:unknown)=>String(x??"").trim().toLocaleLowerCase("ru");
 const products=new Map<string,{required:number;available:number}>();
 for(const i of value as any[]){
  if(i.match_count!==1||!i.product_id||!(Number(i.quantity)>0)||!unit(i.unit)||unit(i.unit)!==unit(i.product_unit)||!Array.isArray(i.warehouses))return false;
  const prev=products.get(i.product_id);
  const available=i.warehouses.reduce((sum:number,w:any)=>sum+Math.max(0,Number(w.available)||0),0);
  if(prev&&prev.available!==available)return false;
  products.set(i.product_id,{required:(prev?.required??0)+Number(i.quantity),available});
 }
 return [...products.values()].every(p=>p.available>=p.required);
}
