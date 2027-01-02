import {key,type Product,type Review} from "./combinedPurchases"

export const unitKey=(v?:string|null)=>key(v).replace(/\.$/,"")
export function parseNeed(text:string){
 const found=[...text.matchAll(/(?:^|[\s–—:;=])(\d+(?:[.,]\d+)?)\s*(шт|кг|компл|упак|пар|л|м²|м³|м|т)\.?(?=$|[\s,;])/giu)]
 if(found.length!==1||/[;\n+]/.test(text))return null
 const qty=Number(found[0][1].replace(",","."))
 const name=text.replace(found[0][0]," ").replace(/[-—–,: ]+$/,"").trim()
 if(!name||!Number.isFinite(qty)||qty<=0)return null
 return {qty,unit:unitKey(found[0][2]),name}
}
export function transit(need:number,accepted:number,sent:number){
 if(![need,accepted,sent].every(Number.isFinite)||accepted<0||sent<accepted||sent>need||sent<=0)return null
 return {road:Number((sent-accepted).toPrecision(14)),remaining:Number((need-sent).toPrecision(14))}
}
const words=(s:string)=>key(s).split(/[^\p{L}\d]+/u).filter(x=>x.length>1)
const compact=(s:string)=>key(s).replace(/[\s‐‑–-]/g,"")
export function proposal(r:Review,products:Product[]){
 const parsed=r.empty?parseNeed(r.title):null
 const name=parsed?.name||r.name
 const unit=unitKey(r.line?.unit||parsed?.unit)
 const article=key(r.line?.article)
 const tokens=new Set(words(name))
 const scores=products.map(p=>{
   const art=key(p.article)
   const exact=!!article&&!!art&&compact(art)===compact(article)
   const same=key(name).replace(/\s+/g," ")===key(p.name).replace(/\s+/g," ")
   const code=!!art&&art.length>=4&&key(name).split(/[\s,;()]+/).includes(art)
   const score=(exact?100:0)+(same?50:0)+(code?30:0)+words(p.name).filter(t=>tokens.has(t)).length
   return {p,score,exact,same}
 }).filter(x=>x.score>0&&(!unit||unitKey(x.p.unit)===unit)).sort((a,b)=>b.score-a.score)
 const best=scores[0]
 const editable=!!r.site&&!!r.siteId&&["Новая","Новая заявка","В работе","КП"].includes(r.status)&&
   (r.empty||!!r.line&&/каталог|номенклатур/.test(r.reason))&&!r.accepted
 const bulk=!!(editable&&r.line&&r.line.quantity>0&&unit&&best?.exact&&best.same&&
   scores.filter(s=>s.exact).length===1&&products.filter(p=>key(p.article)===key(best.p.article)).length===1&&
   article!==key(best.p.article))
 return {parsed,editable,bulk,unit,scores}
}
export function uniqueProduct(p:Product,products:Product[]){
 return products.filter(x=>key(p.article)?key(x.article)===key(p.article):key(x.name)===key(p.name)).length===1
}
