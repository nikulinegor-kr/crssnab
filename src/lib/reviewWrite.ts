import {warehouseRows} from "./simpleWarehouse"
import {supabase} from "@/integrations/supabase/client"
import {loadRequestSupply} from "./loadRequestSupply"
import {key,type Product,type Review,type ReviewLine} from "./combinedPurchases"
import {unitKey,uniqueProduct} from "./reviewProposal"

export type Decision={r:Review;p:Product;qty:number}
export type Change=Decision & {after:ReviewLine;created:string}
export async function canReview(org:string){
 const {data:{user}}=await supabase.auth.getUser()
 if(!user)return false
 const {data,error}=await supabase.rpc("user_can_edit_requests",{_user_id:user.id,_org_id:org})
 return !error&&data===true
}
const fields="id,request_id,name,article,quantity,unit,price,created_at" as const
const equal=(a:ReviewLine,b:ReviewLine)=>a.id===b.id&&a.request_id===b.request_id&&a.name===b.name&&a.article===b.article&&a.quantity===b.quantity&&a.unit===b.unit&&a.price===b.price
export async function changeLine(org:string,d:Decision,undo?:Change):Promise<Change>{
 const {r,p,qty}=d
 const stop=()=>{throw Error("Проверьте данные заявки, её статус, складские связи и права.")}
 if(!await canReview(org)||!["Новая","Новая заявка","В работе","КП"].includes(r.status)||!r.siteId||!r.site)return stop()
 const [s,req,lines]=await Promise.all([
   loadRequestSupply(org,r.id),
   supabase.from("requests").select("description,quantity,unit").eq("organization_id",org).eq("id",r.id).single(),
   supabase.from("request_items").select(fields,{count:"exact"}).eq("organization_id",org).eq("request_id",r.id)
 ])
 const expected=undo?.after??r.line
 const old=lines.data?.find(l=>l.id===expected?.id)
 if(req.error||lines.error||lines.data?.length!==lines.count||s.archived||s.objectId!==r.siteId||s.snap.status!==r.status||
   s.snap.arrived||s.snap.reserved||s.snap.moves.length||s.snap.receipts.length||!s.snap.options||s.snap.options.links.length||s.snap.options.orders.length||
   (req.data.description?.replace(/#?REQ[-_ ]*\d+/gi,"").trim()||"Открыть заявку")!==r.title||
   (r.empty&&(req.data.unit!==r.unit||(req.data.quantity??undefined)!==r.requested))||
   (expected?(!old||!equal(old,expected)||!!undo&&old.created_at!==undo.created):lines.data.length!==0))return stop()
 if(!undo){
   if(!Number.isFinite(qty)||qty<=0||!unitKey(p.unit)||!p.name.trim()||r.line&&
      (r.line.quantity!==qty||unitKey(r.line.unit)&&unitKey(r.line.unit)!==unitKey(p.unit)))return stop()
   const data=await warehouseRows<Product>((f,t)=>supabase.from("warehouse_products").select("id,name,article,unit").eq("organization_id",org).order("id").range(f,t))
   if(!uniqueProduct(p,data)||!data.some(x=>x.id===p.id&&x.name===p.name&&x.article===p.article&&x.unit===p.unit))return stop()
   if(lines.data.some(x=>x.id!==r.line?.id&&(key(p.article)?key(x.article)===key(p.article):key(x.name)===key(p.name))))return stop()
 }
 const values=undo?r.line:{name:key(p.article)&&r.line?r.line.name:p.name,article:p.article,unit:p.unit}
 if(old){
   const table=supabase.from("request_items")
   let q=(values?table.update({name:values.name,article:values.article,unit:values.unit}):table.delete())
     .eq("id",old.id).eq("organization_id",org).eq("request_id",r.id).eq("created_at",old.created_at)
     .eq("name",old.name).eq("quantity",old.quantity).eq("price",old.price)
   q=old.article===null?q.is("article",null):q.eq("article",old.article)
   q=old.unit===null?q.is("unit",null):q.eq("unit",old.unit)
   const result=await q.select(fields).single()
   if(result.error||!result.data)return stop()
   return {...d,after:result.data,created:result.data.created_at}
 }
 if(undo||!r.empty||!values)return stop()
 // Same first-line key across concurrent reviews of an empty request.
 const result=await supabase.from("request_items").insert({id:r.id,request_id:r.id,organization_id:org,
   name:p.name,article:p.article,quantity:qty,unit:p.unit}).select(fields).single()
 if(result.error||!result.data)return stop()
 return {...d,after:result.data,created:result.data.created_at}
}
