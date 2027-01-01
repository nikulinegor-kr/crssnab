import { ProcurementMailDialog } from "@/components/ProcurementMailDialog";
import { useState } from "react";
import { calculateCoverage, type Snapshot } from "@/lib/requestSupply";
import { type WarehouseInsight } from "@/lib/warehouseIntelligence";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Sparkles, ClipboardCheck, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { EditRequestDialog } from "@/components/EditRequestDialog";
import { ProcurementVoiceInput } from "@/components/ProcurementVoiceInput";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { procurementStage, type SupplierFinding, type SupplierMatch } from "../../supabase/functions/_shared/procurementWorkspace";
import { comparableOfferOrder } from "../../supabase/functions/_shared/procurementWork";
import type { Request } from "@/hooks/useRequests";

export type ProcurementJob = {id:string;request_id:string;status:string;step:number;error?:string;result:any;public_query:string};
const labels:Record<SupplierMatch,string>={exact:"Точные совпадения",possible:"Возможные аналоги",unsuitable:"Не подходят",unknown:"Недостаточно данных"};
const stages=["Требуется уточнение","Запрошены КП","Ожидаются ответы","Сравнение предложений","Готово к согласованию закупки"];
const plain=(v:unknown)=>typeof v==="string"?v.replace(/\*\*|__|^#{1,6}\s+/gm,"").replace(/\[([^\]]+)\]\([^)]*\)/g,"$1"): "";
const money=(f:SupplierFinding)=>f.price===null?"Не указана":`${f.price.toLocaleString("ru-RU")} ${f.currency||"валюта не указана"} / ${f.unit||"ед. не указана"}`;
const safeLink=(value:unknown)=>{try{const u=new URL(String(value));return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}};
export function ProcurementWorkspaceCard({job,organizationId,title,onUpdate,invoke}:{
 job:ProcurementJob;organizationId:string;title:string;onUpdate:(j:ProcurementJob)=>void;
 invoke:(body:Record<string,unknown>)=>Promise<ProcurementJob>;
}){
 const [selected,setSelected]=useState<string[]>([]),[command,setCommand]=useState("");
 const [publicQuery,setPublicQuery]=useState(""),[approved,setApproved]=useState(false),[searchMode,setSearchMode]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [editor,setEditor]=useState(false),[stockOpen,setStockOpen]=useState(false);
 const client=useQueryClient(),{hasPermission}=useUserPermissions();
 const stock=useQuery({queryKey:["request-warehouse-insight-v2",organizationId,job.request_id],
  enabled:stockOpen&&hasPermission("erp.warehouse")&&hasPermission("crm.requests"),staleTime:60000,refetchInterval:stockOpen?60000:false,
  queryFn:async()=>{
   const id=job.request_id;
   const [s,r,i,m,b]=await Promise.all([
    supabase.rpc("request_warehouse_insight",{_request:id}),
    supabase.from("requests").select("status,actual_arrival_date,reserve_on_warehouse,product_id").eq("organization_id",organizationId).eq("id",id).single(),
    supabase.from("request_items").select("id,name,quantity,unit,price",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id),
    supabase.from("stock_movements").select("product_id,warehouse_id,type,quantity",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id).in("type",["RESERVE","UNRESERVE","IN_TRANSIT"]),
    supabase.from("warehouse_receipt_batch_lines").select("request_item_id,accepted_qty,unit,warehouse_receipt_batches!inner(request_id)",{count:"exact"}).eq("organization_id",organizationId).eq("warehouse_receipt_batches.organization_id",organizationId).eq("warehouse_receipt_batches.request_id",id)
   ]);
   if(s.error||r.error||i.error||m.error||b.error||[i,m,b].some(x=>x.count!==x.data?.length))throw new Error("Неполные данные склада");
   return {stock:s.data,snap:{items:i.data,moves:m.data,receipts:b.data,status:r.data.status,arrived:!!r.data.actual_arrival_date,reserved:!!r.data.reserve_on_warehouse,product:r.data.product_id}};
  }});
 const request=useQuery({queryKey:["procurement-edit-request",organizationId,job.request_id],enabled:editor,queryFn:async()=>{
  const {data,error}=await supabase.from("requests").select("*").eq("organization_id",organizationId).eq("id",job.request_id).single();
  if(error)throw error;return data as unknown as Request;
 }});
 const result=job.result??{}, revisions=Array.isArray(result.revisions)?result.revisions:[];
 const searches=[result.search,...revisions.map((r:any)=>r.search)].filter(Boolean);
 const offers:SupplierFinding[]=searches.flatMap((s:any)=>Array.isArray(s.offers)?s.offers:[]);
 const priceOrder=comparableOfferOrder(offers);
 const run=async(body:Record<string,unknown>,message="")=>{
  if(busy)return false;setBusy(true);setError("");setNotice("");
  try{const updated=await invoke({...body,jobId:job.id});onUpdate(updated);setNotice(message);return true;}
  catch(e){setError(e instanceof Error?e.message:"Не удалось выполнить действие.");return false;}
  finally{setBusy(false);}
 };
 const toggle=(id:string)=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id].slice(0,10));
 const continueWork=async()=>{
  const c=command.trim();if(c.length<3)return;
  if(/подготов.*(кп|запрос)/iu.test(c)&&selected.length){
   if(await run({action:"prepare_rfqs",offerIds:selected},"Запросы КП подготовлены."))setCommand("");
   return;
  }
  if(/ищи|найди|поиск|дешевле/iu.test(c)&&!/истори|раньше|склад/iu.test(c)){
   setSearchMode(true);setApproved(false);
   const region=/новосибирск/iu.test(c)?"Новосибирск":/кита[йяе]/iu.test(c)?"Китай":/росси/iu.test(c)?"Россия":"";
   const base=job.public_query.replace(/\s*·\s*[^·]+$/u,"");
   setPublicQuery((base+(region?" · "+region:/дешевле/iu.test(c)?" · дешёвые предложения":"")).slice(0,200));return;
  }
  if(await run({action:"followup",command:c},"Продолжение сохранено."))setCommand("");
 };
 const doSearch=async()=>{
  if(!approved||publicQuery.trim().length<3)return;
  if(await run({action:"followup",command:command.trim()||"Повторный поиск",publicQuery:publicQuery.trim(),approved:true},"Результаты поиска добавлены.")){
   setSearchMode(false);setApproved(false);setCommand("");setPublicQuery("");
  }
 };
 return <article className="space-y-4 rounded-xl border bg-card p-3 sm:p-5">
  <header className="space-y-3">
   <div className="min-w-0"><h3 className="break-words text-lg font-semibold">{title||"Заявка"}</h3>
    <p className="mt-1 inline-flex rounded-md border bg-background px-2 py-1 text-xs font-medium">{procurementStage(result,job.status,job.step)}</p></div>
   {hasPermission("crm.requests")&&hasPermission("erp.suppliers")&&<div className="flex flex-wrap gap-2">
    <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="quote"/>
    <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="invoice"/>
   </div>}
  </header>
  {job.status==="completed"&&<div className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
   <h4 className="flex items-center gap-2 font-semibold"><ClipboardCheck className="size-4 text-primary"/>Что делать сейчас</h4>
   <p className="text-sm">{[...(result.analysis?.questions??[]),...(result.analysis?.missingCharacteristics??[]),...(result.analysis?.missing??[])].length?"Уточните недостающие характеристики перед заказом.":offers.some(f=>f.match==="exact")?"Сравните найденные предложения и подтвердите условия у поставщика.":offers.length?"Проверьте совместимость найденных аналогов.":"Проверьте поставщиков CRM и историю закупок; при необходимости выполните внешний поиск."}</p>
   {priceOrder.cheapest&&<p className="text-sm">Минимальная сопоставимая указанная цена: <strong>{money(priceOrder.cheapest)}</strong> · {priceOrder.cheapest.name||"Поставщик"}</p>}
  </div>}
  {result.analysis?.crmSuppliers!==undefined&&<section className="rounded-lg border p-3"><h4 className="font-medium">Проверенные поставщики CRM</h4>
   {result.analysis.crmSuppliers===null?<p className="text-sm text-muted-foreground">Справочник недоступен.</p>:
    result.analysis.crmSuppliers.length?<div className="mt-2 divide-y rounded-lg border">{result.analysis.crmSuppliers.map((s:any)=><div key={s.id} className="space-y-2 p-3 text-sm">
     <a href="/suppliers" className="font-medium text-primary hover:underline">{s.name}</a>
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">{s.city&&<span>{s.city}</span>}{s.phone&&<span>{s.phone}</span>}{s.email&&<span className="break-all">{s.email}</span>}</div>
     {s.nomenclature&&<p className="text-xs text-muted-foreground">{s.nomenclature}</p>}
     {hasPermission("crm.requests")&&hasPermission("erp.suppliers")&&<div className="flex flex-wrap gap-2">
      <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="quote" defaultSupplierId={s.id}/>
      <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="invoice" defaultSupplierId={s.id}/>
     </div>}
    </div>)}</div>:
    <p className="text-sm text-muted-foreground">Совпадений по номенклатуре не найдено.</p>}
   <p className="text-xs text-muted-foreground">Отметка надёжности взята из CRM. Соответствие товара уточняется отдельно.</p>
  </section>}
  {result.analysis?.items?.length>0&&<section className="rounded-lg border p-3"><h4 className="font-medium">Позиции заявки</h4>
   {result.analysis.items.map((i:any)=><p key={i.id} className="text-sm">{i.name} · {i.article||"Без артикула"} · {i.quantity} {i.unit}</p>)}</section>}
  {result.analysis?.aiNotice&&<p role="status" className="text-sm text-muted-foreground">Данные CRM проверены без AI. {result.analysis.aiNotice}</p>}
  {result.analysis&&<div className="grid gap-2 md:grid-cols-2">
   <section className="rounded-lg border p-3"><h4 className="font-medium">Краткий итог</h4>
    <p className="mt-1 text-sm">{result.analysis.description} · {result.analysis.quantity||"?"} {result.analysis.unit||""}</p></section>
   <section className="rounded-lg border p-3"><h4 className="font-medium">Необходимые уточнения</h4>
    {[...(result.analysis.questions??[]),...(result.analysis.missingCharacteristics??[]),...(result.analysis.missing??[])].length?
     <ul className="mt-1 list-disc pl-5 text-sm">{[...new Set([...(result.analysis.questions??[]),...(result.analysis.missingCharacteristics??[]),...(result.analysis.missing??[])])].map((x:any,i)=><li key={i}>{plain(x)}</li>)}</ul>:<p className="text-sm text-muted-foreground">Уточнения не указаны</p>}</section>
   <section className="rounded-lg border p-3"><h4 className="font-medium">Характеристики товара</h4>
    {result.analysis.characteristics?.length?<ul className="list-disc pl-5 text-sm">{result.analysis.characteristics.map((v:unknown,i:number)=><li key={i}>{plain(v)}</li>)}</ul>:
     <p className="text-sm text-muted-foreground">Проверьте технические параметры перед закупкой.</p>}</section>
   <section className="rounded-lg border p-3"><h4 className="font-medium">Обеспечение заявки</h4><Button size="sm" variant="ghost" onClick={()=>setStockOpen(!stockOpen)}>{stockOpen?"Скрыть":"Показать расчёт и склады"}</Button>
    {!stockOpen?null:!hasPermission("erp.warehouse")?<p className="text-sm text-muted-foreground">Нет доступа к складам.</p>:
     stock.isLoading?<p className="text-sm text-muted-foreground">Проверяем остатки…</p>:
     stock.isError?<p role="alert" className="text-sm text-destructive">Не удалось проверить остатки. <Button size="sm" variant="ghost" onClick={()=>void stock.refetch()}>Повторить</Button></p>:
     <><Button size="sm" variant="ghost" disabled={stock.isFetching} onClick={()=>void stock.refetch()}>{stock.isFetching?"Обновление…":"Обновить остатки"}</Button>{stock.data&&<WarehouseInsight {...stock.data} canQuote={hasPermission('erp.suppliers')} />}</>}
   </section>
   <section className="rounded-lg border p-3 md:col-span-2"><h4 className="font-medium">История предыдущих закупок</h4>
    {result.analysis.previous?.length?<ul className="space-y-1 text-sm">{result.analysis.previous.map((r:any)=><li key={r.id}><a className="text-primary underline" href={`/requests?request=${encodeURIComponent(r.id)}`}>{r.description}</a> · {r.status}</li>)}</ul>:
     <p className="text-sm text-muted-foreground">Предыдущие закупки не найдены.</p>}</section>
  </div>}
  <section className="space-y-3">
   <h4 className="font-semibold">Найденные поставщики</h4>
   {!offers.length&&<p className="text-sm text-muted-foreground">{result.search?.note||"Структурированных предложений пока нет. Повторите поиск или откройте источники."}</p>}
   {(["exact","possible","unsuitable","unknown"] as SupplierMatch[]).map(group=>{
    const items=offers.filter(f=>f.match===group);if(!items.length)return null;
    const cards=<div className="space-y-2">{items.map(f=><div key={f.id} className={`space-y-3 rounded-lg border p-3 ${selected.includes(f.id)?"border-primary bg-primary/5":"bg-background"}`}>
     <div className="flex flex-wrap items-start justify-between gap-2">
      <label className="flex min-w-0 items-start gap-2 font-medium"><input type="checkbox" className="mt-1" checked={selected.includes(f.id)} onChange={()=>toggle(f.id)}/><span className="break-words">{f.name||"Название не указано"}</span></label>
      <span className={`rounded-md px-2 py-1 text-xs font-medium ${group==="exact"?"bg-success/10 text-success":group==="possible"?"bg-warning/10 text-warning":"bg-muted text-muted-foreground"}`}>{group==="exact"?"Точное совпадение":group==="possible"?"Возможный аналог":group==="unsuitable"?"Не подходит":"Нужно уточнить"}</span>
     </div>
     {[f.country,f.city,f.article].some(Boolean)&&<p className="text-xs text-muted-foreground">{[f.country,f.city,f.article].filter(Boolean).join(" · ")}</p>}
     <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Цена</p><p className="break-words text-sm font-semibold tabular-nums">{money(f)}</p></div>
      <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Наличие</p><p className="break-words text-sm font-medium">{f.availability||"Не указано"}</p></div>
      <div className="rounded-md bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Срок поставки</p><p className="break-words text-sm font-medium">{f.delivery||"Не указан"}</p></div>
     </div>
     {f.reason&&<p className="flex items-start gap-1.5 text-xs text-muted-foreground"><AlertCircle className="mt-0.5 size-3.5 shrink-0"/><span>{plain(f.reason)}</span></p>}
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      {f.phone&&<span>{f.phone}</span>}{f.email&&<span className="break-all">{f.email}</span>}
      {safeLink(f.sourceUrl)&&<a className="inline-flex items-center gap-1 text-primary underline" href={safeLink(f.sourceUrl)!} target="_blank" rel="noreferrer">Источник <ExternalLink className="size-3"/></a>}
      {safeLink(f.website)&&<a className="text-primary underline" href={safeLink(f.website)!} target="_blank" rel="noreferrer">Сайт поставщика</a>}
     </div>
     {(()=>{const matches=(result.analysis?.crmSuppliers??[]).filter((s:any)=>s.name?.trim().toLowerCase()===f.name?.trim().toLowerCase());
      return matches.length===1&&hasPermission("crm.requests")&&hasPermission("erp.suppliers")?<div className="flex flex-wrap gap-2">
       <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="quote" defaultSupplierId={matches[0].id}/>
       <ProcurementMailDialog organizationId={organizationId} requestIds={[job.request_id]} kind="invoice" defaultSupplierId={matches[0].id}/>
      </div>:null;})()}
     <details className="border-t pt-2"><summary className="cursor-pointer text-xs font-medium text-primary">Характеристики и условия</summary>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 text-sm">
       {[["Производитель",f.manufacturer],["Артикул",f.article],["Характеристики",f.specs],["Доставка",f.shipping],["Оплата",f.payment]].map(([k,v])=><div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v||"Не указано"}</dd></div>)}
      </dl><p className="mt-2 text-xs text-muted-foreground">Проверено {new Date(f.checkedAt).toLocaleDateString("ru-RU")} · Соответствие и условия требуют подтверждения.</p>
     </details>
    </div>)}</div>;
    return group==="unsuitable"||group==="unknown"?<details key={group} className="space-y-2 rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">{labels[group]} · {items.length}</summary>{cards}</details>:<div key={group} className="space-y-2"><h5 className="text-sm font-medium">{labels[group]} · {items.length}</h5>{cards}</div>;
   })}
   {searches.filter((s:any)=>!s.offers?.length).flatMap((s:any)=>s.sources??[]).map((s:any,i:number)=>safeLink(s.url)&&<a key={i} className="block text-sm text-primary underline" href={safeLink(s.url)!} target="_blank" rel="noreferrer">{s.title}</a>)}
  </section>
  {!!offers.length&&<details className="space-y-2 rounded-lg border p-3"><summary className="cursor-pointer font-medium">Сравнение предложений {selected.length?`· выбрано ${selected.length}`:""}</summary>
   <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-muted-foreground"><th aria-label="Выбор"></th><th>Поставщик</th><th>Цена</th><th>Наличие</th><th>Срок</th><th>Оплата</th><th>Доставка</th></tr></thead>
    <tbody>{(selected.length?offers.filter(f=>selected.includes(f.id)):offers).map(f=><tr key={f.id} className="border-t"><td className="pr-2">
     <input type="checkbox" aria-label={"Выбрать "+(f.name||"предложение")} checked={selected.includes(f.id)} onChange={()=>toggle(f.id)}/>
    </td><td className="py-2 pr-3">{f.name||"Не указан"}</td><td className="pr-3">{money(f)}</td><td>{f.availability||"Не указано"}</td><td>{f.delivery||"Не указан"}</td><td>{f.payment||"Не указана"}</td><td>{f.shipping||"Не указана"}</td></tr>)}</tbody></table></div>
   {priceOrder.cheapest&&<p className="text-sm">Минимальная указанная цена среди точных совпадений: {priceOrder.cheapest.name||"Поставщик"} · {money(priceOrder.cheapest)}</p>}<p className="text-xs text-muted-foreground">Цены без одинаковой единицы, валюты и условий напрямую не сравниваются.</p>
  </details>}
  <section className="space-y-2 rounded-lg border p-3"><h4 className="font-medium">Рекомендация и действия</h4>
   {priceOrder.cheapest&&<p className="text-sm">Предварительный вариант по цене: <a className="text-primary underline" href={safeLink(priceOrder.cheapest.sourceUrl)??undefined} target="_blank" rel="noreferrer">{priceOrder.cheapest.name||"Поставщик"}</a> · {money(priceOrder.cheapest)}. Проверьте доставку, оплату и наличие перед выбором.</p>}
   {!priceOrder.cheapest&&offers.length>0&&<p className="text-sm">Рекомендация по найденным предложениям: подтвердите характеристики и условия. {offers.some(f=>f.match==="possible")?"Есть возможные аналоги, точное соответствие требует проверки.":"Нет сопоставимых подтверждённых цен для выбора по стоимости."}</p>}
   <p className="text-sm">{plain(result.analysis?.recommendation)|| (offers.some(f=>f.match==="exact")?"Проверьте точные совпадения и подтвердите условия у поставщика.":"Уточните характеристики и проверьте соответствие предложений перед выбором.")}</p>
   <h4 className="font-medium">Дальнейшие действия</h4>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" disabled={busy||!selected.length} onClick={()=>void run({action:"save_offers",offerIds:selected},"Предложения сохранены в заявке.")}>Сохранить в заявку</Button>
    <Button size="sm" variant="outline" disabled={busy||!selected.length} onClick={()=>void run({action:"prepare_rfqs",offerIds:selected},"Запросы КП подготовлены.")}>Подготовить запросы КП</Button>
    {hasPermission("crm.requests")&&<Button size="sm" variant="outline" onClick={()=>setEditor(true)}>Прикрепить полученное КП</Button>}
   </div>
   {result.rfq&&<details><summary className="cursor-pointer text-sm">Исходный запрос КП</summary><p className="mt-2 whitespace-pre-wrap text-sm">{plain(result.rfq)}</p></details>}
   {(result.rfqs??[]).map((r:any)=><div key={r.offerId} className="space-y-1 rounded border p-2 text-sm"><strong>{r.supplier}</strong><p className="whitespace-pre-wrap">{plain(r.text)}</p>
    <Button size="sm" variant="outline" onClick={()=>void navigator.clipboard.writeText(r.text).then(()=>setNotice("Текст скопирован. Отправьте его через выбранный канал."),()=>setError("Не удалось скопировать текст."))}>Скопировать запрос</Button></div>)}
   <label className="block text-sm">Этап закупки<select className="ml-2 max-w-full rounded border bg-background p-1" value="" disabled={busy}
    onChange={e=>{if(e.target.value)void run({action:"stage",stage:e.target.value},"Этап сохранён.");}}>
    <option value="">Изменить этап</option>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
  </section>
  {!!revisions.length&&<details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">История продолжений · {revisions.length}</summary>
   {revisions.map((r:any,i:number)=><div key={i} className="mt-2 border-t pt-2 text-sm"><strong>{plain(r.command)}</strong>
    {r.text&&<p className="whitespace-pre-wrap">{plain(r.text)}</p>}{r.publicQuery&&<p className="text-muted-foreground">Поиск · {r.publicQuery}</p>}</div>)}</details>}
  {job.error&&<p role="alert" className="text-sm text-destructive">{job.error}</p>}
  {job.status==="completed"&&<section className="space-y-2 rounded-lg border p-3">
   <h4 className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-primary"/>Продолжить работу</h4>
   <Textarea value={command} maxLength={1000} onChange={e=>setCommand(e.target.value)} placeholder="Например, найди поставщиков в Новосибирске"/>
   <Button size="sm" variant="outline" disabled={busy} onClick={()=>void run({action:"followup",deep:true,command:"Углуби анализ заявки и найденных предложений, объясни рекомендацию и риски."},"Углублённый анализ сохранён.")}>Углубить через OpenAI</Button>
   <ProcurementVoiceInput organizationId={organizationId} compact disabled={busy} onText={t=>setCommand(old=>(old+" "+t).trim().slice(0,1000))}/>
   <Button size="sm" disabled={busy||command.trim().length<3} onClick={()=>void continueWork()}>{busy?"Выполняется…":"Продолжить"}</Button>
   {searchMode&&<div className="space-y-2 rounded border p-2"><label className="text-sm">Публичный запрос для OpenAI<Input value={publicQuery} maxLength={200} onChange={e=>{setPublicQuery(e.target.value);setApproved(false);}}/></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>Подтверждаю передачу этого текста в интернет-поиск</label>
    <div className="flex gap-2"><Button size="sm" disabled={busy||!approved||publicQuery.trim().length<3} onClick={()=>void doSearch()}>Искать</Button>
     <Button size="sm" variant="ghost" onClick={()=>setSearchMode(false)}>Отмена</Button></div></div>}
  </section>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  <EditRequestDialog request={request.data??null} open={editor&&!!request.data} onOpenChange={open=>{setEditor(open);if(!open){void client.invalidateQueries({queryKey:["requests"]});void client.invalidateQueries({queryKey:["procurement-edit-request",organizationId,job.request_id]});}}}/>
  {editor&&request.isError&&<p role="alert">Не удалось открыть заявку. <Button variant="ghost" onClick={()=>setEditor(false)}>Закрыть</Button></p>}
 </article>;
}

