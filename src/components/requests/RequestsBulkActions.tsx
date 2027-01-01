import { accountingStatusError } from "@/lib/accountingStatusError";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Send, Trash2, Truck, ArchiveRestore, ShoppingCart, CheckCircle, Flag, UserPlus, X, ChevronDown, MapPin, ArrowRightLeft, CreditCard, AlertTriangle, FolderOpen } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BulkTransferObjectDialog } from "./BulkTransferObjectDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { Request } from "@/hooks/useRequests";
import { supabase } from "@/integrations/supabase/client";
import { interceptRequestStatus, requiresLogistics, openRequestLogistics } from "@/lib/requestDeliveryReceipt";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { useCreateProcurement } from "@/hooks/useProcurements";
import { useProjectOptions, useAttachRequestsToProject } from "@/hooks/useProjects";
import { CreateProjectDialog } from "@/components/projects/CreateProjectDialog";

interface RequestsBulkActionsProps {
  requests: Request[] | undefined;
  filteredRequests: Request[] | undefined;
  selectedRequestIds: Set<string>;
  setSelectedRequestIds: (ids: Set<string>) => void;
  canCreate: boolean;
  isSending: boolean;
  setIsSending: (value: boolean) => void;
  onBulkDelete: () => void;
  isArchiveTab?: boolean;
  onBulkRestore?: () => void;
}

