import {supabase} from "@/integrations/supabase/client"
import {warehouseRows} from "./simpleWarehouse"
import {loadRequestSupply} from "./loadRequestSupply"
import {calculateCoverage} from "./requestSupply"
import type {WarehouseInsight} from "./warehouseIntelligence"
import {key,addRow,type Report,type Product,type ReviewLine} from "./combinedPurchases"

type Request={id:string;description:string|null;status:string;object_id:string|null;quantity:number|null;unit:string|null}
type Line=ReviewLine
export async function purchaseReport(org:string){
 const [requests,sites,products]=await Promise.all([
   warehouseRows<Request>((f,t)=>supabase.from("requests").select("id,description,status,object_id,quantity,unit").eq("organization_id",org)
     .or("archived.is.null,archived.eq.false").not("status","in",'("Доставлено","Выполнено","Завершено","Закрыто","Отмена","Отменено")').order("id").range(f,t)),
   warehouseRows<{id:string;name:string}>((f,t)=>supabase.from("request_objects").select("id,name").eq("organization_id",org).order("id").range(f,t)),
   warehouseRows<Product>((f,t)=>supabase.from("warehouse_products").select("id,article,name,unit").eq("organization_id",org).order("id").range(f,t))
 ])
 const lines=new Map<string,Line[]>()
 for(let i=0;i<requests.length;i+=60){
   const ids=requests.slice(i,i+60).map(r=>r.id)
   const page=await warehouseRows<Line>((f,t)=>supabase.from("request_items").select("id,request_id,article,name,quantity,unit,price")
      .eq("organization_id",org).in("request_id",ids).order("id").range(f,t))
   for(const l of page){const list=lines.get(l.request_id)??[];list.push(l);lines.set(l.request_id,list)}
 }
 const catalog=new Map(products.map(p=>[p.id,p]))
 const names=new Map(sites.map(s=>[s.id,s.name]))
 const report:Report={parts:[],review:[]}
 async function collect(r:Request){
   const out:Report={parts:[],review:[]}
   const siteId=r.object_id||""
   const source={id:r.id,title:r.description?.replace(/#?REQ[-_ ]*\d+/gi,"").trim()||"Открыть заявку",siteId,site:names.get(siteId)||"",status:r.status}
   const warn=(reason:string,name=source.title)=>out.review.push({...source,name,reason})
   const items=lines.get(r.id)??[]
   if(!items.length){out.review.push({...source,name:source.title,reason:"Добавьте позиции в заявку",empty:true,requested:r.quantity??undefined,unit:r.unit});return out}
   const counts=items.map(l=>products.filter(p=>key(l.article)?key(p.article)===key(l.article):key(l.name)&&key(p.name)===key(l.name)).length)
   if(!counts.includes(1)||!source.site){
     items.forEach((line,i)=>out.review.push({...source,line,name:line.name,reason:!source.site?"Уточните объект":counts[i]?"Несколько совпадений в каталоге":"Нет точного совпадения в каталоге"}))
     return out
   }
   const {stock,snap,archived,objectId}=await loadRequestSupply(org,r.id)
   if(archived||objectId!==siteId||snap.status!==r.status||!Array.isArray(stock)||stock.length!==items.length||
     snap.items.length!==items.length||!snap.items.every(l=>items.some(i=>i.id===l.id&&i.article===l.article&&i.name===l.name))){
     warn("Заявка изменилась. Обновите сводку");return out
   }
   if(!snap.options||!Array.isArray(snap.options.links))throw Error("Не удалось проверить резерв")
   const rows=calculateCoverage(stock as WarehouseInsight[],snap)
   if(new Set(rows.map(row=>row.lineId)).size!==rows.length){warn("Сверьте повторяющиеся строки");return out}
   for(const row of rows){
     const before=out.review.length
     addRow(out,source,row,catalog.get(row.item.product_id||""))
     if(out.review.length>before)out.review[before].line=items.find(l=>l.id===row.lineId)
   }
   return out
 }
 for(let i=0;i<requests.length;i+=3){
   for(const part of await Promise.all(requests.slice(i,i+3).map(collect))){
     report.parts.push(...part.parts);report.review.push(...part.review)
   }
 }
 return {...report,products}
}