function WarehouseInsight({stock,snap,canQuote}:{stock:unknown;snap:Snapshot;canQuote:boolean}) {
 const [move,setMove]=useState(false),[draft,setDraft]=useState(false);
 if(stock===null||stock===undefined)return <p className="text-sm text-muted-foreground">Складские данные недоступны.</p>;
 if(!Array.isArray(stock)||!stock.length)return <p className="text-sm text-muted-foreground">Нет данных для сопоставления.</p>;
 if(!stock.some(x=>Array.isArray(x.warehouses)))return <p className="text-sm text-muted-foreground">Повторите отработку для проверки резервов и остатков по складам.</p>;
 const rows=calculateCoverage(stock as WarehouseInsight[],snap);
 const buy=rows.map(r=>move?r.plan?.missing??r.gap:r.plan?.shortage??r.gap);
 const review=rows.filter(r=>r.issue).length;
 const need=rows.filter((r,i)=>!r.issue&&buy[i]>0);
 const priced=need.length&&need.every(r=>r.price>0);
 const total=rows.reduce((v,r,i)=>v+(r.issue||!buy[i]?0:r.price*buy[i]),0);
 const labels=["Нужно","Принято","Резерв","В пути","Дефицит","Купить"];
 const one=rows.length===1?rows[0]:null;
 const segments=one&&!one.issue?[one.accepted,one.reserve,one.road,one.gap]:[];
 return <div className="mt-2 space-y-3 text-sm">
  <div className="grid gap-3 md:grid-cols-2">
   <div>{one&&!one.issue?<><strong className="text-2xl">{Math.floor((1-one.gap/one.q)*100+1e-9)}%</strong> обеспечено · из {one.q} {one.item.unit}
    <div className="my-2 flex h-3 overflow-hidden rounded-full">{segments.map((n,i)=><span key={i} style={{width:n/one.q*100+"%",background:["#129875","#3976e9","#efa937","#dce3ee"][i]}}/>)}</div>
    <div className="grid grid-cols-2 gap-1">{segments.map((n,i)=><span key={i}>{labels[i+1]} · <b>{n}</b></span>)}</div></>:<p>Позиций · {rows.length} · полностью обеспечено · {rows.filter(r=>!r.issue&&!r.gap).length}</p>}
    {!!review&&<p className="text-amber-700">Требуют сверки · {review}</p>}</div>
   <div className="rounded-xl bg-primary/5 p-4 text-primary">{move?"После перемещений":"Предварительно к закупке"}
    <div className="text-xl font-semibold">{one?(one.issue?"Нужна сверка":buy[0]+" "+(one.item.unit??"")):"Позиций · "+need.length}</div>
    {!!priced&&!review&&<p>По ценам заявки · {total.toLocaleString("ru-RU",{maximumFractionDigits:2})} ₽</p>}
   </div>
  </div>
  {rows.some(r=>r.plan?.moves.length)&&<label className="flex gap-2"><input type="checkbox" checked={move} onChange={e=>{setMove(e.target.checked);setDraft(false)}}/>Учесть предложенные перемещения в расчёте закупки</label>}
  <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">Расчёт по позициям · {rows.length}</summary>
   <div className="mt-2 hidden grid-cols-6 text-xs text-muted-foreground md:grid">{labels.map(l=><span key={l}>{l}</span>)}</div>
   {rows.map((r,i)=><div key={i} className="border-t py-2"><b>{r.item.name} · {r.item.unit}</b>
    {r.issue?<p className="text-amber-700">{r.issue}</p>:<div className="grid grid-cols-3 gap-y-2 md:grid-cols-6">{[r.q,r.accepted,r.reserve,r.road,r.gap,buy[i]].map((v,j)=><div key={j} className="break-all"><span className="block text-xs text-muted-foreground md:hidden">{labels[j]}</span>{v}</div>)}</div>}
   </div>)}
  </details>
  {canQuote&&!!need.length&&!review&&<><Button size="sm" onClick={()=>setDraft(!draft)}>{draft?"Скрыть черновик":"Подготовить запрос КП"}</Button>
   {draft&&<textarea aria-label="Черновик запроса КП" className="min-h-32 w-full rounded-lg border bg-background p-3" readOnly value={"Добрый день! Просим предоставить цены, наличие и сроки поставки по позициям:\n"+rows.map((r,i)=>buy[i]>0?r.item.name+" — "+buy[i]+" "+r.item.unit:"").filter(Boolean).join("\n")}/>}</>}
  <details><summary className="cursor-pointer font-medium">Наличие на складах</summary>{stock.map((item:any,i:number)=>{
  const plan=rows[i].plan;
  return <div key={i} className="text-sm">
  <strong>{item.name}</strong> · Потребность {item.quantity} {item.unit}
  {item.match_count!==1?<p className="text-muted-foreground">{item.match_count>1?"Неоднозначная номенклатура":"Точное совпадение не найдено"}</p>:
   <>{item.warehouses.map((w:any)=><div key={w.id} className="border-t py-1">
    {w.name} · факт {w.actual} · резерв {w.reserved} · доступно {w.available}
   </div>)}
   {!item.warehouses.length&&<p>Складов нет.</p>}
   {plan?<div className="my-2 rounded-md bg-muted p-2">
    <p>Из свободного остатка объекта · {plan.local} {item.unit}</p>
    <p>Не хватает на объекте · {plan.shortage} {item.unit}</p>
    {plan.moves.length>0&&<p>Возможное перемещение · {Number(plan.moves.reduce((sum,m)=>sum+m.quantity,0).toPrecision(15))} {item.unit}</p>}
    <strong>{plan.moves.length?"После предложенных перемещений останется закупить":"Расчётно к закупке"} · {plan.missing} {item.unit}</strong>
   </div>:<p className="text-amber-700">Расчёт недоступен. Проверьте объект, количество, единицы и склады.</p>}
   {item.warehouses.filter((w:any)=>Number(item.min_stock)>0&&Number(w.available)>Number(item.min_stock)).map((w:any)=><p key={w.id} className="text-muted-foreground">
    {w.name}: выше минимального уровня на {Number(w.available)-Number(item.min_stock)} {item.unit}
   </p>)}
   {item.warehouses.filter((w:any)=>w.last_movement&&Date.now()-Date.parse(w.last_movement)>90*86400000&&Number(w.available)>0).map((w:any)=><p key={w.id} className="text-muted-foreground">{w.name}: нет движений более 90 дней, проверьте неликвид.</p>)}
   {plan?.moves.map(s=><div key={s.source.id} className="rounded bg-muted p-2">
    Переместить {s.quantity} {item.unit}: {s.source.name} → {s.target.name}
    <a className="ml-2 text-primary underline" href={`/warehouse?moveProduct=${encodeURIComponent(s.productId)}&from=${encodeURIComponent(s.source.id)}&to=${encodeURIComponent(s.target.id)}&quantity=${s.quantity}`}>Подготовить</a>
   </div>)}
   <a className="text-primary underline" href="/warehouse">Проверить пополнение и резервы</a></>}
 </div>})}</details><p className="text-xs text-muted-foreground">Закупка учитывает свободные остатки объекта. При наличии приёмки по товару свободный запас повторно не вычитается. Перемещения требуют подтверждения. Проверьте неотгруженные заказы.</p><p className="text-xs text-muted-foreground"></p></div>;
}
