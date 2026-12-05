import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganization } from "./useCurrentOrganization";
import { useToast } from "./use-toast";
import { usePlannerScope } from "@/contexts/PlannerScopeContext";
import { usePlannerAccess } from "./usePlannerAccess";
import type { PlannerTaskStatus } from "@/lib/plannerStatuses";
export { normalizeStatus, PLANNER_STATUS_LABELS, type PlannerTaskStatus } from "@/lib/plannerStatuses";

export type PlannerTaskPriority = "low" | "medium" | "high" | "urgent" | "critical";
export type PlannerTaskSource = "manual" | "auto_rule" | "crm_request";

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface PlannerAttachment {
  name: string;
  url: string;
  path?: string;
  size?: number;
  mime?: string;
}

export interface PlannerRecurrence {
  freq: "daily" | "weekly" | "monthly";
  interval?: number;
  until?: string | null;
}

export interface PlannerTask {
  id: string;
  organization_id: string;
  object_id: string | null;
  stage_id: string | null;
  request_id: string | null;
  equipment_id: string | null;
  equipment_ids: string[];
  parent_task_id: string | null;
  title: string;
  description: string | null;
  status: PlannerTaskStatus;
  priority: PlannerTaskPriority;
  assignee_id: string | null;
  reviewer_id: string | null;
  co_assignee_ids: string[];
  department_id: string | null;
  requires_acceptance: boolean;
  accepted_at: string | null;
  blocked_reason: string | null;
  blocked_until: string | null;
  change_reason: string | null;
  created_by: string | null;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  position: number;
  tags: string[];
  checklist: ChecklistItem[];
  attachments: PlannerAttachment[];
  is_private: boolean;
  recurrence: PlannerRecurrence | null;
  estimated_hours: number | null;
  actual_hours: number | null;
  source?: PlannerTaskSource | null;
  source_rule?: string | null;
  due_time?: string | null;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
}

export const PLANNER_COLUMNS: { id: PlannerTaskStatus; title: string }[] = [
  { id: "backlog", title: "Новые" },
  { id: "in_progress", title: "В работе" },
  { id: "review", title: "На проверке" },
  { id: "done", title: "Выполнено" },
];

export const PRIORITY_META: Record<
  PlannerTaskPriority,
  { label: string; className: string; dot: string }
