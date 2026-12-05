import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Plus, X, Trash2, History, Lock, Repeat, Link2, ChevronsUpDown, Check, Truck, AlertTriangle, ExternalLink, Archive } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { toast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  PLANNER_COLUMNS,
  PLANNER_STATUS_LABELS,
  PRIORITY_META,
  PRIORITY_CHOICES,
  type PlannerTask,
  type PlannerTaskPriority,
  type PlannerTaskStatus,
  type ChecklistItem,
  type PlannerAttachment,
  type PlannerRecurrence,
  usePlannerTasks,
  useCreatePlannerTask,
  useUpdatePlannerTask,
  useDeletePlannerTask,
} from "@/hooks/usePlannerTasks";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { usePlannerMembers, useOrgMembers, initialsOf } from "@/hooks/useOrgMembers";
import { usePlannerTaskActivity } from "@/hooks/usePlannerTaskComments";
import { usePlannerStages } from "@/hooks/usePlannerStages";
import { usePlannerTemplates } from "@/hooks/usePlannerTemplates";
import { usePlannerDependencies, useAddPlannerDependency, useRemovePlannerDependency } from "@/hooks/usePlannerDependencies";
import { PlannerAttachmentsField } from "./PlannerAttachmentsField";
import { AiImproveButton } from "./AiImproveButton";
import { useUserRole } from "@/hooks/useUserRole";
import { useTaskHubIdentity } from "@/hooks/useTaskHubIdentity";
import { useDepartments } from "@/hooks/useDepartments";
import { TaskLookupSelect } from "@/components/tasks/TaskLookupSelect";
import { TaskStatusActions } from "@/components/tasks/TaskStatusActions";
import {
  ACTIVE_STATUSES,
  BUSY_STATUS_META,
  activeTasksByEquipment,
  equipmentStatusFromTasks,
  findEquipmentConflicts,
  type EquipmentBusyStatus,
} from "@/lib/plannerEquipmentBusy";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  task?: PlannerTask | null;
  workspace?: boolean;
  defaultEquipmentId?: string | null;
  defaultStatus?: PlannerTaskStatus;
  defaultDueDate?: string;
  defaultObjectId?: string | null;
  defaultRequestId?: string | null;
  defaultAssigneeId?: string | null;
  defaultTitle?: string;
  defaultDescription?: string;
  defaultPriority?: PlannerTaskPriority;
}

const equipmentLabelLocal = (e: any) =>
  [e.brand, e.model].filter(Boolean).join(" ").trim() || e.plate_number || e.vin || "Техника";

