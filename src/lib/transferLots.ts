import type {WhUnit,WhBalance} from "../components/warehouse-qr/types"
type Site={id:string;name:string;object_id:string|null}
type Catalog={id:string;name:string;unit:string|null}
export type Pool={sites:Site[];units:Omit<WhUnit,'qr_token'>[];balances:WhBalance[];holds:{balance_id:string|null;qty:number}[];catalog:Catalog[]}
const key=(s?:string|null)=>s?.trim().toLowerCase()
export const clean=(n:number)=>Number(n.toPrecision(14))

// The existing posting RPC consumes cells by ascending balance ID.
// Stop at the first held cell: the RPC cannot skip the held portion.
export function availableLots(pool:Pool,product:string,object:string,request:string,unit:string){
 const sites=new Map(pool.sites.map(s=>[s.id,s]))
 const held=new Map<string,number>()
 for(const h of pool.holds)if(h.balance_id)held.set(h.balance_id,(held.get(h.balance_id)??0)+Number(h.qty))
 const target=pool.catalog.find(p=>p.id===product)
 const unique=target&&pool.catalog.filter(p=>key(p.name)===key(target.name)&&key(p.unit)===key(target.unit)).length===1
 const units=new Map(pool.units.filter(u=>target&&key(unit)&&key(u.unit)===key(unit)&&key(target.unit)===key(unit)&&
   u.source_request_id!==request&&(u.product_id?u.product_id===product:unique&&key(u.name)===key(target.name))).map(u=>[u.id,u]))
 const grouped=new Map<string,WhBalance[]>()
 for(const b of pool.balances){
   if(!units.has(b.unit_id)||!sites.has(b.warehouse_id)||!(b.quantity>0))continue
   const id=b.unit_id+':'+b.warehouse_id
   const group=grouped.get(id)??[]
   group.push(b);grouped.set(id,group)
 }
 return [...grouped].map(([id,group])=>{
   group.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
   const item=units.get(group[0].unit_id)!
   const site=sites.get(group[0].warehouse_id)!
   let free=0
   for(const b of group){
     const locked=held.get(b.id)??0
     free+=Math.max(0,Number(b.quantity)-locked)
     if(locked)break
   }
   return {id,item,site,free:clean(free),local:site.object_id===object,
     total:clean(group.reduce((n,b)=>n+Number(b.quantity),0)),
     reserved:clean(group.reduce((n,b)=>n+(held.get(b.id)??0),0))}
 }).sort((a,b)=>b.free-a.free||a.id.localeCompare(b.id))
}
export type Lot=ReturnType<typeof availableLots>[number]
export function distribute(lots:Lot[],need:number){
 const picks:Record<string,string>={}
 for(const lot of lots){
   if(!lot.site.object_id||lot.local||!lot.free||need<=0)continue
   const n=lot.item.kind==='item'?(need>=1&&lot.free>=1?1:0):Math.min(lot.free,need)
   picks[lot.id]=String(n);need=clean(need-n)
 }
 return picks
}
export function validQuantity(lot:Lot,n:number){
 return Number.isFinite(n)&&n>=0&&n<=lot.free&&(!n||lot.item.kind!=='item'||n===1)
}
