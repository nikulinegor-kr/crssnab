import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { supabase } from "@/integrations/supabase/client";
import { ProcurementVoiceInput } from "@/components/ProcurementVoiceInput";
import { normalizeRecognizedItems, mergeRecognizedItems, type RequestItem } from "@/lib/invoiceAutofill";

const labels = {
  description: "Описание заявки", applicant_justification: "Обоснование",
  comments: "Комментарий", quantity: "Количество", unit: "Единица измерения",
  priority: "Приоритет", object_id: "Объект", applicant: "Заявитель",
  invoice_number: "Номер счёта", amount: "Сумма счёта",
} as const;
type Field = keyof typeof labels;
type Proposal = { field: Field; value: string; selected: boolean };
const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

export function RequestAiFill({ form, organizationId, disabled, objectNames = {}, items = [], onItemsChange }: {
  form: UseFormReturn; organizationId: string | null | undefined; disabled?: boolean; objectNames?: Record<string, string>;
  items?:RequestItem[]; onItemsChange?:(items:RequestItem[])=>void;
}) {
  const { hasPermission, loading } = useUserPermissions();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Proposal[] | null>(null);
  const [duplicates, setDuplicates] = useState<Array<{id:string;description:string;status:string}>>([]);
  const [category, setCategory] = useState("");
  const [stock,setStock]=useState<Array<{id:string;name:string;balances?:Array<{quantity:number}>}>>([]);
  const [positions,setPositions]=useState<Array<RequestItem & {selected:boolean}>>([]);
  const generate = async () => {
    if (!organizationId || (!text.trim() && !file)) return;
    setBusy(true); setError("");
    try {
      let sourceText = text.trim();
      let dataUrl: string | undefined;
      if (file) {
        if (file.size > 15 * 1024 * 1024) throw new Error("Файл должен быть меньше 15 МБ.");
        if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
          const XLSX = await import("xlsx");
          const book = XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: 102 });
          if (book.SheetNames.length > 5) throw new Error("Оставьте в файле не более пяти листов.");
          for (const name of book.SheetNames) {
            const sheet = book.Sheets[name];
            const range = sheet["!fullref"] || sheet["!ref"];
            if (range && XLSX.utils.decode_range(range).e.r >= 100) throw new Error("Оставьте не более 100 строк на листе.");
          }
          const table = book.SheetNames.slice(0, 5).map(name => XLSX.utils.sheet_to_csv(book.Sheets[name])).join("\n");
          if (!table.trim()) throw new Error("В таблице нет данных.");
          if (table.length > 25000) throw new Error("Таблица слишком большая. Сократите её перед распознаванием.");
          sourceText += "\n" + table;
        } else {
          if (!["application/pdf","image/png","image/jpeg","image/webp"].includes(file.type)) throw new Error("Выберите PDF, Excel или изображение.");
          dataUrl = await readDataUrl(file);
        }
      }
      const { data, error: invokeError } = await supabase.functions.invoke("ai-request-fill", {
        body: { organizationId, text: sourceText.slice(0, 30000), dataUrl,
          current: Object.fromEntries((Object.keys(labels) as Field[]).map(key => [key, form.getValues(key)])) },
      });
      if (invokeError || !data?.fields) throw new Error("Не удалось подготовить предложения. Можно заполнить форму вручную.");
      const next: Proposal[] = [];
      for (const field of Object.keys(labels) as Field[]) {
        const value = data.fields[field];
        if ((typeof value === "string" || typeof value === "number") && String(value).trim() &&
            String(form.getValues(field) ?? "") !== String(value)) next.push({ field, value: String(value), selected: true });
      }
      setRows(next); setDuplicates(Array.isArray(data.duplicates) ? data.duplicates : []);
      setPositions(normalizeRecognizedItems(data.fields.items).map(item=>({...item,selected:true})));
      setStock(Array.isArray(data.stock)?data.stock:[]);
      setCategory(typeof data.fields.category === "string" ? data.fields.category : "");
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка подготовки черновика."); }
    finally { setBusy(false); }
  };
  const apply = () => {
    for (const row of rows ?? []) {
      if (!row.selected) continue;
      const value = row.field === "quantity" || row.field === "amount" ? Number(row.value) : row.value;
      if (row.field === "quantity" && (!Number.isFinite(value) || Number(value) < 1)) {
        setError("Количество должно быть не меньше 1."); return;
      }
      if (row.field === "amount" && (!Number.isFinite(value) || Number(value) < 0)) {
        setError("Сумма должна быть неотрицательным числом."); return;
      }
      if (row.field === "object_id" && !Object.prototype.hasOwnProperty.call(objectNames, row.value)) {
        setError("Выберите существующий объект."); return;
      }
    }
    for (const row of rows ?? []) if (row.selected)
      form.setValue(row.field, row.field === "quantity" || row.field === "amount" ? Number(row.value) : row.value, { shouldDirty: true, shouldValidate: true });
    if(onItemsChange&&positions.some(p=>p.selected))
      onItemsChange(mergeRecognizedItems(items,positions.filter(p=>p.selected).map(({selected,...p})=>p)).items);
    setOpen(false);
  };
  const change = (field: Field, patch: Partial<Proposal>) => setRows(prev => prev?.map(r => r.field === field ? { ...r, ...patch } : r) ?? null);
  if (loading || !hasPermission("ai.use")) return null;
  return <>
    <Button type="button" variant="outline" size="sm" disabled={disabled || !organizationId}
      onClick={() => { setRows(null); setError(""); setText(String(form.getValues("description") ?? "")); setFile(null); setDuplicates([]); setCategory(""); setPositions([]); setStock([]); setOpen(true); }}>
      <Sparkles className="mr-1.5 h-4 w-4" />Заполнить с помощью AI
    </Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Заполнение заявки с помощью AI</DialogTitle>
          <DialogDescription>Проверьте предложения перед применением к форме.</DialogDescription></DialogHeader>
        {rows === null ? <div className="space-y-3">
          <Textarea value={text} onChange={e => setText(e.target.value)} maxLength={30000} placeholder="Опишите закупку или вставьте текст" />
          {organizationId&&<ProcurementVoiceInput organizationId={organizationId} onText={value=>setText(old=>(old+"\n"+value).trim().slice(0,30000))} />}
          <Input type="file" accept=".pdf,.xlsx,.xls,.csv,image/png,image/jpeg,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} />
          <Button type="button" disabled={busy || (!text.trim() && !file)} onClick={generate}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Подготовить предложения
          </Button>
        </div> : <div className="space-y-3">
          {category && <p className="text-sm text-muted-foreground">Предлагаемая категория: {category}</p>}
          <div className="space-y-2">
            <div className="hidden grid-cols-3 gap-2 text-xs font-medium text-muted-foreground sm:grid"><span>Поле</span><span>Сейчас</span><span>Предложение</span></div>
            {rows.map(row => {
              const current = String(form.getValues(row.field) ?? "");
              return <div key={row.field} className="grid gap-2 rounded-md border p-2 sm:grid-cols-3 sm:items-center">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={row.selected} onChange={e => change(row.field,{selected:e.target.checked})} />{labels[row.field]}</label>
                <span className="break-words text-sm text-muted-foreground">{row.field === "object_id" ? objectNames[current] || "—" : current || "—"}</span>
                {row.field === "object_id" ? <select className="rounded-md border bg-background p-2 text-sm" value={row.value} onChange={e => change(row.field,{value:e.target.value})}>
                  {Object.entries(objectNames).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
                </select> : <Input aria-label={labels[row.field]} value={row.value} onChange={e => change(row.field,{value:e.target.value})} />}
              </div>;
            })}
          </div>
          {!rows.length && <p className="text-sm">Новых значений не найдено.</p>}
          {!!positions.length&&onItemsChange&&<div className="space-y-2 rounded-md border p-3">
            <p className="font-medium">Предлагаемые позиции</p>
            {positions.map((p,i)=><label key={i} className="flex gap-2 text-sm"><input type="checkbox" checked={p.selected}
              onChange={e=>setPositions(old=>old.map((x,j)=>i===j?{...x,selected:e.target.checked}:x))}/>
              {p.name} · {p.quantity} {p.unit}{p.price!==null&&` · ${p.price}`}</label>)}
          </div>}
          {!!duplicates.length && <div className="rounded-md border p-3 text-sm"><p className="font-medium">Возможные дубликаты</p>{duplicates.map(d => <p key={d.id}>{d.description} · {d.status}</p>)}</div>}
          {!!stock.length&&<div className="rounded-md border p-3 text-sm"><p className="font-medium">Возможные совпадения на складе</p>
            {stock.map(s=><p key={s.id}>{s.name} · остаток {s.balances?.reduce((sum,b)=>sum+Number(b.quantity),0)??"неизвестен"}</p>)}</div>}
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={!rows.some(r => r.selected)&&!positions.some(p=>p.selected)} onClick={apply}>Применить выбранное</Button>
            <Button type="button" variant="outline" onClick={() => { setRows(null); setError(""); }}>Назад</Button></div>
        </div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Отмена</Button>
      </DialogContent>
    </Dialog>
  </>;
}
