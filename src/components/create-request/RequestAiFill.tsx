import { useState, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Sparkles, Loader2, FileUp, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { supabase } from "@/integrations/supabase/client";
import { ProcurementVoiceInput } from "@/components/ProcurementVoiceInput";
import { normalizeRecognizedItems, mergeRecognizedItems, type RequestItem } from "@/lib/invoiceAutofill";

const labels = {
  description:"Название заявки", applicant_justification:"Обоснование", comments:"Комментарий",
  quantity:"Количество", unit:"Единица измерения", priority:"Приоритет", object_id:"Объект",
  applicant:"Заявитель", executor:"Исполнитель", equipment_id:"Техника", invoice_number:"Номер счёта",
  amount:"Сумма счёта", planned_delivery_date:"Плановая поставка", contractor:"Поставщик",
} as const;
type Field=keyof typeof labels;
type Proposal={field:Field;value:string;selected:boolean};
const numeric=new Set<Field>(["quantity","amount"]);
const readDataUrl=(file:File)=>new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file);
});

export function RequestAiFill({form,organizationId,disabled,editing=false,objectNames={},items=[],onItemsChange,onIntakeFile}:{
  form:UseFormReturn;organizationId:string|null|undefined;disabled?:boolean;editing?:boolean;objectNames?:Record<string,string>;
  items?:RequestItem[];onItemsChange?:(items:RequestItem[])=>void;onIntakeFile?:(file:File)=>void;
}) {
  const {hasPermission,loading}=useUserPermissions();
  const [intakeText,setIntakeText]=useState("");
  const fileInput=useRef<HTMLInputElement>(null),photoInput=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [rows,setRows]=useState<Proposal[]>([]),[positions,setPositions]=useState<Array<RequestItem & {selected:boolean}>>([]);
  const [reason,setReason]=useState(""),[stock,setStock]=useState<Array<{id:string;name:string;balances?:Array<{quantity:number}>}>>([]);
  const [duplicates,setDuplicates]=useState<Array<{id:string;description:string;status:string}>>([]);
  const [equipment,setEquipment]=useState<Record<string,string>>({}),[contracts,setContracts]=useState<Record<string,string>>({});
  const [message,setMessage]=useState("");
  const lastInput=useRef<{voice?:string;file?:File;source:string;result?:string}|null>(null);
  const [clarifications,setClarifications]=useState<Array<{field:Field;options:Array<{value:string;label:string}>}>>([]);
  const valueFor=(field:Field,value:string)=>{
    if(!numeric.has(field))return value;
    const number=Number(value);if(!Number.isFinite(number)||number<(field==="quantity"?1:0))throw new Error("Проверьте числовые значения.");
    return number;
  };
  const apply=()=>{
    try{
      const selected=rows.filter(r=>r.selected);
      for(const r of selected){
        valueFor(r.field,r.value);
        if(r.field==="object_id"&&!objectNames[r.value])throw new Error("Выберите существующий объект.");
        if(r.field==="equipment_id"&&!equipment[r.value])throw new Error("Выберите существующую технику.");
      }
      for(const r of selected)form.setValue(r.field,valueFor(r.field,r.value),{shouldDirty:true,shouldValidate:true});
      if(onItemsChange&&positions.some(p=>p.selected))
        onItemsChange(mergeRecognizedItems(items,positions.filter(p=>p.selected).map(({selected,...p})=>p)).items);
      form.setValue("ai_intake_used",true,{shouldDirty:true});
      setRows([]);setPositions([]);setMessage("Выбранные изменения применены.");setError("");
    }catch(e){setError(e instanceof Error?e.message:"Проверьте предложения.");}
  };
  const generate=async(voice?:string,file?:File,deepOpenai=false,original?:string)=>{
    if(!organizationId||busy)return;
    const title=String(form.getValues("description")??"");
    const source=original??(voice||intakeText.trim()||(!file?title:""));
    if(!source.trim()&&!file)return;
    setBusy(true);setError("");setMessage("");setRows([]);setPositions([]);setReason("");setClarifications([]);
    try{
      let text=source,dataUrl:string|undefined;
      if(file&&!voice){
        if(file.size>15*1024*1024)throw new Error("Файл должен быть меньше 15 МБ.");
        if(/\.(xlsx|xls|csv)$/i.test(file.name)){
          const XLSX=await import("xlsx"),book=XLSX.read(await file.arrayBuffer(),{type:"array",sheetRows:102});
          if(book.SheetNames.length>5)throw new Error("Оставьте не более пяти листов.");
          for(const name of book.SheetNames){const range=book.Sheets[name]["!fullref"]||book.Sheets[name]["!ref"];
            if(range&&XLSX.utils.decode_range(range).e.r>=100)throw new Error("Оставьте не более 100 строк на листе.");}
          text+="\n"+book.SheetNames.map(n=>XLSX.utils.sheet_to_csv(book.Sheets[n])).join("\n");
          if(text.length>30000)throw new Error("Таблица слишком большая.");
        }else{
          if(!["application/pdf","image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Выберите PDF, Excel или изображение.");
          dataUrl=await readDataUrl(file);
        }
      }
      const current=Object.fromEntries((Object.keys(labels) as Field[]).map(k=>[k,form.getValues(k)]));
      const previous=deepOpenai?lastInput.current?.result:undefined;
      const {data,error:invokeError}=await supabase.functions.invoke("ai-request-fill",{body:{organizationId,text:text.slice(0,30000),dataUrl,current,voiceCorrection:!!voice,deepOpenai,previous}});
      if(invokeError||!data?.fields)throw new Error("AI недоступен. Ручное заполнение остаётся доступным.");
      lastInput.current={voice,file,source,result:JSON.stringify(data.fields).slice(0,30000)};
      const eq=Object.fromEntries((data.equipment??[]).map((e:any)=>[e.id,[e.brand,e.model,e.plate_number].filter(Boolean).join(" · ")])) as Record<string,string>;
      setEquipment(eq);
      setContracts(Object.fromEntries((data.objects??[]).filter((o:any)=>o.contract_number).map((o:any)=>[o.id,o.contract_number])));
      const next:Proposal[]=[];let applied=0;
      for(const field of Object.keys(labels) as Field[]){
        const v=data.fields[field];if((typeof v!=="string"&&typeof v!=="number")||!String(v).trim())continue;
        const old=form.getValues(field);if(String(old??"")===String(v))continue;
        if(field==="object_id"&&!objectNames[String(v)]||field==="equipment_id"&&!eq[String(v)])continue;
        const dirty=form.getFieldState(field).isDirty;
        const defaultValue=!editing&&(field==="priority"&&old==="Планово"||field==="quantity"&&old===1||field==="unit"&&old==="шт");
        const safe=!!voice&&Array.isArray(data.explicitFields)&&data.explicitFields.includes(field)||
          !dirty&&(old==null||old===""||defaultValue);
        if(safe){form.setValue(field,valueFor(field,String(v)),{shouldDirty:true,shouldValidate:true});applied++;}
        else next.push({field,value:String(v),selected:false});
      }
      if(applied)form.setValue("ai_intake_used",true,{shouldDirty:true});
      setRows(next);setReason(data.priorityReason??"");
      setClarifications(Array.isArray(data.clarifications)?data.clarifications.filter((c:any)=>c.field in labels):[]);
      setDuplicates(Array.isArray(data.duplicates)?data.duplicates:[]);
      setStock(Array.isArray(data.stock)?data.stock:[]);
      setPositions(normalizeRecognizedItems(data.fields.items).map(p=>({...p,selected:!items.length})));
      setMessage(applied?"Новые поля заполнены. Проверьте форму.":next.length?"Проверьте предложенные изменения ниже.":"Новых значений не найдено.");
      if(file&&!voice&&!deepOpenai) onIntakeFile?.(file);
    }catch(e){setError(e instanceof Error?e.message:"Не удалось заполнить форму.");}
    finally{setBusy(false);}
  };
  if(loading||!hasPermission("ai.use")||!organizationId)return null;
  const selectedObject=form.watch("object_id");
  return <section className="request-smart-input" aria-label="Умное создание заявки">
    <div className="request-smart-input__heading"><Sparkles className="h-4 w-4 text-primary"/>
      <span>Умное создание заявки</span></div>
    <Textarea value={intakeText} onChange={e=>setIntakeText(e.target.value)} disabled={disabled||busy}
      aria-label="Описание для умного заполнения"
      placeholder="Опишите потребность своими словами или надиктуйте её"
      className="request-smart-input__text" />
    <div className="request-smart-input__actions">
      <input ref={fileInput} type="file" className="sr-only" accept=".pdf,.xlsx,.xls,.csv"
        onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void generate(undefined,f);}} />
      <input ref={photoInput} type="file" className="sr-only" accept="image/png,image/jpeg,image/webp"
        onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void generate(undefined,f);}} />
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy} onClick={()=>fileInput.current?.click()}>
        <FileUp className="mr-1.5 h-4 w-4"/>Файл</Button>
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy} onClick={()=>photoInput.current?.click()}>
        <ImagePlus className="mr-1.5 h-4 w-4"/>Фото</Button>
      <Button type="button" variant="outline" size="sm" disabled={disabled||busy||!intakeText.trim()} onClick={()=>void generate()}>
        {busy?<Loader2 className="mr-1.5 h-4 w-4 animate-spin"/>:<Sparkles className="mr-1.5 h-4 w-4"/>}Заполнить</Button>
      <div className="request-smart-input__voice">
        <ProcurementVoiceInput organizationId={organizationId} compact disabled={disabled||busy} onText={v=>{setIntakeText(v);void generate(v);}} />
      </div>
    </div>
    {lastInput.current&&<Button type="button" variant="outline" size="sm" disabled={busy||disabled}
      onClick={()=>{const last=lastInput.current;if(last)void generate(last.voice,last.file,true,last.source);}}>Углубить через OpenAI</Button>}
    {message&&<p role="status" className="text-sm">{message}</p>}
    {reason&&<p className="text-xs text-muted-foreground">Основание приоритета: {reason}</p>}
    {selectedObject&&contracts[selectedObject]&&<p className="text-xs text-muted-foreground">Контракт объекта: {contracts[selectedObject]}</p>}
    {clarifications.length>0&&<p className="text-sm font-semibold">Нужно уточнить</p>}
    {clarifications.map(c=><label key={c.field} className="block space-y-1 text-sm">Уточните · {labels[c.field]}
      <select className="block w-full rounded-md border bg-background p-2" value="" onChange={e=>{
        form.setValue(c.field,e.target.value,{shouldDirty:true,shouldValidate:true});
        form.setValue("ai_intake_used",true,{shouldDirty:true});
        setClarifications(old=>old.filter(x=>x.field!==c.field));
      }}><option value="">Выберите из справочника</option>{c.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </label>)}
    {rows.length>0&&<div className="space-y-2"><p className="text-sm font-medium">Изменения существующих значений</p>
      {rows.map(r=><label key={r.field} className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={r.selected} onChange={e=>setRows(old=>old.map(x=>x.field===r.field?{...x,selected:e.target.checked}:x))}/>
        <span className="min-w-0 flex-1">{labels[r.field]} · сейчас {r.field==="object_id"?objectNames[form.getValues(r.field)]||"—":r.field==="equipment_id"?equipment[form.getValues(r.field)]||"—":String(form.getValues(r.field)??"—")}
        {r.field==="object_id"?<select className="block w-full rounded border bg-background p-1" value={r.value} onChange={e=>setRows(old=>old.map(x=>x.field===r.field?{...x,value:e.target.value}:x))}>
          {Object.entries(objectNames).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>:
          r.field==="equipment_id"?<select className="block w-full rounded border bg-background p-1" value={r.value} onChange={e=>setRows(old=>old.map(x=>x.field===r.field?{...x,value:e.target.value}:x))}>
            {Object.entries(equipment).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>:
          <Input aria-label={labels[r.field]} value={r.value} onChange={e=>setRows(old=>old.map(x=>x.field===r.field?{...x,value:e.target.value}:x))}/>}</span>
      </label>)}</div>}
    {positions.length>0&&<div className="space-y-1"><p className="text-sm font-medium">Позиции для добавления</p>{positions.map((p,i)=>
      <label key={i} className="flex gap-2 text-sm"><input type="checkbox" checked={p.selected} onChange={e=>setPositions(old=>old.map((x,j)=>i===j?{...x,selected:e.target.checked}:x))}/>{p.name} · {p.quantity} {p.unit}</label>)}</div>}
    {(rows.length>0||positions.length>0)&&<Button type="button" size="sm" disabled={!rows.some(r=>r.selected)&&!positions.some(p=>p.selected)} onClick={apply}>Применить выбранное</Button>}
    {duplicates.length>0&&<p className="text-xs text-muted-foreground">Похожие заявки · {duplicates.map(d=>d.description).join(" · ")}</p>}
    {stock.length>0&&<p className="text-xs text-muted-foreground">Совпадения на складе · {stock.map(s=>s.name+" ("+(s.balances?.reduce((n,b)=>n+Number(b.quantity),0)??"—")+")").join(" · ")}</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
