import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCreatePlannerTask } from "@/hooks/usePlannerTasks";
import { usePlannerMembers } from "@/hooks/useOrgMembers";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function ProcurementFollowupButton({organizationId,requestId,description,executor,action,reason,dueDate}:{
 organizationId:string;requestId:string;description:string;executor:string|null;action:string;reason:string;dueDate:string|null;
}){
 const [open,setOpen]=useState(false),[assignee,setAssignee]=useState(""),[due,setDue]=useState(dueDate?.slice(0,10)||"");
 const [notice,setNotice]=useState("");
 const {hasPermission}=useUserPermissions(),members=usePlannerMembers(),create=useCreatePlannerTask();
 const rule="procurement-followup:"+requestId+":"+action;
 const existing=useQuery({queryKey:["procurement-followup",organizationId,rule],enabled:open&&hasPermission("planner.access"),queryFn:async()=>{
  const {data,error}=await supabase.from("planner_tasks").select("id,title").eq("organization_id",organizationId).eq("source_rule",rule).is("archived_at",null).neq("status","done").limit(1);
  if(error)throw error;return data?.[0]??null;
 }});
 const start=(v:boolean)=>{
  setOpen(v);if(v){setNotice("");setDue(dueDate?.slice(0,10)||"");
   const matches=members.data.filter(m=>m.full_name?.trim().toLowerCase()===executor?.trim().toLowerCase());
   setAssignee(matches.length===1?matches[0].user_id:"");
  }
 };
 const save=async()=>{
  if(!assignee||!due||existing.data||existing.isError)return;
  try{
   await create.mutateAsync({title:action+" · "+description,description:reason,request_id:requestId,assignee_id:assignee,
    due_date:due,source:"crm_request",source_rule:rule,priority:"medium"});
   setOpen(false);
  }catch{setNotice("Не удалось создать поручение. Проверьте, нет ли уже открытого поручения.");void existing.refetch();}
 };
 if(!hasPermission("planner.access"))return null;
 return <Dialog open={open} onOpenChange={start}><DialogTrigger asChild><Button size="sm" variant="outline">Создать поручение</Button></DialogTrigger>
  <DialogContent><DialogHeader><DialogTitle>{action}</DialogTitle></DialogHeader>
   <p className="text-sm">{description} · {reason}</p>
   {existing.isLoading?<p>Проверяем поручения…</p>:existing.isError?<p role="alert">Не удалось проверить дубли.</p>:existing.data?<p>Уже есть открытое поручение: {existing.data.title}</p>:<>
    <label className="text-sm">Исполнитель<select className="mt-1 w-full rounded border bg-background p-2" value={assignee} onChange={e=>setAssignee(e.target.value)}>
     <option value="">Выберите сотрудника</option>{members.data.map(m=><option key={m.user_id} value={m.user_id}>{m.full_name||m.email}</option>)}
    </select></label>
    <label className="text-sm">Срок<Input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label>
    <Button disabled={!assignee||!due||create.isPending||existing.isFetching} onClick={()=>void save()}>Подтвердить создание</Button>
   </>}
   {notice&&<p role="alert">{notice}</p>}
  </DialogContent>
 </Dialog>;
}
