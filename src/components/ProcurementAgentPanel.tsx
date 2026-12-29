import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ProcurementRequestPicker({organizationId,onSelect}:{organizationId:string;onSelect:(ids:string[])=>void}) {
 const [term,setTerm]=useState("");
 const [search,setSearch]=useState("");
 const [selected,setSelected]=useState<string[]>([]);
 const found=useQuery({queryKey:["procurement-request-picker",organizationId,search],enabled:search.length>=3,queryFn:async()=>{
   const {data,error}=await supabase.from("requests").select("id,description,status").eq("organization_id",organizationId)
     .ilike("description",`%${search.replace(/[%_\\]/g,"")}%`).limit(20);
   if(error) throw error;
   return data??[];
 }});
 return <section className="space-y-3 rounded-lg border p-3">
   <h2 className="font-semibold">Выберите заявки для отработки</h2>
   <div className="flex gap-2"><Input value={term} onChange={e=>setTerm(e.target.value)} placeholder="Название позиции в заявке"/>
     <Button variant="outline" disabled={term.trim().length<3} onClick={()=>setSearch(term.trim())}>Найти</Button></div>
   {found.isError&&<p role="alert">Не удалось загрузить заявки.</p>}
   {search&&!found.isFetching&&!found.data?.length&&<p className="text-sm">Заявки не найдены.</p>}
   {found.data?.map(r=><label key={r.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selected.includes(r.id)}
     onChange={e=>setSelected(old=>e.target.checked?[...old,r.id].slice(0,20):old.filter(id=>id!==r.id))}/>{r.description} · {r.status}</label>)}
   <Button disabled={!selected.length} onClick={()=>onSelect(selected)}>Открыть отработку</Button>
 </section>;
}

