export type OrderedLine = { id:string; name:string; unit:string|null; quantity:number|null };
export type ShippedLine = { material_name:string; unit:string|null; quantity:number|null };
export type ReceiptLine = { request_item_id:string|null; accepted_qty:number; defect_qty:number };

const normalize=(value:string|null)=> (value??"").trim().toLocaleLowerCase("ru").replace(/\s+/g," ").replace(/\.$/,"");
const key=(name:string,unit:string|null)=>JSON.stringify([normalize(name),normalize(unit)]);

export function reconcileLogistics(ordered:OrderedLine[],shipped:ShippedLine[],received:ReceiptLine[]) {
  const matches=new Map<string,OrderedLine[]>();
  for(const line of ordered){const k=key(line.name,line.unit);matches.set(k,[...(matches.get(k)??[]),line]);}
  const shippedById=new Map<string,number>(), receivedById=new Map<string,number>(), defectsById=new Map<string,number>();
  let unresolved=0;
  for(const line of shipped){
    const match=matches.get(key(line.material_name,line.unit));
    if(!normalize(line.unit)||match?.length!==1||line.quantity==null||line.quantity<0){unresolved++;continue;}
    const id=match[0].id;shippedById.set(id,(shippedById.get(id)??0)+line.quantity);
  }
  const ids=new Set(ordered.map(l=>l.id));
  for(const line of received){
    if(!line.request_item_id||!ids.has(line.request_item_id)){unresolved++;continue;}
    const id=line.request_item_id;
    receivedById.set(id,(receivedById.get(id)??0)+Number(line.accepted_qty));
    defectsById.set(id,(defectsById.get(id)??0)+Number(line.defect_qty));
  }
  return {unresolved,lines:ordered.map(line=>{
    const sent=shippedById.get(line.id)??0,accepted=receivedById.get(line.id)??0,defect=defectsById.get(line.id)??0;
    return {...line,sent,accepted,defect,remaining:line.quantity==null?null:Math.max(0,line.quantity-sent),
      over:line.quantity!=null&&(sent>line.quantity||accepted+defect>line.quantity)||accepted+defect>sent};
  })};
}

// Only calculate from a tariff explicitly supplied by the employee.
export function calculateFreight(distanceKm:number,ratePerKm:number,fixed:number):number|null{
  if(![distanceKm,ratePerKm,fixed].every(n=>Number.isFinite(n)&&n>=0))return null;
  return Math.round((distanceKm*ratePerKm+fixed)*100)/100;
}
