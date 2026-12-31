import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ProcurementRequestPicker } from "@/components/ProcurementAgentPanel";
import { ProcurementMailDialog } from "@/components/ProcurementMailDialog";
import type { MailKind } from "../../supabase/functions/_shared/procurementMail";

export function SupplierProcurementActions({organizationId,supplierId}:{organizationId:string;supplierId:string}){
 const [kind,setKind]=useState<MailKind>("quote"),[open,setOpen]=useState(false),[ids,setIds]=useState<string[]>([]);
 const start=(k:MailKind)=>{setKind(k);setIds([]);setOpen(true);};
 return <div className="flex flex-wrap gap-2">
  <Button size="sm" variant="outline" onClick={()=>start("quote")}>Запросить КП</Button>
  <Button size="sm" variant="outline" onClick={()=>start("invoice")}>Запросить счёт</Button>
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto">
   <DialogHeader><DialogTitle>{kind==="quote"?"Запрос КП":"Запрос счёта"} · Выберите заявки</DialogTitle></DialogHeader>
   <ProcurementRequestPicker organizationId={organizationId} onSelect={setIds}/>
   {!!ids.length&&<div className="space-y-2"><p className="text-sm">Заявок выбрано · {ids.length}</p>
    <ProcurementMailDialog organizationId={organizationId} requestIds={ids} kind={kind} defaultSupplierId={supplierId}/></div>}
  </DialogContent></Dialog>
 </div>;
}