> = {
  low: { label: "Планово", className: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
  medium: { label: "Планово", className: "bg-primary/10 text-primary", dot: "bg-primary" },
  high: { label: "Приоритетно", className: "bg-warning/15 text-warning", dot: "bg-warning" },
  urgent: { label: "Аварийно", className: "bg-destructive/15 text-destructive", dot: "bg-destructive" },
  critical: { label: "Аварийно", className: "bg-destructive/15 text-destructive", dot: "bg-destructive" },
};

/** Priorities offered when creating/editing a task (CRM standard). */
export const PRIORITY_CHOICES: PlannerTaskPriority[] = ["urgent", "high", "medium"];


/**
 * Unified planner task source: ALL tasks of the organization (auto + manual).
 * Views (today / week / all / mine / employees) only filter this single dataset.
 * Employees without admin rights only get their own tasks.
 */
export const usePlannerTasks = () => {
  const { currentOrgId } = useCurrentOrganization();
  const scope = usePlannerScope();
  const { canManageTasks } = usePlannerAccess();
  const { data: currentUserId } = useQuery({
    queryKey: ["auth-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
    staleTime: 60_000,
  });
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["planner-tasks", currentOrgId, canManageTasks, currentUserId],
    queryFn: async (): Promise<PlannerTask[]> => {
      if (!currentOrgId) return [];
      const { data, error } = await (supabase.from("planner_tasks") as any)
        .select("*")
        .eq("organization_id", currentOrgId)
        .eq("hidden_auto", false)
        .is("archived_at", null)
        .order("position", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(3000);
      if (error) throw error;
      const all = (data ?? []) as unknown as PlannerTask[];
      if (canManageTasks || !currentUserId) return all;
      return all.filter(
        (t) => t.assignee_id === currentUserId || t.created_by === currentUserId
      );
    },
    enabled: !!currentOrgId,

  });

  // Realtime
  useEffect(() => {
    if (!currentOrgId) return;
    const ch = supabase
      .channel(`planner-tasks-rt-${scope}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "planner_tasks", filter: `organization_id=eq.${currentOrgId}` },
        () => {
          invalidatePlannerTaskQueries(queryClient);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [currentOrgId, queryClient, scope]);

  return query;
};

/** Archived tasks (hidden from all regular views, restorable). */
export const useArchivedPlannerTasks = () => {
  const { currentOrgId } = useCurrentOrganization();
  return useQuery({
    queryKey: ["planner-tasks-archived", currentOrgId],
    queryFn: async (): Promise<PlannerTask[]> => {
      if (!currentOrgId) return [];
      const { data, error } = await (supabase.from("planner_tasks") as any)
        .select("*")
        .eq("organization_id", currentOrgId)
        .not("archived_at", "is", null)
        .order("archived_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as unknown as PlannerTask[];
    },
    enabled: !!currentOrgId,
  });
};

const TASK_QUERY_KEYS = [
  "planner-tasks","planner-tasks-archived","request-linked-tasks","request-task-counts",
  "planner-my-tasks","planner-workload-tasks","planner-requests-without-tasks",
  "task-hub", "task-hub-kpi", "planner-activity", "executive",
];
export const invalidatePlannerTaskQueries = (qc: { invalidateQueries: (f: { queryKey: string[] }) => unknown }) => {
  qc.invalidateQueries({ queryKey: ["me"] });
  TASK_QUERY_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
};

export const useCreatePlannerTask = () => {
  const { currentOrgId } = useCurrentOrganization();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (input: Partial<PlannerTask> & { title: string }) => {
      if (!currentOrgId) throw new Error("Нет организации");
      const { data: { user } } = await supabase.auth.getUser();
      const payload: any = {
        organization_id: currentOrgId,
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? "backlog",
        priority: input.priority ?? "medium",
        assignee_id: input.assignee_id ?? null,
        reviewer_id: input.reviewer_id ?? null,
        co_assignee_ids: input.co_assignee_ids ?? [],
        department_id: input.department_id ?? null,
        requires_acceptance: input.requires_acceptance ?? false,
        object_id: input.object_id ?? null,
        stage_id: input.stage_id ?? null,
        request_id: input.request_id ?? null,
        equipment_id: input.equipment_id ?? null,
        equipment_ids: (input as any).equipment_ids ?? [],
        start_date: input.start_date ?? null,
        due_date: input.due_date ?? null,
        tags: input.tags ?? [],
        checklist: input.checklist ?? [],
        attachments: input.attachments ?? [],
        is_private: input.is_private ?? false,
        recurrence: input.recurrence ?? null,
        estimated_hours: input.estimated_hours ?? null,
        due_time: (input as any).due_time ?? null,
        source: (input as any).source ?? "manual",
        source_rule: (input as any).source_rule ?? null,
        position: input.position ?? Date.now() % 1000000,
        created_by: user?.id ?? null,
      };
      const { data, error } = await supabase
        .from("planner_tasks")
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      if (data?.assignee_id) {
        const { error: notificationError } = await supabase.from("notifications").insert({
          user_id: data.assignee_id,
          organization_id: currentOrgId,
          type: "task_assigned",
          title: "🔔 Вам назначена задача",
          message: data.title,
          link: `/planner?task=${data.id}`,
        });
        if (notificationError) console.warn("Не удалось создать уведомление о задаче", notificationError);
      }
      return data;
    },
    onSuccess: () => {
      invalidatePlannerTaskQueries(queryClient);
      toast({ title: "Задача создана" });
    },
    onError: () => toast({ title: "Не удалось создать задачу", description: "Повторите сохранение.", variant: "destructive" }),
  });
};

export const useUpdatePlannerTask = () => {
  const { currentOrgId } = useCurrentOrganization();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<PlannerTask> }) => {
      const update: any = { ...patch };
      if (patch.status === "done" && !patch.completed_at) {
        update.completed_at = new Date().toISOString();
      }
      if (patch.status && patch.status !== "done") {
        update.completed_at = null;
      }
      const { error } = await supabase.from("planner_tasks").update(update).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidatePlannerTaskQueries(queryClient);
    },
    onError: () => toast({ title: "Не удалось сохранить изменения задачи", description: "Повторите сохранение.", variant: "destructive" }),
  });
};

export const useDeletePlannerTask = () => {
  const { currentOrgId } = useCurrentOrganization();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("planner_tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidatePlannerTaskQueries(queryClient);
      toast({ title: "Задача удалена" });
    },
    onError: (e: any) => toast({ title: "Ошибка", description: e.message, variant: "destructive" }),
  });
};
