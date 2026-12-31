import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_SIGNATURE } from "../../../supabase/functions/_shared/procurementMail";

const db=supabase as any;
export function ProcurementMailSettings({organizationId}:{organizationId:string}){
 const [signature,setSignature]=useState(""),[path,setPath]=useState<string|null>(null),[file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let live=true;setLoaded(false);
  void Promise.all([db.from("procurement_mail_settings").select("signature,card_path").eq("organization_id",organizationId).maybeSingle(),
   supabase.from("organizations").select("name").eq("id",organizationId).single()]).then(([settings,org])=>{
    if(!live)return;
    if(settings.error){setMessage("Не удалось загрузить настройки.");return;}
    setSignature(settings.data?.signature??(/сахаресурс/iu.test(org.data?.name??"")?DEFAULT_SIGNATURE:""));
    setPath(settings.data?.card_path??null);setLoaded(true);
  });return()=>{live=false;};
 },[organizationId]);
 const save=async()=>{
  if(!loaded||!signature.trim())return;
  setBusy(true);setMessage("");
  try{
   let next=path;
   if(file){
    if(file.type!=="application/pdf"||file.size>5242880)throw new Error("Выберите PDF до 5 МБ.");
    const bytes=new TextDecoder().decode((await file.arrayBuffer()).slice(0,5));
    if(bytes!=="%PDF-")throw new Error("Файл не является PDF.");
    next=organizationId+"/"+crypto.randomUUID()+".pdf";
    const uploaded=await supabase.storage.from("procurement-company-cards").upload(next,file,{contentType:"application/pdf"});
    if(uploaded.error)throw new Error("Не удалось загрузить карточку.");
   }
   const {error}=await db.from("procurement_mail_settings").upsert({organization_id:organizationId,signature:signature.trim(),card_path:next,updated_at:new Date().toISOString()});
   if(error)throw new Error("Не удалось сохранить настройки.");
   setPath(next);setFile(null);setMessage("Настройки сохранены.");
  }catch(e){setMessage(e instanceof Error?e.message:"Ошибка сохранения.");}finally{setBusy(false);}
 };
 return <div className="space-y-3">
  <p className="text-sm text-muted-foreground">Загрузите оригинальную PDF-карточку организации. Подпись применяется к новым письмам.</p>
  <label className="block space-y-1 text-sm">Подпись<Textarea value={signature} maxLength={1000} onChange={e=>setSignature(e.target.value)} /></label>
  <label className="block space-y-1 text-sm">Карточка предприятия, PDF<input type="file" accept="application/pdf,.pdf" className="block max-w-full text-sm" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
  <p className="text-xs text-muted-foreground">{path?"Карточка сохранена":"Карточка не загружена"}</p>
  <Button size="sm" disabled={busy||!loaded||!signature.trim()} onClick={()=>void save()}>Сохранить настройки</Button>
  {message&&<p role="status" className="text-sm">{message}</p>}
 </div>;
}