export const RequestsBulkActions = ({
  requests,
  filteredRequests,
  selectedRequestIds,
  setSelectedRequestIds,
  canCreate,
  isSending,
  setIsSending,
  onBulkDelete,
  isArchiveTab = false,
  onBulkRestore,
}: RequestsBulkActionsProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { currentOrgId } = useCurrentOrganization();
  const createProcurement = useCreateProcurement();
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [hardDeleteOpen, setHardDeleteOpen] = useState(false);
  const [pendingExecutor, setPendingExecutor] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [confirmDelivery, setConfirmDelivery] = useState(false);
  const eligibleDeliveryCount = requests?.filter(request =>
    selectedRequestIds.has(request.id) && request.status === "В пути"
  ).length ?? 0;
  const [isDeleting, setIsDeleting] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const { data: projectOptions = [] } = useProjectOptions();
  const attachToProject = useAttachRequestsToProject();

  const handleAttachToProject = async (projectId: string | null) => {
    if (selectedRequestIds.size === 0) return;
    try {
      await attachToProject.mutateAsync({ projectId, requestIds: Array.from(selectedRequestIds) });
      toast({
        title: projectId ? "Заявки добавлены в проект" : "Заявки убраны из проекта",
        description: `Заявок: ${selectedRequestIds.size}`,
      });
      setSelectedRequestIds(new Set());
    } catch (e: any) {
      toast({ title: "Ошибка", description: e.message, variant: "destructive" });
    }
  };

  const handleHardDelete = async () => {
    if (selectedRequestIds.size === 0) return;
    setIsDeleting(true);
    try {
      const ids = Array.from(selectedRequestIds);
      const { data: removed, error } = await supabase.rpc("hard_delete_requests", { _ids: ids });
      if (error) throw error;
      toast({ title: removed ? "Заявки удалены" : "Заявки не удалены", description: `Удалено: ${removed}. Осталось: ${ids.length - removed}.` });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
      setHardDeleteOpen(false);
    } catch (e: any) {
      toast({
        title: "Не удалось удалить заявки",
        description: e?.code === "23503"
          ? "Удаление заблокировано связанными записями. Заявки не удалены."
          : e?.message || "Не удалось связаться с сервером. Повторите действие.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Fetch statuses for the org
  const { data: statuses } = useQuery({
    queryKey: ["request-statuses", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("request_statuses")
        .select("id, name, color")
        .eq("organization_id", currentOrgId)
        .order("order");
      return data || [];
    },
    enabled: !!currentOrgId,
  });

  // Fetch priorities for the org
  const { data: priorities } = useQuery({
    queryKey: ["request-priorities", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("request_priorities")
        .select("id, name, color")
        .eq("organization_id", currentOrgId)
        .order("order");
      return data || [];
    },
    enabled: !!currentOrgId,
  });

  // Fetch participants (executors)
  const { data: executors } = useQuery({
    queryKey: ["request-participants-executors", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("request_participants")
        .select("id, name")
        .eq("organization_id", currentOrgId)
        .eq("is_active", true)
        .order("name");
      return data || [];
    },
    enabled: !!currentOrgId,
  });

  // Fetch objects
  const { data: objects } = useQuery({
    queryKey: ["request-objects", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data } = await supabase
        .from("request_objects")
        .select("id, name")
        .eq("organization_id", currentOrgId)
        .eq("archived", false)
        .order("name");
      return data || [];
    },
    enabled: !!currentOrgId,
  });

  const handleBulkObjectUpdate = async (objectId: string) => {
    if (selectedRequestIds.size === 0) return;
    setIsSending(true);
    try {
      const { error } = await supabase
        .from("requests")
        .update({ object_id: objectId })
        .in("id", Array.from(selectedRequestIds));
      if (error) throw error;
      toast({ title: "Объект обновлён", description: `Обновлено заявок: ${selectedRequestIds.size}` });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
    } catch (err: any) {
      toast({ title: "Ошибка", description: err.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkStatusUpdate = async (newStatus: string, confirmed = false) => {
    if (selectedRequestIds.size === 0) return;
    const ids = Array.from(selectedRequestIds);
    if (newStatus === "Доставлено" || requiresLogistics(newStatus)) {
      if (ids.length === 1) interceptRequestStatus(ids[0], newStatus);
      else toast({ title: "Откройте заявки по одной", description: "Для этого статуса нужно заполнить логистику или приёмку в каждой заявке." });
      return;
    }
    if (ids.length > 1 && !confirmed) {
      setPendingStatus(newStatus);
      return;
    }
    setIsSending(true);
    try {
      const { data, error } = await supabase
        .from("requests")
        .update({ status: newStatus })
        .in("id", ids).select("id");
      if (error) throw error;
      toast({
        title: data.length ? "Статус обновлён" : "Статус заявок не изменился",
        description: `Обновлено: ${data.length}.${data.length < ids.length ? ` Не удалось обновить: ${ids.length - data.length}.` : ""}`,
      });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
    } catch (err: any) {
      toast({ title: "Не удалось изменить статус заявок", description: accountingStatusError(err) ?? "Повторите действие.", variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkPriorityUpdate = async (newPriority: string) => {
    if (selectedRequestIds.size === 0) return;
    setIsSending(true);
    try {
      const { error } = await supabase
        .from("requests")
        .update({ priority: newPriority })
        .in("id", Array.from(selectedRequestIds));
      if (error) throw error;
      toast({ title: "Приоритет обновлён", description: `Обновлено заявок: ${selectedRequestIds.size}` });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
    } catch (err: any) {
      toast({ title: "Ошибка", description: err.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkExecutorUpdate = async (executor: string) => {
    if (selectedRequestIds.size === 0) return;
    setIsSending(true);
    try {
      const { data, error } = await supabase
        .from("requests")
        .update({ executor })
        .in("id", Array.from(selectedRequestIds))
        .select("id");
      if (error) throw error;
      const updated = data.length;
      const missed = selectedRequestIds.size - updated;
      toast({
        title: updated ? "Исполнитель назначен" : "Не удалось назначить исполнителя",
        description: `Обновлено: ${updated}.${missed ? ` Не удалось обновить: ${missed}.` : ""}`,
      });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
    } catch (err: any) {
      toast({ title: "Не удалось назначить исполнителя", description: "Повторите действие.", variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkPaymentUpdate = async (percent: number) => {
    if (selectedRequestIds.size === 0) return;
    setIsSending(true);
    try {
      const status = percent === 0 ? "Не оплачено" : percent >= 100 ? "Оплачено" : "Частично оплачено";
      const { error } = await supabase
        .from("requests")
        .update({ payment_percent: percent, payment_status: status })
        .in("id", Array.from(selectedRequestIds));
      if (error) throw error;
      toast({ title: "Оплата обновлена", description: `Обновлено заявок: ${selectedRequestIds.size}` });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      if (percent >= 50) {
        for (const requestId of selectedRequestIds) openRequestLogistics({ requestId, percent });
      }
      setSelectedRequestIds(new Set());
    } catch (err: any) {
      toast({ title: "Ошибка", description: err.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkStatusChange = async () => {
    if (selectedRequestIds.size === 0) {
      toast({ title: "Ошибка", description: "Выберите хотя бы одну заявку", variant: "destructive" });
      return;
    }

    setIsSending(true);
    try {
      const selectedRequests = Array.from(selectedRequestIds)
        .map((id) => requests?.find((r) => r.id === id))
        .filter(Boolean) as Request[];
      
      const eligibleRequests = selectedRequests.filter(r => r.status === "В пути");
      const skippedCount = selectedRequestIds.size - eligibleRequests.length;
      
      if (eligibleRequests.length === 0) {
        toast({
          title: "Нет подходящих заявок",
          description: `Все выбранные заявки (${skippedCount}) не в статусе "В пути"`,
          variant: "destructive",
        });
        setIsSending(false);
        return;
      }

      const { data, error } = await supabase
        .from("requests")
        .update({ status: "Доставлено в ТК" })
        .in("id", eligibleRequests.map(r => r.id))
        .eq("status", "В пути")
        .select("id");

      if (error) throw error;

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        for (const req of data) {
          try {
            await supabase.functions.invoke('notify-telegram', {
              body: { requestId: req.id, mode: 'send' },
              headers: { Authorization: `Bearer ${session.access_token}` }
            });
          } catch (e) {
            console.error("Telegram send failed for", req.id, e);
          }
        }
      }

      const missed = eligibleRequests.length - data.length;
      toast({
        title: data.length ? "Статус обновлён" : "Статус заявок не изменился",
        description: `Обновлено: ${data.length}.${skippedCount ? ` Пропущено: ${skippedCount}.` : ""}${missed ? ` Не удалось обновить: ${missed}.` : ""}`,
      });

      queryClient.invalidateQueries({ queryKey: ["requests"] });
      queryClient.invalidateQueries({ queryKey: ["request-stats"] });
      setSelectedRequestIds(new Set());
    } catch (error: any) {
      toast({ title: "Не удалось изменить статус заявок", description: "Повторите действие.", variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleSendToTelegram = async () => {
    if (selectedRequestIds.size === 0) {
      toast({ title: "Ошибка", description: "Выберите хотя бы одну заявку для отправки", variant: "destructive" });
      return;
    }

    setIsSending(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({ title: "Ошибка авторизации", description: "Сессия истекла.", variant: "destructive" });
        return;
      }

      let successCount = 0;
      let errorCount = 0;

      for (const requestId of Array.from(selectedRequestIds)) {
        try {
          const { data: { session: s } } = await supabase.auth.getSession();
          const { data, error } = await supabase.functions.invoke('notify-telegram', {
            body: { requestId, mode: 'send' },
            headers: { Authorization: `Bearer ${s?.access_token}` }
          });
          if (error || data?.error) errorCount++;
          else successCount++;
        } catch {
          errorCount++;
        }
      }

      if (successCount > 0) {
        toast({ title: "Успешно отправлено", description: `Отправлено: ${successCount}${errorCount > 0 ? `, ошибок: ${errorCount}` : ''}` });
        setSelectedRequestIds(new Set());
      } else {
        toast({ title: "Ошибка отправки", description: "Проверьте настройки Telegram", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Ошибка отправки", description: error.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleSendToTelegramBuh = async () => {
    if (selectedRequestIds.size === 0) {
      toast({ title: "Ошибка", description: "Выберите хотя бы одну заявку для отправки", variant: "destructive" });
      return;
    }

    setIsSending(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({ title: "Ошибка авторизации", description: "Сессия истекла.", variant: "destructive" });
        return;
      }

      let successCount = 0;
      let errorCount = 0;

      for (const requestId of Array.from(selectedRequestIds)) {
        try {
          const { data, error } = await supabase.functions.invoke('notify-telegram', {
            body: { requestId, action: 'send_to_invoice_chat' },
          });
          if (error || data?.error) errorCount++;
          else successCount++;
        } catch {
          errorCount++;
        }
      }

      if (successCount > 0) {
        toast({ title: "Telegram Buh", description: `Отправлено: ${successCount}${errorCount > 0 ? `, ошибок: ${errorCount}` : ''}` });
        setSelectedRequestIds(new Set());
      } else {
        toast({ title: "Ошибка отправки", description: "Проверьте настройки Telegram Buh", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Ошибка отправки", description: error.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedRequestIds.size === 0) return;
    setIsSending(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Пользователь не авторизован");
      const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).single();
      const userName = profile?.full_name || profile?.email || "Неизвестный";

      for (const requestId of Array.from(selectedRequestIds)) {
        const request = requests?.find((r) => r.id === requestId);
        if (!request || !currentOrgId) continue;
        await supabase.rpc("log_audit_event", {
          _organization_id: currentOrgId,
          _action: "restore",
          _entity_type: "request",
          _entity_id: requestId,
          _new_values: { request_number: request.request_number, restored_by: userName },
        });
        await supabase.from("requests").update({ archived: false }).eq("id", requestId);
      }

      toast({ title: "Заявки восстановлены", description: `Восстановлено: ${selectedRequestIds.size}` });
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setSelectedRequestIds(new Set());
    } catch (error: any) {
      toast({ title: "Ошибка", description: error.message, variant: "destructive" });
    } finally {
      setIsSending(false);
    }
  };

  const selectedRequests = Array.from(selectedRequestIds)
    .map((id) => requests?.find((r) => r.id === id)!)
    .filter(Boolean);

  // Кнопки экспорта перенесены в шапку страницы (рядом с «Счета на оплату»).
  // Без выбранных заявок панель массовых действий не показываем — убираем пустую полосу.
  if (selectedRequestIds.size < 1) {
    return null;
  }

  // Toolbar for 2+ selected
  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex items-center gap-2 bg-muted/60 border border-border rounded-lg px-3 py-2 flex-wrap">
        <span className="text-sm font-medium text-foreground whitespace-nowrap">
          Выбрано: <span className="text-primary font-bold">{selectedRequestIds.size}</span>
        </span>

        <div className="h-4 w-px bg-border mx-1 hidden sm:block" />

        {isArchiveTab ? (
          <Button
            onClick={handleBulkRestore}
            disabled={isSending}
            variant="outline"
            className="gap-1.5 text-xs h-8 px-3"
            size="sm"
          >
            <ArchiveRestore className="h-3.5 w-3.5" />
            Восстановить
          </Button>
        ) : (
          <>
            {/* Change Status Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <CheckCircle className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Изменить статус</span>
                  <span className="sm:hidden">Статус</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
                {statuses && statuses.length > 0 ? (
                  statuses.map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => handleBulkStatusUpdate(s.name)}>
                      <span
                        className="w-2 h-2 rounded-full mr-2 shrink-0"
                        style={{ backgroundColor: s.color || "hsl(var(--primary))" }}
                      />
                      {s.name}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <>
                    {["Новая заявка", "В работе", "Заказано", "В пути", "Доставлено в ТК", "Доставлено"].map((s) => (
                      <DropdownMenuItem key={s} onClick={() => handleBulkStatusUpdate(s)}>{s}</DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Change Priority Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <Flag className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Изменить приоритет</span>
                  <span className="sm:hidden">Приоритет</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {priorities && priorities.length > 0 ? (
                  priorities.map((p) => (
                    <DropdownMenuItem key={p.id} onClick={() => handleBulkPriorityUpdate(p.name)}>
                      <span
                        className="w-2 h-2 rounded-full mr-2 shrink-0"
                        style={{ backgroundColor: p.color || "hsl(var(--primary))" }}
                      />
                      {p.name}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <>
                    {["Планово", "Срочно", "Аварийно"].map((p) => (
                      <DropdownMenuItem key={p} onClick={() => handleBulkPriorityUpdate(p)}>{p}</DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Assign Executor Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Назначить исполнителя</span>
                  <span className="sm:hidden">Исполнитель</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
                {executors && executors.length > 0 ? (
                  executors.map((e) => (
                    <DropdownMenuItem key={e.id} onClick={() => setPendingExecutor(e.name)}>
                      {e.name}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <DropdownMenuItem disabled>Нет участников</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Change Payment Status Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <CreditCard className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Оплата</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => handleBulkPaymentUpdate(0)}>
                  <span className="w-2 h-2 rounded-full mr-2 shrink-0 bg-destructive" />
                  Не оплачено (0%)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleBulkPaymentUpdate(50)}>
                  <span className="w-2 h-2 rounded-full mr-2 shrink-0 bg-warning" />
                  Частично (50%)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleBulkPaymentUpdate(100)}>
                  <span className="w-2 h-2 rounded-full mr-2 shrink-0 bg-success" />
                  Оплачено (100%)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              onClick={() => setTransferDialogOpen(true)}
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs h-8 px-3"
              disabled={isSending}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Перенести в объект</span>
              <span className="sm:hidden">Перенести</span>
            </Button>

            {/* Change Object Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <MapPin className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Изменить объект</span>
                  <span className="sm:hidden">Объект</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
                {objects && objects.length > 0 ? (
                  objects.map((o) => (
                    <DropdownMenuItem key={o.id} onClick={() => handleBulkObjectUpdate(o.id)}>
                      {o.name}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <DropdownMenuItem disabled>Нет объектов</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Project (parent request) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8 px-3" disabled={isSending}>
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">В проект</span>
                  <span className="sm:hidden">Проект</span>
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
                <DropdownMenuItem onClick={() => setCreateProjectOpen(true)}>
                  <Plus className="mr-2 h-3.5 w-3.5" /> Новый проект…
                </DropdownMenuItem>
                {projectOptions.map((p) => (
                  <DropdownMenuItem key={p.id} onClick={() => handleAttachToProject(p.id)}>
                    {p.description || "Без названия"}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem onClick={() => handleAttachToProject(null)}>
                  <X className="mr-2 h-3.5 w-3.5" /> Убрать из проекта
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>



            <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />

            {/* Existing actions */}
            <Button
              onClick={async () => {
                const selectedReqs = selectedRequests as Request[];
                const items = selectedReqs.map(r => ({
                  request_id: r.id,
                  name: r.description,
                  qty: 1,
                  price: r.amount || 0,
                }));
                try {
                  await createProcurement.mutateAsync(items);
                  toast({ title: "Закуп сформирован", description: `Позиций: ${items.length}` });
                  setSelectedRequestIds(new Set());
                } catch (err: any) {
                  toast({ title: "Ошибка", description: err.message, variant: "destructive" });
                }
              }}
              disabled={isSending || createProcurement.isPending}
              variant="outline"
              className="gap-1.5 text-xs h-8 px-3"
              size="sm"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Стоимость закупок</span>
            </Button>

            <Button
              onClick={() => setConfirmDelivery(true)}
              disabled={isSending}
              className="gap-1.5 text-xs h-8 px-3 bg-success hover:bg-success text-primary-foreground"
              size="sm"
            >
              <Truck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Доставлено в ТК</span>
            </Button>

            <Button
              onClick={handleSendToTelegram}
              disabled={isSending}
              variant="outline"
              className="gap-1.5 text-xs h-8 px-3"
              size="sm"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Telegram</span>
            </Button>

            <Button
              onClick={handleSendToTelegramBuh}
              disabled={isSending}
              variant="outline"
              className="gap-1.5 text-xs h-8 px-3"
              size="sm"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Telegram Buh</span>
            </Button>

            <Button
              onClick={onBulkDelete}
              variant="destructive"
              className="gap-1.5 text-xs h-8 px-3"
              size="sm"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">В архив</span>
              <span>({selectedRequestIds.size})</span>
            </Button>

            <Button
              onClick={() => setHardDeleteOpen(true)}
              variant="destructive"
              className="gap-1.5 text-xs h-8 px-3 bg-destructive hover:bg-destructive"
              size="sm"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Удалить навсегда</span>
              <span className="sm:hidden">Удалить</span>
              <span>({selectedRequestIds.size})</span>
            </Button>
          </>
        )}

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 ml-auto"
          onClick={() => setSelectedRequestIds(new Set())}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
      <CreateProjectDialog open={createProjectOpen} onOpenChange={setCreateProjectOpen} />
      <BulkTransferObjectDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        selectedRequestIds={selectedRequestIds}
        onComplete={() => setSelectedRequestIds(new Set())}
      />

      <AlertDialog open={pendingExecutor !== null} onOpenChange={open => { if (!open) setPendingExecutor(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Назначить исполнителя выбранным заявкам?</AlertDialogTitle>
            <AlertDialogDescription>
              Исполнитель — {pendingExecutor}. Выбрано заявок: {selectedRequestIds.size}. Текущие назначения будут заменены.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction disabled={isSending || !pendingExecutor} onClick={() => {
              if (pendingExecutor) void handleBulkExecutorUpdate(pendingExecutor);
            }}>Назначить исполнителя</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={pendingStatus !== null} onOpenChange={open => { if (!open) setPendingStatus(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Изменить статус выбранных заявок?</AlertDialogTitle>
            <AlertDialogDescription>Новый статус — «{pendingStatus}». Выбрано заявок: {selectedRequestIds.size}.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction disabled={isSending || !pendingStatus} onClick={() => { if (pendingStatus) void handleBulkStatusUpdate(pendingStatus, true); }}>Изменить статус</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmDelivery} onOpenChange={setConfirmDelivery}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Перевести заявки в статус «Доставлено в ТК»?</AlertDialogTitle>
            <AlertDialogDescription>
              Статус изменится у заявок со статусом «В пути». К обновлению: {eligibleDeliveryCount}.
              {selectedRequestIds.size > eligibleDeliveryCount && ` Будет пропущено: ${selectedRequestIds.size - eligibleDeliveryCount}.`}
              {eligibleDeliveryCount > 0 && " При действующем входе CRM запросит отправку уведомлений в Telegram."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction disabled={isSending || !eligibleDeliveryCount} onClick={() => void handleBulkStatusChange()}>
              Изменить статус
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={hardDeleteOpen} onOpenChange={setHardDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить выбранные заявки навсегда?</AlertDialogTitle>
            <AlertDialogDescription>
              Будет удалено заявок: <strong>{selectedRequestIds.size}</strong>.
              Вместе с ними будут удалены связанные складские ТМЦ, QR-коды, документы приёмки, задания и предложения AI, а также записи затрат. Отменить удаление нельзя.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleHardDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive"
            >
              {isDeleting ? "Удаление..." : "Удалить навсегда"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
