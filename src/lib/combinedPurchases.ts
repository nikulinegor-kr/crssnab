import type { calculateCoverage } from "./requestSupply"

type Row=ReturnType<typeof calculateCoverage>[number]
export type Source={id:string; title:string; siteId:string; site:string; status:string}
export type Part=Source & {line:string; product:string; name:string; article:string; unit:string; q:number; reserve:number; ordered:number; road:number; accepted:number; buy:number}
export type ReviewLine={id:string;request_id:string;name:string;article:string|null;quantity:number;unit:string|null;price:number}
export type Review=Source & {name:string;reason:string;line?:ReviewLine;empty?:boolean;accepted?:number;requested?:number;unit?:string|null}
export type Report={parts:Part[];review:Review[]}
export type Product={id:string;name:string;article:string|null;unit:string|null}
export const key=(v?:string|null)=>v?.trim().toLowerCase()||""
const unitKey=(v?:string|null)=>key(v).replace(/\.$/,"")
const clean=(n:number)=>Number(n.toPrecision(14))
export function addRow(report:Report,source:Source,row:Row,product?:Product){
 const {lineId,item,q,reserve,ordered,road,accepted,gap}=row
 const warn=(reason:string)=>report.review.push({...source,name:item.name,reason,accepted,requested:q,unit:item.unit})
 if(row.issue)return warn(row.issue)
 if(!lineId||!product||!item.unit||!unitKey(product.unit)||unitKey(item.unit)!==unitKey(product.unit)||
    product.id!==item.product_id||!source.siteId||source.siteId!==item.object_id||!source.site)
   return warn("Проверьте товар, единицу и объект")
 if(![q,reserve,ordered,road,accepted,gap].every(x=>Number.isFinite(x)&&x>=0)||q<=0||
   clean(q-clean(accepted+reserve+road+ordered))!==gap)return warn("Проверьте количество и обеспечение")
 if(!gap)return
 if(!["Новая","Новая заявка","В работе","КП","В пути","Доставлено в ТК"].includes(source.status))
   return warn("Проверьте этап закупки · "+source.status)
 report.parts.push({...source,line:lineId,product:product.id,name:product.name,article:product.article||"",unit:product.unit!.trim(),q,reserve,ordered,road,accepted,buy:gap})
}

export function groupPurchases(parts:Part[],site="",multi=false){
 const map=new Map<string,Part[]>()
 const seen=new Set<string>()
 for(const p of parts){
   if(site&&p.siteId!==site)continue
   if(seen.has(p.line))throw Error("Повтор строки заявки")
   seen.add(p.line)
   const id=p.product+"|"+unitKey(p.unit)
   const list=map.get(id)??[]
   list.push(p);map.set(id,list)
 }
 return [...map].map(([id,rows])=>{
   const {name,article,unit}=rows[0]
   return {id,name,article,unit,rows,count:new Set(rows.map(p=>p.siteId)).size,buy:clean(rows.reduce((s,p)=>s+p.buy,0))}
 }).filter(g=>!multi||g.count>1).sort((a,b)=>a.name.localeCompare(b.name,"ru")||a.id.localeCompare(b.id))
}
export type Group=ReturnType<typeof groupPurchases>[number]
export const fmt=(n:number)=>n.toLocaleString("ru-RU",{maximumSignificantDigits:14})
const publicLabel=(s:string)=>s.replace(/#?REQ[-_ ]*\d+/gi,"").replace(/[\r\n\t]+/g," ").trim()
export function priceRequest(groups:Group[]){
 return ["Добрый день!","","Просим направить коммерческое предложение на следующие позиции:",
 ...groups.map((g,i)=>(i+1)+". "+publicLabel(g.name)+(g.article?" · "+publicLabel(g.article):"")+" — "+fmt(g.buy)+" "+publicLabel(g.unit)),
 "","Укажите цену, условия оплаты, наличие, срок отгрузки и включён ли НДС.","","Спасибо!"].join("\n")
}
function cell(value:string|number){
 if(typeof value==="number")return String(value).replace(".",",")
 const s=publicLabel(value)
 return '"'+(/^[=+@-]/.test(s)?"'":"")+s.replace(/"/g,'""')+'"'
}
export function purchaseCsv(groups:Group[],origin=""){
 return "\uFEFF"+[["Материал","Артикул","Объект","Заявка","Ед.","Нужно","Резерв","Ждём отгрузки","В пути","Принято","Купить","Карточка заявки"],
 ...groups.flatMap(g=>g.rows.map(p=>[p.name,p.article,p.site,p.title,p.unit,p.q,p.reserve,p.ordered,p.road,p.accepted,p.buy,origin+"/requests?request="+p.id]))]
 .map(row=>row.map(cell).join(";")).join("\r\n")
}
