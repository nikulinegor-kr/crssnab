import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { allocateNeeds } from "../../supabase/functions/_shared/procurementPlanning";
import { latestPurchaseDate } from "../../supabase/functions/_shared/procurementMail";

type Need={id:string;object_id:string;product_id:string;quantity:number;needed_by:string;lead_days:number};
type Stock={product_id:string;warehouse_id:string;object_id:string|null;warehouse_name:string;available:number};
const db=supabase as any;
const fmt=(n:number)=>n.toLocaleString("ru-RU",{maximumFractionDigits:4});
export function ProcurementNeedsPlanner({organizationId}:{organizationId:string}){
 const {hasPermission}=useUserPermissions(),client=useQueryClient(),navigate=useNavigate();
 const [open,setOpen]=useState(false),[form,setForm]=useState(false),[object,setObject]=useState(""),[product,setProduct]=useState("");
 const [quantity,setQuantity]=useState(""),[date,setDate]=useState(""),[lead,setLead]=useState("0"),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const q=useQuery({queryKey:["procurement-needs",organizationId],enabled:open&&hasPermission("erp.warehouse")&&hasPermission("crm.requests"),queryFn:async()=>{
  const [n,p,o,w,s]=await Promise.all([
   db.from("procurement_material_needs").select("*").eq("organization_id",organizationId).order("needed_by").order("id").limit(1000),
   supabase.from("warehouse_products").select("id,name,article,unit").eq("organization_id",organizationId).order("name").limit(1000),
   supabase.from("request_objects").select("id,name").eq("organization_id",organizationId).order("name").limit(1000),
   supabase.from("warehouses").select("id,name,object_id").eq("organization_id",organizationId).is("archived_at",null).limit(1000),
   db.rpc("procurement_planned_stock",{p_org:organizationId})
  ]);
  if([n,p,o,w,s].some(x=>x.error))throw new Error("Не удалось загрузить план.");
  return {needs:n.data as Need[],products:p.data??[],objects:o.data??[],warehouses:w.data??[],stock:s.data as Stock[]};
 }});
 const rows=useMemo(()=>{
  if(!q.data)return [];
  return allocateNeeds(q.data.needs,q.data.stock,q.data.warehouses);
 },[q.data]);
 const grouped=useMemo(()=>{
  const map=new Map<string,{quantity:number;date:string|null}>();
  for(const r of rows){const prev=map.get(r.product_id);const d=latestPurchaseDate(r.needed_by,r.lead_days);
   map.set(r.product_id,{quantity:(prev?.quantity??0)+r.missing,date:!prev?.date?d:!d?prev.date:prev.date<d?prev.date:d});}
  return [...map.entries()].filter(([,v])=>v.quantity>0);
 },[rows]);
 const save=async()=>{
  const qty=Number(quantity),days=Number(lead);
  if(!object||!product||!Number.isFinite(qty)||qty<=0||!latestPurchaseDate(date,days)){setNotice("Заполните объект, материал, количество и корректные даты.");return;}
  setBusy(true);
  const {error}=await db.from("procurement_material_needs").insert({organization_id:organizationId,object_id:object,product_id:product,quantity:qty,needed_by:date,lead_days:days});
  setBusy(false);if(error){setNotice("Не удалось сохранить потребность. Проверьте права доступа.");return;}
  setNotice("Потребность сохранена.");setForm(false);setQuantity("");void client.invalidateQueries({queryKey:["procurement-needs",organizationId]});
 };
 const productName=(id:string)=>q.data?.products.find(p=>p.id===id)?.name??"Материал";
 const objectName=(id:string)=>q.data?.objects.find(o=>o.id===id)?.name??"Объект";
 if(!hasPermission("erp.warehouse")||!hasPermission("crm.requests"))return null;
 return <section className="space-y-3 rounded-lg border bg-card p-4">
  <button type="button" aria-expanded={open} className="font-semibold" onClick={()=>setOpen(!open)}>{open?"▾":"▸"} Плановая потребность по объектам</button>
  {open&&<>
   <p className="text-sm text-muted-foreground">Остатки учитываются с резервами. Перемещения являются предложениями до подтверждения в складском учёте.</p>
   <Button size="sm" variant="outline" onClick={()=>setForm(!form)}>{form?"Закрыть форму":"Добавить потребность"}</Button>
   {form&&q.data&&<div className="grid gap-2 sm:grid-cols-2">
    <label className="text-sm">Объект<select className="w-full rounded border bg-background p-2" value={object} onChange={e=>setObject(e.target.value)}><option value="">Выберите объект</option>{q.data.objects.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label className="text-sm">Материал<select className="w-full rounded border bg-background p-2" value={product} onChange={e=>setProduct(e.target.value)}><option value="">Выберите материал</option>{q.data.products.map(p=><option key={p.id} value={p.id}>{p.name} {p.article}</option>)}</select></label>
    <label className="text-sm">Количество<Input type="number" min="0" step="any" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
    <label className="text-sm">Дата поставки<Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="text-sm">Срок закупки, дней<Input type="number" min="0" max="3650" value={lead} onChange={e=>setLead(e.target.value)}/></label>
    <Button disabled={busy} onClick={()=>void save()}>Сохранить потребность</Button>
   </div>}
   {notice&&<p role="status" className="text-sm">{notice}</p>}
   {q.isLoading&&<p>Загрузка…</p>}{q.isError&&<p role="alert">Не удалось загрузить план. <Button variant="ghost" onClick={()=>void q.refetch()}>Повторить</Button></p>}
   {rows.map(r=><div key={r.id} className="space-y-1 border-t py-2 text-sm">
    <p className="font-medium">{productName(r.product_id)} · {objectName(r.object_id)}</p>
    <p>Нужно {fmt(r.quantity)} к {r.needed_by} · крайняя дата закупки {latestPurchaseDate(r.needed_by,r.lead_days)}</p>
    <p>На объекте {fmt(r.local)} · к закупке после предлагаемых перемещений {fmt(r.missing)}</p>
    {r.moves.map((m,i)=><div key={i} className="flex flex-wrap items-center gap-2"><span>Из {m.from.warehouse_name}: {fmt(m.qty)}</span>
     <Button size="sm" variant="outline" disabled={m.qty%1!==0} onClick={()=>navigate("/warehouse?"+new URLSearchParams({moveProduct:r.product_id,from:m.from.warehouse_id,to:m.to,quantity:String(m.qty)}))}>Подготовить перемещение</Button></div>)}
   </div>)}
   {!!grouped.length&&<div className="border-t pt-2"><h3 className="font-medium">Общая потребность к закупке</h3>{grouped.map(([id,v])=><p key={id} className="text-sm">{productName(id)} · {fmt(v.quantity)} · до {v.date}</p>)}</div>}
   {q.data&&!rows.length&&<p className="text-sm text-muted-foreground">Плановых потребностей пока нет.</p>}
   {q.data&&q.data.needs.length>=1000&&<p role="alert">Показаны первые 1000 потребностей. Итоги неполные.</p>}
  </>}
 </section>;
}