export function PlannerTaskDialog({ open, onOpenChange, task, defaultStatus, defaultDueDate, defaultObjectId, defaultRequestId, defaultAssigneeId, defaultTitle, defaultDescription, defaultPriority, workspace = false, defaultEquipmentId }: Props) {
  const isEdit = !!task;
  const [fullEditor, setFullEditor] = useState(false);
  const { currentOrgId } = useCurrentOrganization();
  const create = useCreatePlannerTask();
  const update = useUpdatePlannerTask();
  const del = useDeletePlannerTask();
  const { data: members = [] } = useOrgMembers({ includeInactive: true });
  const { data: assignableMembers = [] } = usePlannerMembers();
  const navigate = useNavigate();
  const { data: stages = [] } = usePlannerStages();
  const { data: templates = [] } = usePlannerTemplates();
  const { data: allTasks = [] } = usePlannerTasks();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<PlannerTaskStatus>("backlog");
  const [priority, setPriority] = useState<PlannerTaskPriority>("medium");
  const [objectId, setObjectId] = useState<string | null>(null);
  const [stageId, setStageId] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [reviewerId, setReviewerId] = useState<string | null>(null);
  const [coAssigneeIds, setCoAssigneeIds] = useState<string[]>([]);
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [requiresAcceptance, setRequiresAcceptance] = useState(false);
  const [changeReason, setChangeReason] = useState("");
  const [actionTask, setActionTask] = useState<PlannerTask | null>(null);
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState<string>("");
  const [equipmentIds, setEquipmentIds] = useState<string[]>([]);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [attachments, setAttachments] = useState<PlannerAttachment[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [recurrence, setRecurrence] = useState<PlannerRecurrence | null>(null);
  const [estimatedHours, setEstimatedHours] = useState<string>("");
  const [newCheckItem, setNewCheckItem] = useState("");
  const [tab, setTab] = useState("details");
  const [templateId, setTemplateId] = useState<string>("");
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [onlyFreeEquipment, setOnlyFreeEquipment] = useState(true);
  const [overriddenConflicts, setOverriddenConflicts] = useState<Set<string>>(new Set());
  const { isAdmin } = useUserRole();
  const { userId } = useTaskHubIdentity();
  const { data: departments = [] } = useDepartments();
  const taskAuthor = task?.created_by ?? userId;
  const authorApproval = !!taskAuthor && !!assigneeId && assigneeId !== taskAuthor;
  const effectiveAcceptance = authorApproval || requiresAcceptance;
  const effectiveReviewer = authorApproval ? taskAuthor : reviewerId;
  const canConfigureAcceptance = !authorApproval && !!userId && (!task || task.created_by === userId || isAdmin);
  const needsChangeReason = !!task && (dueDate !== (task.due_date?.slice(0, 10) ?? "") || dueTime !== (task.due_time?.slice(0, 5) ?? "") || assigneeId !== task.assignee_id || priority !== task.priority);

  // CRITICAL: reset state whenever dialog opens or task changes.
  // Fixes "fields cleared/reset when editing" bug caused by useState initializers only running once.
  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? defaultTitle ?? "");
    setDescription(task?.description ?? defaultDescription ?? "");
    setStatus(task?.status ?? defaultStatus ?? "backlog");
    setPriority(task?.priority ?? defaultPriority ?? "medium");
    setObjectId(task?.object_id ?? defaultObjectId ?? null);
    setStageId(task?.stage_id ?? null);
    setAssigneeId(task?.assignee_id ?? defaultAssigneeId ?? null);
    setReviewerId(task?.reviewer_id ?? null);
    setCoAssigneeIds(task?.co_assignee_ids ?? []);
    setDepartmentId(task?.department_id ?? null);
    setRequiresAcceptance(task?.requires_acceptance ?? false);
    setChangeReason("");
    setActionTask(task ?? null);
    setStartDate(task?.start_date?.slice(0, 10) ?? "");
    setDueDate(task?.due_date?.slice(0, 10) ?? defaultDueDate ?? "");
    setDueTime((task as any)?.due_time?.slice(0, 5) ?? "");
    const initialEq = task?.equipment_ids?.length
      ? task.equipment_ids
      : (task?.equipment_id ? [task.equipment_id] : defaultEquipmentId ? [defaultEquipmentId] : []);
    setEquipmentIds(initialEq);
    setRequestId(task?.request_id ?? defaultRequestId ?? null);
    setChecklist(task?.checklist ?? []);
    setAttachments(task?.attachments ?? []);
    setIsPrivate(task?.is_private ?? false);
    setRecurrence(task?.recurrence ?? null);
    setEstimatedHours(task?.estimated_hours?.toString() ?? "");
    setFullEditor(false);
    setErrors({});
    setTab("details");
    setTemplateId("");
    setOverriddenConflicts(new Set());
    setOnlyFreeEquipment(true);
  }, [open, task, defaultStatus, defaultDueDate, defaultObjectId, defaultRequestId, defaultTitle, defaultDescription, defaultPriority, defaultAssigneeId, defaultEquipmentId]);

  const filteredStages = stages.filter((s) => !objectId || s.object_id === objectId || !s.object_id);

  const { data: objects = [] } = useQuery({
    queryKey: ["request-objects", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("request_objects")
        .select("id, name")
        .eq("organization_id", currentOrgId)
        .order("name");
      return data ?? [];
    },
    enabled: !!currentOrgId && open,
  });

  const { data: equipmentList = [] } = useQuery({
    queryKey: ["planner-equipment", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("equipment")
        .select("id, brand, model, plate_number, vin, current_object_id, responsible_name")
        .eq("organization_id", currentOrgId)
        .order("brand");
      return (data ?? []) as any[];
    },
    enabled: !!currentOrgId && open,
  });

  const equipmentById = useMemo(() => new Map(equipmentList.map((e: any) => [e.id, e])), [equipmentList]);
  const selectedEquipment = equipmentIds.map((id) => equipmentById.get(id)).filter(Boolean);

  // --- Equipment busy detection ---
  const targetStartIso = startDate ? new Date(startDate).toISOString() : null;
  const targetEndIso = dueDate ? new Date(dueDate).toISOString() : null;
  const excludeId = task?.id ?? null;

  const activeByEquipment = useMemo(
    () => activeTasksByEquipment(allTasks, excludeId),
    [allTasks, excludeId],
  );

  const equipmentStatuses = useMemo(() => {
    const m = new Map<string, EquipmentBusyStatus>();
    for (const e of equipmentList as any[]) {
      m.set(e.id, equipmentStatusFromTasks(activeByEquipment.get(e.id) ?? []));
    }
    return m;
  }, [equipmentList, activeByEquipment]);

  // Conflicts against target interval for each equipment currently selected.
  const selectedConflicts = useMemo(() => {
    const m = new Map<string, ReturnType<typeof findEquipmentConflicts>>();
    for (const eid of equipmentIds) {
      const c = findEquipmentConflicts(allTasks, eid, targetStartIso, targetEndIso, excludeId);
      if (c.length > 0) m.set(eid, c);
    }
    return m;
  }, [equipmentIds, allTasks, targetStartIso, targetEndIso, excludeId]);

  const pickerConflict = (eid: string) =>
    findEquipmentConflicts(allTasks, eid, targetStartIso, targetEndIso, excludeId);

  // Auto-fill object from first selected equipment. Conflicts render as an
  // inline warning under the picker — user can override with the "Всё равно
  // добавить" button (admins/owners only).
  const toggleEquipment = (id: string) => {
    setEquipmentIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      const next = [...prev, id];
      if (next.length === 1 && !objectId) {
        const eq = equipmentById.get(id);
        if (eq?.current_object_id) setObjectId(eq.current_object_id);
      }
      return next;
    });
  };

  const { data: requestsList = [] } = useQuery({
    queryKey: ["planner-requests-pick", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("requests")
        .select("id, request_number, description, status, executor, contractor, object_id")
        .eq("organization_id", currentOrgId)
        .eq("archived", false)
        .order("created_at", { ascending: false })
        .limit(500);
      return data ?? [];
    },
    enabled: !!currentOrgId && open,
  });

  const objectsById = useMemo(() => new Map(objects.map((o: any) => [o.id, o])), [objects]);
  const selectedRequest = requestId ? (requestsList as any[]).find((r) => r.id === requestId) : null;

  const { data: activity = [] } = usePlannerTaskActivity(task?.id ?? null);
  const { data: deps = [] } = usePlannerDependencies(task?.id ?? null);
  const addDep = useAddPlannerDependency();
  const removeDep = useRemovePlannerDependency();
  const [depCandidate, setDepCandidate] = useState("");

  const memberById = (id: string | null) => members.find((m) => m.user_id === id);
  const memberLabel = (id: string | null) => {
    const m = memberById(id);
    return m?.full_name || m?.email || "—";
  };
  const selectedAssignee = assigneeId ? memberById(assigneeId) : null;

  const addCheck = () => {
    if (!newCheckItem.trim()) return;
    setChecklist((p) => [...p, { id: crypto.randomUUID(), text: newCheckItem.trim(), done: false }]);
    setNewCheckItem("");
  };

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    if (id === "none") return;
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    if (!title) setTitle(tpl.name);
    if (tpl.description) setDescription(tpl.description);
    setPriority(tpl.priority);
    setChecklist((prev) => [
      ...prev,
      ...((tpl.checklist ?? []).map((i) => ({ id: crypto.randomUUID(), text: i.text, done: false }))),
    ]);
    if (tpl.estimated_hours != null) setEstimatedHours(String(tpl.estimated_hours));
  };

  const validate = (): { ok: boolean; missing: string[] } => {
    const miss: string[] = [];
    const errs: Record<string, boolean> = {};
    if (!title.trim()) { miss.push("Название"); errs.title = true; }
    if (effectiveAcceptance && (!effectiveReviewer || effectiveReviewer === assigneeId)) { miss.push(!effectiveReviewer ? "Контролёр" : "Контролёр не может быть исполнителем"); errs.reviewerId = true; }
    setErrors(errs);
    return { ok: miss.length === 0, missing: miss };
  };

  const handleSave = async () => {
    const v = validate();
    if (!v.ok) {
      toast({ title: "Заполните обязательные поля", description: v.missing.join(", "), variant: "destructive" });
      return;
    }
    // Block save if any selected equipment has an unresolved conflict.
    const unresolved = Array.from(selectedConflicts.keys()).filter((eid) => !overriddenConflicts.has(eid));
    if (unresolved.length > 0) {
      const names = unresolved
        .map((eid) => {
          const e = equipmentById.get(eid) as any;
          return e ? equipmentLabelLocal(e) : "техника";
        })
        .join(", ");
      toast({ title: "Конфликт занятости техники", variant: "destructive",
        description: isAdmin
          ? `Подтвердите «Всё равно добавить» или выберите другую: ${names}`
          : `Техника занята в другой задаче: ${names}`,
      });
      return;
    }
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      status,
      priority,
      object_id: objectId,
      stage_id: stageId,
      request_id: requestId,
      assignee_id: assigneeId,
      ...(!authorApproval || !isEdit ? { reviewer_id: effectiveReviewer, requires_acceptance: effectiveAcceptance } : {}),
      co_assignee_ids: coAssigneeIds,
      department_id: departmentId,
      ...(needsChangeReason ? { change_reason: changeReason.trim() || null } : {}),
      start_date: startDate ? new Date(startDate).toISOString() : null,
      due_date: dueDate ? new Date(dueDate).toISOString() : null,
      due_time: dueTime || null,
      equipment_id: equipmentIds[0] ?? null,
      equipment_ids: equipmentIds,
      checklist,
      attachments,
      is_private: isPrivate,
      recurrence,
      estimated_hours: estimatedHours ? Number(estimatedHours) : null,
    };
    try {
      if (isEdit && task) {
        await update.mutateAsync({ id: task.id, patch: payload as any });
        toast({ title: "Изменения сохранены" });
      } else {
        await create.mutateAsync(payload as any);
      }
      onOpenChange(false);
    } catch { /* The mutation displays the error message and keeps the form open. */ }
  };

  const handleDelete = async () => {
    if (!task) return;
    if (!confirm("Удалить задачу?")) return;
    await del.mutateAsync(task.id);
    onOpenChange(false);
  };

  const handleArchive = async () => {
    if (!task) return;
    await update.mutateAsync({
      id: task.id,
      patch: { archived_at: task.archived_at ? null : new Date().toISOString() } as any,
    });
    onOpenChange(false);
  };

  const errCls = (k: string) => errors[k] ? "border-destructive focus-visible:ring-destructive" : "";

  const dismissalProps = isEdit ? undefined : {
    hideCloseButton: true,
    onEscapeKeyDown: (event: KeyboardEvent) => event.preventDefault(),
    onInteractOutside: (event: Event) => event.preventDefault(),
  };

  if (workspace && !fullEditor) return <Dialog open={open} onOpenChange={isEdit ? onOpenChange : undefined}><DialogContent {...dismissalProps} className="cw-modal" aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()}>
    <DialogHeader><DialogTitle>{isEdit ? 'Редактировать задачу' : 'Новая задача'}</DialogTitle></DialogHeader>
    <div className="cw-modal-body space-y-4">
    <div className="cw-form-field"><Label htmlFor="cw-task-title">Что нужно сделать *</Label><Textarea id="cw-task-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Например, согласовать дату отгрузки" rows={2} className={errCls('title')} /></div>
    <div className="cw-form-grid"><div className="cw-form-field"><Label>Исполнитель</Label><TaskLookupSelect label="Выберите сотрудника" value={assigneeId} options={assignableMembers.map(m => ({id:m.user_id,name:m.full_name || m.email || 'Сотрудник'}))} onChange={id => { setAssigneeId(id); if (!isEdit && userId) { setRequiresAcceptance(!!id && id !== userId); setReviewerId(id && id !== userId ? userId : null); } }} /></div>
      <div className="cw-form-field"><Label>Приоритет</Label><Select value={priority} onValueChange={value => setPriority(value as PlannerTaskPriority)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(task && !PRIORITY_CHOICES.includes(task.priority) ? [task.priority,...PRIORITY_CHOICES] : PRIORITY_CHOICES).map(id => <SelectItem value={id} key={id}>{PRIORITY_META[id].label}</SelectItem>)}</SelectContent></Select></div>
      <div className="cw-form-field"><Label htmlFor="cw-task-due">Срок</Label><Input type="date" id="cw-task-due" value={dueDate} onChange={e => setDueDate(e.target.value)} /></div><div className="cw-form-field"><Label htmlFor="cw-task-time">Время</Label><Input type="time" id="cw-task-time" value={dueTime} onChange={e => setDueTime(e.target.value)} /></div>
    </div>
    <label className="flex gap-2 items-start text-sm"><Checkbox checked={effectiveAcceptance} disabled={!canConfigureAcceptance} onCheckedChange={checked => { setRequiresAcceptance(checked === true); if (checked && !reviewerId && userId !== assigneeId) setReviewerId(userId); }} />{authorApproval ? "Результат принимает постановщик" : "Требует приёмки результата"}</label>
    {effectiveAcceptance && <TaskLookupSelect label="Проверяющий" value={effectiveReviewer} disabled={!canConfigureAcceptance} options={assignableMembers.filter(m => m.user_id !== assigneeId).map(m => ({id:m.user_id,name:m.full_name || m.email || 'Сотрудник'}))} onChange={setReviewerId} />}
    <div className="cw-form-field"><Label>Заявка</Label><Popover><PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" className="w-full justify-between font-normal"><span className="truncate">{selectedRequest ? `${selectedRequest.description || "Без названия"}` : "Прикрепить заявку"}</span><ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" /></Button></PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start"><Command><CommandInput placeholder="Найти заявку…" /><CommandList className="max-h-64"><CommandEmpty>Заявка не найдена</CommandEmpty><CommandGroup><CommandItem value="__none__" onSelect={() => setRequestId(null)}>Без заявки</CommandItem>{(requestsList as any[]).map(r => <CommandItem key={r.id} value={`${r.request_number ?? ""} ${r.description ?? ""} ${r.executor ?? ""} ${r.contractor ?? ""}`} onSelect={() => setRequestId(r.id)}><div className="truncate">{r.description || "Без названия"}</div></CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent></Popover></div>
    <details open={isEdit || !!defaultEquipmentId}><summary>Описание, объект и техника</summary><div className="space-y-4">
      <div className="cw-form-field"><Label htmlFor="cw-task-description">Описание</Label><Textarea id="cw-task-description" value={description} onChange={e => setDescription(e.target.value)} rows={3} /></div>
      <TaskLookupSelect label="Объект" value={objectId} options={objects} onChange={setObjectId} />
      <TaskLookupSelect label="Техника" value={equipmentIds[0] ?? null} options={equipmentList.map(e => ({id:e.id,name:equipmentLabelLocal(e)}))} onChange={id => setEquipmentIds(id ? [id] : [])} />
      {selectedConflicts.size > 0 && <p className="text-sm text-destructive" role="alert">Техника занята в другой задаче. Проверьте конфликты в дополнительных настройках.</p>}
      <div className="cw-form-field"><Label>Чек-лист</Label>{checklist.map(item => <label className="flex gap-2 text-sm" key={item.id}><Checkbox checked={item.done} onCheckedChange={checked => setChecklist(items => items.map(i => i.id === item.id ? {...i,done:checked === true} : i))} />{item.text}<Button variant="ghost" size="icon" className="ml-auto h-6 w-6" onClick={() => setChecklist(items => items.filter(i => i.id !== item.id))} aria-label={`Удалить пункт ${item.text}`}><X size={14}/></Button></label>)}<div className="flex gap-2"><Input aria-label="Новый пункт чек-листа" placeholder="Добавить пункт" value={newCheckItem} onChange={e => setNewCheckItem(e.target.value)} onKeyDown={e => { if(e.key === 'Enter') { e.preventDefault(); addCheck(); } }} /><Button variant="outline" onClick={addCheck} aria-label="Добавить пункт"><Plus /></Button></div></div>
      <PlannerAttachmentsField value={attachments} onChange={setAttachments} />
    </div></details>
    {needsChangeReason && <div className="cw-form-field"><Label htmlFor="cw-task-reason">Причина изменения</Label><Textarea id="cw-task-reason" value={changeReason} onChange={e => setChangeReason(e.target.value)} placeholder="Почему изменились срок, исполнитель или приоритет" /></div>}
    <Button variant="ghost" className="justify-start px-0" onClick={() => setFullEditor(true)}>Дополнительные настройки</Button>
    </div>
    <div className="cw-modal-footer"><Button variant="outline" disabled={create.isPending || update.isPending} onClick={() => onOpenChange(false)}>Отмена</Button><Button onClick={() => void handleSave()} disabled={!title.trim() || create.isPending || update.isPending}>{create.isPending || update.isPending ? 'Сохраняем…' : isEdit ? 'Сохранить изменения' : 'Создать задачу'}</Button></div>
  </DialogContent></Dialog>;

  return (
    <Dialog open={open} onOpenChange={isEdit ? onOpenChange : undefined}>
      <DialogContent {...dismissalProps} className="max-w-2xl max-h-[90dvh] overflow-y-auto" onOpenAutoFocus={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit ? "Редактировать задачу" : "Новая задача"}
            {isPrivate && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
            {recurrence && <Repeat className="h-3.5 w-3.5 text-muted-foreground" />}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          {isEdit && (
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="details">Детали</TabsTrigger>
              <TabsTrigger value="deps">Связи {deps.length > 0 && <span className="ml-1 text-xs opacity-70">({deps.length})</span>}</TabsTrigger>
              <TabsTrigger value="activity">История</TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="details" className="space-y-4 mt-4">
            {!isEdit && templates.length > 0 && (
              <div className="space-y-1.5">
                <Label>Шаблон</Label>
                <Select value={templateId} onValueChange={applyTemplate}>
                  <SelectTrigger><SelectValue placeholder="Без шаблона" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Без шаблона</SelectItem>
                    {templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Название <span className="text-destructive">*</span></Label>
              <div className="flex gap-2">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Что нужно сделать?" className={errCls("title")} />
                <AiImproveButton value={title} onResult={setTitle} title="Улучшить название через AI" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Описание</Label>
              <div className="flex gap-2">
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Детали…" className={errCls("description")} />
                <AiImproveButton value={description} onResult={setDescription} title="Улучшить описание через AI" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Статус</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as PlannerTaskStatus)}>
                  <SelectTrigger className={errCls("status")}><SelectValue>{PLANNER_STATUS_LABELS[status]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {PLANNER_COLUMNS.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}
                  </SelectContent>
                </Select>
                {actionTask && <TaskStatusActions task={actionTask} onUpdated={updated => { setActionTask(updated); setStatus(updated.status); }} />}
              </div>

              <div className="space-y-1.5">
                <Label>Приоритет</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as PlannerTaskPriority)}>
                  <SelectTrigger className={errCls("priority")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(task && !PRIORITY_CHOICES.includes(task.priority)
                      ? [task.priority, ...PRIORITY_CHOICES]
                      : PRIORITY_CHOICES
                    ).map((p) =>
                      <SelectItem key={p} value={p}>{PRIORITY_META[p].label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Ответственный</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" className={cn("w-full justify-between font-normal", errCls("assigneeId"))}>
                      <span className="truncate">
                        {selectedAssignee ? (selectedAssignee.full_name || selectedAssignee.email) : "Выберите…"}
                      </span>
                      <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Поиск сотрудника…" />
                      <CommandList>
                        <CommandEmpty>Не найдено</CommandEmpty>
                        <CommandGroup>
                          {assignableMembers.map((m) => (
                            <CommandItem
                              key={m.user_id}
                              value={`${m.full_name ?? ""} ${m.email ?? ""}`}
                              onSelect={() => setAssigneeId(m.user_id)}
                            >
                              <Check className={cn("mr-2 h-4 w-4", assigneeId === m.user_id ? "opacity-100" : "opacity-0")} />
                              <Avatar className="h-6 w-6 mr-2"><AvatarFallback className="text-[10px]">{initialsOf(m)}</AvatarFallback></Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm truncate">{m.full_name || m.email}</div>
                                {m.position && <div className="text-[10px] text-muted-foreground truncate">{m.position}</div>}
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                        {isEdit && <CommandGroup>
                          <CommandItem
                            value="__add_new_employee__"
                            onSelect={() => {
                              onOpenChange(false);
                              navigate("/organization/settings?tab=users");
                            }}
                            className="text-primary"
                          >
                            <Plus className="mr-2 h-4 w-4" />
                            Добавить сотрудника
                          </CommandItem>
                        </CommandGroup>}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-1.5">
                <Label>Контролёр</Label>
                <TaskLookupSelect label="Выберите контролёра" value={effectiveReviewer} disabled={!canConfigureAcceptance} options={assignableMembers.map(m => ({ id: m.user_id, name: m.full_name || m.email || "—" }))} onChange={id => { setReviewerId(id); if (!id) setRequiresAcceptance(false); }} />
              </div>
              <div className="space-y-1.5">
                <Label>Соисполнители</Label>
                <Popover><PopoverTrigger asChild><Button variant="outline" role="combobox" aria-label="Соисполнители" className="w-full justify-between font-normal"><span className="truncate">{coAssigneeIds.length ? coAssigneeIds.map(id => memberLabel(id)).join(", ") : "Выберите…"}</span><ChevronsUpDown className="shrink-0 opacity-50" /></Button></PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command filter={(value, search) => search.toLowerCase().split(/\s+/).filter(Boolean).every(term => value.toLowerCase().includes(term)) ? 1 : 0}><CommandInput placeholder="Поиск сотрудника…" /><CommandList><CommandEmpty>Не найдено</CommandEmpty><CommandGroup>{assignableMembers.map(m => <CommandItem key={m.user_id} value={`${m.full_name ?? ""} ${m.email ?? ""}`} onSelect={() => setCoAssigneeIds(previous => previous.includes(m.user_id) ? previous.filter(id => id !== m.user_id) : [...previous, m.user_id])}><Check className={cn("mr-2 h-4 w-4", coAssigneeIds.includes(m.user_id) ? "opacity-100" : "opacity-0")} />{m.full_name || m.email || "—"}</CommandItem>)}</CommandGroup></CommandList></Command></PopoverContent>
                </Popover>
              </div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={effectiveAcceptance} disabled={!canConfigureAcceptance || !reviewerId} onCheckedChange={checked => setRequiresAcceptance(checked === true)} />{authorApproval ? "Результат принимает постановщик" : "Требует приёмки"}</label>
              {departments.length > 0 && <div className="space-y-1.5"><Label>Подразделение</Label><TaskLookupSelect label="Выберите подразделение" value={departmentId} options={departments.filter(d => d.is_active || d.id === departmentId)} onChange={setDepartmentId} /></div>}
              <div className="space-y-1.5">
                <Label>Объект</Label>
                <Select value={objectId ?? "none"} onValueChange={(v) => { setObjectId(v === "none" ? null : v); setStageId(null); }}>
                  <SelectTrigger><SelectValue placeholder="Без объекта" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {objects.map((o: any) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Дата начала</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={errCls("startDate")} />
              </div>

              <div className="space-y-1.5">
                <Label>Дата окончания</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={errCls("dueDate")} />
              </div>

              <div className="space-y-1.5">
                <Label>Время</Label>
                <Input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Техника (можно несколько)</Label>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                    <Checkbox
                      checked={onlyFreeEquipment}
                      onCheckedChange={(v) => setOnlyFreeEquipment(v === true)}
                    />
                    Только свободные
                  </label>
                </div>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" className="w-full justify-between font-normal min-h-10 h-auto py-2">
                      <div className="flex flex-wrap gap-1 items-center flex-1 min-w-0">
                        {selectedEquipment.length === 0 && <span className="text-muted-foreground text-sm">Без техники</span>}
                        {selectedEquipment.map((e: any) => {
                          const st = equipmentStatuses.get(e.id) ?? "free";
                          const meta = BUSY_STATUS_META[st];
                          return (
                            <Badge key={e.id} variant="secondary" className="gap-1 max-w-full">
                              <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", meta.dot)} title={meta.label} />
                              <Truck className="h-3 w-3" />
                              <span className="truncate">
                                {equipmentLabelLocal(e)}{e.plate_number ? ` · ${e.plate_number}` : ""}
                              </span>
                              <button
                                onClick={(ev) => { ev.stopPropagation(); ev.preventDefault(); toggleEquipment(e.id); }}
                                className="hover:text-destructive"
                                aria-label="Убрать"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          );
                        })}
                      </div>
                      <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command
                      filter={(value, search) => {
                        return value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0;
                      }}
                    >
                      <CommandInput placeholder="Марка, модель, гос.№, инвентарный, VIN…" />
                      <CommandList className="max-h-72">
                        <CommandEmpty>Техника не найдена</CommandEmpty>
                        <CommandGroup>
                          {(equipmentList as any[])
                            .filter((e) => {
                              if (equipmentIds.includes(e.id)) return true;
                              if (!onlyFreeEquipment) return true;
                              // Hide items with an interval conflict against current target.
                              return pickerConflict(e.id).length === 0;
                            })
                            .map((e: any) => {
                              const hay = [e.brand, e.model, e.plate_number, e.vin, e.responsible_name]
                                .filter(Boolean).join(" ");
                              const st = equipmentStatuses.get(e.id) ?? "free";
                              const meta = BUSY_STATUS_META[st];
                              const conflicts = pickerConflict(e.id);
                              const busy = conflicts.length > 0;
                              const busyInfo = busy ? conflicts[0] : null;
                              const busyEnd = busyInfo?.due_date ? format(new Date(busyInfo.due_date), "d MMM", { locale: ru }) : null;
                              return (
                                <CommandItem
                                  key={e.id}
                                  value={hay}
                                  onSelect={() => toggleEquipment(e.id)}
                                  className={cn(busy && !equipmentIds.includes(e.id) && "opacity-70")}
                                >
                                  <Check className={cn("mr-2 h-4 w-4", equipmentIds.includes(e.id) ? "opacity-100" : "opacity-0")} />
                                  <span className={cn("mr-2 h-2 w-2 rounded-full shrink-0", meta.dot)} title={meta.label} />
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm truncate">
                                      {equipmentLabelLocal(e)}
                                      {e.plate_number && <span className="text-muted-foreground"> · {e.plate_number}</span>}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-muted-foreground">
                                      <span className={meta.text}>{meta.label}</span>
                                      {busy && busyInfo && (
                                        <span className="truncate text-warning dark:text-warning">
                                          Занята: «{busyInfo.title}»{busyEnd ? ` до ${busyEnd}` : ""}
                                        </span>
                                      )}
                                      {!busy && e.responsible_name && <span>· {e.responsible_name}</span>}
                                    </div>
                                  </div>
                                </CommandItem>
                              );
                            })}
                        </CommandGroup>
                        {isEdit && <CommandGroup>
                          <CommandItem
                            value="__add_new_equipment__"
                            onSelect={() => {
                              onOpenChange(false);
                              navigate("/equipment?new=1");
                            }}
                            className="text-primary"
                          >
                            <Plus className="mr-2 h-4 w-4" />
                            Добавить новую технику
                          </CommandItem>
                        </CommandGroup>}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>

                {/* Conflict warnings for currently-selected equipment */}
                {Array.from(selectedConflicts.entries()).map(([eid, conflicts]) => {
                  const eq = equipmentById.get(eid) as any;
                  if (!eq) return null;
                  const overridden = overriddenConflicts.has(eid);
                  return (
                    <div
                      key={eid}
                      className={cn(
                        "rounded-md border p-3 text-xs space-y-2",
                        overridden
                          ? "border-warning/30 bg-warning/5"
                          : "border-destructive/40 bg-destructive/5",
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className={cn("h-4 w-4 shrink-0 mt-0.5", overridden ? "text-warning" : "text-destructive")} />
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="font-medium">
                            ⚠️ Техника уже используется — {equipmentLabelLocal(eq)}
                            {eq.plate_number ? ` · ${eq.plate_number}` : ""}
                          </div>
                          {conflicts.slice(0, 3).map((c) => {
                            const objName = c.object_id ? (objectsById.get(c.object_id) as any)?.name : null;
                            const assignee = c.assignee_id ? memberById(c.assignee_id) : null;
                            const s = c.start_date ? format(new Date(c.start_date), "dd.MM.yyyy HH:mm", { locale: ru }) : "—";
                            const d = c.due_date ? format(new Date(c.due_date), "dd.MM.yyyy HH:mm", { locale: ru }) : "—";
                            const statusLabel = PLANNER_STATUS_LABELS[c.status] ?? c.status;
                            return (
                              <div key={c.id} className="space-y-0.5 pl-1 border-l-2 border-current/20">
                                <div className="text-sm font-medium">{c.title}</div>
                                <div className="text-muted-foreground grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                                  {objName && <span>Объект: <span className="text-foreground">{objName}</span></span>}
                                  {assignee && <span>Ответственный: <span className="text-foreground">{assignee.full_name || assignee.email}</span></span>}
                                  <span>Период: <span className="text-foreground font-numeric">{s} — {d}</span></span>
                                  <span>Статус: <span className="text-foreground">{statusLabel}</span></span>
                                </div>
                              </div>
                            );
                          })}
                          {conflicts.length > 3 && (
                            <div className="text-muted-foreground">…и ещё задач: {conflicts.length - 3}</div>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {isEdit && <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => onOpenChange(false)}
                              title="Закрыть и перейти к задачам техники"
                            >
                              <ExternalLink className="h-3 w-3 mr-1" /> Открыть занятую задачу
                            </Button>}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => toggleEquipment(eid)}
                            >
                              <X className="h-3 w-3 mr-1" /> Выбрать другую технику
                            </Button>
                            {isAdmin && !overridden && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-warning"
                                onClick={() =>
                                  setOverriddenConflicts((prev) => new Set(prev).add(eid))
                                }
                              >
                                Всё равно добавить
                              </Button>
                            )}
                            {overridden && (
                              <span className="text-[11px] text-warning self-center">
                                Конфликт подтверждён — сохранение разрешено
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Связать с заявкой CRM</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                      <span className="truncate">
                        {selectedRequest ? (selectedRequest.description || "Без названия") : "Без заявки"}
                      </span>
                      <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command
                      filter={(value, search) => value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0}
                    >
                      <CommandInput placeholder="Название, объект, техника, исполнитель, поставщик…" />
                      <CommandList className="max-h-80">
                        <CommandEmpty>Заявка не найдена</CommandEmpty>
                        <CommandGroup>
                          <CommandItem value="__none__" onSelect={() => setRequestId(null)}>
                            <Check className={cn("mr-2 h-4 w-4", !requestId ? "opacity-100" : "opacity-0")} />
                            <span className="text-muted-foreground">— Без заявки —</span>
                          </CommandItem>
                          {(requestsList as any[]).map((r) => {
                            const objName = r.object_id ? (objectsById.get(r.object_id) as any)?.name : null;
                            const hay = [r.description, objName, r.executor, r.contractor].filter(Boolean).join(" ");
                            return (
                              <CommandItem key={r.id} value={hay} onSelect={() => setRequestId(r.id)}>
                                <Check className={cn("mr-2 h-4 w-4", requestId === r.id ? "opacity-100" : "opacity-0")} />
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm truncate">{r.description || "Без названия"}</div>
                                  <div className="text-[10px] text-muted-foreground truncate">
                                    {[objName, r.executor, r.contractor].filter(Boolean).join(" · ") || r.status}
                                  </div>
                                </div>
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                <p className="text-[11px] text-muted-foreground">Личная задача — статус заявки не меняется автоматически</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-md border border-border/50 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <div className="text-sm font-medium">Личная задача</div>
                    <div className="text-[11px] text-muted-foreground">Видите только вы и ответственный</div>
                  </div>
                </div>
                <Switch checked={isPrivate} onCheckedChange={setIsPrivate} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Repeat className="h-3.5 w-3.5" /> Повторять</Label>
                <Select value={recurrence?.freq ?? "none"}
                  onValueChange={(v) => setRecurrence(v === "none" ? null : { freq: v as any, interval: 1 })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Не повторять</SelectItem>
                    <SelectItem value="daily">Ежедневно</SelectItem>
                    <SelectItem value="weekly">Еженедельно</SelectItem>
                    <SelectItem value="monthly">Ежемесячно</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Чек-лист</Label>
              <div className="space-y-1.5">
                {checklist.map((item) => (
                  <div key={item.id} className="flex items-center gap-2 rounded-md border border-border/50 px-2 py-1.5">
                    <Checkbox checked={item.done}
                      onCheckedChange={(v) => setChecklist((p) => p.map((i) => i.id === item.id ? { ...i, done: !!v } : i))} />
                    <span className={`flex-1 text-sm ${item.done ? "line-through text-muted-foreground" : ""}`}>{item.text}</span>
                    <Button variant="ghost" size="icon" className="h-7 w-7"
                      onClick={() => setChecklist((p) => p.filter((i) => i.id !== item.id))}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Input value={newCheckItem} onChange={(e) => setNewCheckItem(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCheck())}
                    placeholder="Новый пункт…" />
                  <Button type="button" variant="outline" onClick={addCheck}><Plus className="h-4 w-4" /></Button>
                </div>
              </div>
            </div>

            {needsChangeReason && <div className="space-y-2"><Label htmlFor="task-change-reason">Причина изменения</Label><Textarea id="task-change-reason" value={changeReason} onChange={event => setChangeReason(event.target.value)} /></div>}
            <div className="space-y-2">
              <Label>Вложения</Label>
              <PlannerAttachmentsField value={attachments} onChange={setAttachments} />
            </div>
          </TabsContent>

          {isEdit && (
            <TabsContent value="deps" className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1"><Link2 className="h-3.5 w-3.5" /> Блокируется задачами</Label>
                <div className="space-y-1.5">
                  {deps.map((d) => {
                    const t = allTasks.find((x) => x.id === d.blocked_by_task_id);
                    return (
                      <div key={d.id} className="flex items-center gap-2 rounded-md border border-border/50 px-2 py-1.5">
                        <Badge variant="secondary" className="text-[10px] shrink-0">{t?.status ?? "—"}</Badge>
                        <span className="flex-1 text-sm truncate">{t?.title ?? d.blocked_by_task_id}</span>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeDep.mutate(d.id)}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                  {deps.length === 0 && <p className="text-xs text-muted-foreground">Нет зависимостей</p>}
                </div>
                <div className="flex gap-2">
                  <Select value={depCandidate} onValueChange={setDepCandidate}>
                    <SelectTrigger><SelectValue placeholder="Выберите задачу…" /></SelectTrigger>
                    <SelectContent>
                      {allTasks
                        .filter((t) => t.id !== task?.id && !deps.some((d) => d.blocked_by_task_id === t.id))
                        .slice(0, 100)
                        .map((t) => <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button type="button" disabled={!depCandidate}
                    onClick={async () => { if (!task) return; await addDep.mutateAsync({ taskId: task.id, blockedById: depCandidate }); setDepCandidate(""); }}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </TabsContent>
          )}

          {isEdit && (
            <TabsContent value="activity" className="mt-4">
              <ScrollArea className="h-[360px] pr-2">
                <div className="space-y-2">
                  {activity.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Нет событий</p>}
                  {activity.map((a) => (
                    <div key={a.id} className="flex items-start gap-2 text-xs">
                      <History className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />
                      <div className="flex-1">
                        <div className="text-foreground">{a.description || `${a.action}${a.field_name ? ` · ${a.field_name}` : ""}`}</div>
                        {a.reason && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{a.reason}</p>}
                        <div className="text-[10px] text-muted-foreground">
                          {memberLabel(a.user_id)} · {format(new Date(a.created_at), "d MMM, HH:mm", { locale: ru })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter className="flex sm:justify-between gap-2">
          {isEdit ? (
            <div className="flex gap-1">
              <Button variant="ghost" onClick={handleArchive}>
                <Archive className="h-4 w-4 mr-1" />
                {task?.archived_at ? "Из архива" : "В архив"}
              </Button>
              <Button variant="ghost" className="text-destructive" onClick={handleDelete}>
                <Trash2 className="h-4 w-4 mr-1" /> Удалить
              </Button>
            </div>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="outline" disabled={create.isPending || update.isPending} onClick={() => onOpenChange(false)}>Отмена</Button>
            <Button onClick={handleSave} disabled={create.isPending || update.isPending}>
              {isEdit ? "Сохранить изменения" : "Создать задачу"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