type Job = {id:string;request_id:string;status:string;step:number;error?:string;result:any;public_query:string};
const stages=["Проверка заявки и истории","Поиск поставщиков","Подготовка запроса КП"];
export function ProcurementAgentPanel({organizationId,requestIds}:{organizationId:string;requestIds:string[]}) {
 const [query,setQuery]=useState("");
 const [approved,setApproved]=useState(false);
 const [bulkSearch,setBulkSearch]=useState(false);
 const [bulkQueries,setBulkQueries]=useState<Record<string,string>>({});
 const descriptions=useQuery({queryKey:["procurement-public-descriptions",organizationId,requestIds.join(",")],
   enabled:bulkSearch&&requestIds.length>1,queryFn:async()=>{
     const {data,error}=await supabase.from("requests").select("id,description").eq("organization_id",organizationId).in("id",requestIds);
     if(error)throw error;
     return data??[];
   }});
 const [jobs,setJobs]=useState<Job[]>([]);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const invoke=async(body:Record<string,unknown>)=>{
   const {data,error}=await supabase.functions.invoke("procurement-agent",{body:{...body,organizationId}});
   if(error||!data?.id) throw new Error("Агент недоступен. Проверьте доступ и настройки шлюза.");
   return data as Job;
 };
 const history=useQuery({queryKey:["procurement-jobs",organizationId,requestIds.join(",")],enabled:!!requestIds.length,queryFn:async()=>{
   const {data,error}=await (supabase as any).from("ai_procurement_jobs").select("*").eq("organization_id",organizationId)
     .in("request_id",requestIds.slice(0,20)).order("created_at",{ascending:false}).limit(40);
   if(error) throw error; return data as Job[];
 }});
 useEffect(()=>{setJobs(history.data??[]);},[history.data]);
 const active=jobs.filter(j=>["queued","running"].includes(j.status));
 const activeKey=active.map(j=>j.id).join(",");
 useEffect(()=>{
   if(!activeKey)return;
   let live=true;
   const tick=async()=>{
     const updates=await Promise.all(activeKey.split(",").map(async jobId=>{
       try{return await invoke({action:"get",jobId});}catch{return null;}
     }));
     if(live)setJobs(old=>old.map(j=>updates.find(u=>u?.id===j.id)??j));
   };
   const timer=setInterval(()=>void tick(),5000);
   return()=>{live=false;clearInterval(timer);};
 },[activeKey,organizationId]);
 const start=async()=>{
   if(busy)return;
   setBusy(true);setError("");
   try{
     const created:Job[]=[];
     for(const requestId of requestIds.slice(0,20)){
       const publicQuery=requestIds.length===1?query:bulkSearch?(bulkQueries[requestId]??descriptions.data?.find(r=>r.id===requestId)?.description??""):"";
       const j=await invoke({action:"start",requestId,publicQuery,approved});
       created.push(j);
       setJobs(old=>[j,...old.filter(x=>x.id!==j.id)]);
     }
   }catch(e){setError(e instanceof Error?e.message:"Ошибка запуска.");}finally{setBusy(false);}
 };
 const cancel=async(id:string)=>{try{const j=await invoke({action:"cancel",jobId:id});setJobs(old=>old.map(x=>x.id===id?j:x));}catch{setError("Не удалось отменить поручение.");}};
 const review=async(id:string)=>{try{const j=await invoke({action:"review",jobId:id});setJobs(old=>old.map(x=>x.id===id?j:x));}catch{setError("Не удалось подтвердить результат.");}};
 if(!requestIds.length)return null;
 return <section className="space-y-3 rounded-lg border p-3">
   <h2 className="font-semibold">Отработка заявок с AI</h2>
   <p className="text-sm text-muted-foreground">Выбрано {requestIds.length}. Проверим историю закупок и доступные остатки, подготовим запрос КП.</p>
   {requestIds.length===1?<><label className="block text-sm">Публичное описание товара для поиска</label>
     <Input value={query} maxLength={200} onChange={e=>{setQuery(e.target.value);setApproved(false);}} placeholder="Цепи противоскольжения CAT160"/>
     <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>Подтверждаю передачу этого описания в интернет-поиск OpenAI.</label></>
     :<><label className="flex gap-2 text-sm"><input type="checkbox" checked={bulkSearch} onChange={e=>{setBulkSearch(e.target.checked);setApproved(false);}}/>Включить платный интернет-поиск для выбранных заявок</label>
       {bulkSearch&&<>{descriptions.isError&&<p role="alert">Не удалось загрузить описания.</p>}
         {descriptions.data?.map(r=><label key={r.id} className="block space-y-1 text-sm">Публичное описание
           <Input maxLength={200} value={bulkQueries[r.id]??r.description} onChange={e=>{setBulkQueries(old=>({...old,[r.id]:e.target.value}));setApproved(false);}}/></label>)}
         <label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>Подтверждаю передачу показанных описаний в OpenAI. Проверил отсутствие закрытых данных.</label>
       </>}</>}
   <Button disabled={busy||requestIds.length>20||requestIds.length===1&&!!query&&(!approved||query.trim().length<3)||
     requestIds.length>1&&bulkSearch&&(!approved||descriptions.data?.length!==requestIds.length||
       descriptions.data.some(r=>{const q=bulkQueries[r.id]??r.description;return q.trim().length<3||q.length>200;}))} onClick={()=>void start()}>Запустить отработку</Button>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {jobs.map(j=><article key={j.id} className="space-y-2 rounded-md border p-3 text-sm">
     <p className="font-medium">{j.status==="completed"?"Завершено":j.status==="cancelled"?"Отменено":j.status==="failed"?"Ошибка":stages[j.step]??"В очереди"}</p>
     {j.result?.analysis&&<p>{j.result.analysis.description} · Найдено предыдущих заявок {j.result.analysis.previous?.length??0}
       {j.result.analysis.stock===null&&" · Остатки недоступны"}</p>}
     {j.result?.analysis?.questions?.map((q:string,i:number)=><p key={i}>Уточнить: {q}</p>)}
     {j.result?.analysis?.missingCharacteristics?.map((q:string,i:number)=><p key={i}>Характеристика: {q}</p>)}
     {j.result?.analysis?.previous?.map((r:{id:string;description:string})=><a key={r.id} href={`/requests?request=${encodeURIComponent(r.id)}`} className="block text-primary underline">{r.description}</a>)}
     {j.result?.search?.text&&<p className="whitespace-pre-wrap">{j.result.search.text}</p>}
     {j.result?.search?.checkedAt&&<p className="text-muted-foreground">Проверено {new Date(j.result.search.checkedAt).toLocaleString("ru-RU")}. Цены и наличие требуют проверки.</p>}
     {j.result?.search?.sources?.map((s:{url:string;title:string})=><a key={s.url} className="block text-primary underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}
     {j.result?.rfq&&<><p className="whitespace-pre-wrap">{j.result.rfq}</p><Button size="sm" variant="outline" onClick={()=>void navigator.clipboard.writeText(j.result.rfq)}>Скопировать запрос КП</Button></>}
     {j.error&&<p role="alert">{j.error}</p>}
     {j.status==="completed"&&(j.result?.reviewedAt?<p className="text-muted-foreground">Результат подтверждён и сохранён в поручении заявки.</p>:<Button size="sm" variant="outline" onClick={()=>void review(j.id)}>Подтвердить результат</Button>)}
     {["queued","running"].includes(j.status)&&<Button size="sm" variant="outline" onClick={()=>void cancel(j.id)}>Отменить</Button>}
   </article>)}
 </section>;
}
