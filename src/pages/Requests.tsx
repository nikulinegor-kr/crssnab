import { intelligenceRequestPath } from "@/lib/intelligenceRequests";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { WorkspaceEmpty, WorkspaceLoadError } from "@/components/workspace/WorkspacePanel";
import { useLocation, useSearchParams, useNavigate } from "react-router-dom";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useRequests, Request } from "@/hooks/useRequests";
import { useUserRole } from "@/hooks/useUserRole";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { useRequestsFilters } from "@/hooks/useRequestsFilters";
import { useRequestPanelWidth } from "@/hooks/useRequestPanelWidth";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateProcurement } from "@/hooks/useProcurements";
import { useRequestFavorites } from "@/hooks/useRequestFavorites";
import { supabase } from "@/integrations/supabase/client";

import { Card } from "@/components/ui/card";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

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
import { CreateRequestDialog } from "@/components/CreateRequestDialog";
import { RequestSidePanel } from "@/components/requests/RequestSidePanel";
import { RequestsFilters } from "@/components/requests/RequestsFilters";
import { RequestsBulkActions } from "@/components/requests/RequestsBulkActions";
import { ExcelExportButton } from "@/components/dashboard/ExcelExportButton";
import { MeetingReportButton } from "@/components/requests/MeetingReportButton";
import { RequestsTable } from "@/components/requests/RequestsTable";
import { RequestsMiniDashboard } from "@/components/requests/RequestsMiniDashboard";
import { ProcurementList } from "@/components/procurement/ProcurementList";
import { RequestsViewControls } from "@/components/requests/RequestsViewControls";
import { useTableColumnVisibility } from "@/hooks/useTableColumnVisibility";
import { useAuthUserId } from "@/hooks/useOrgMembership";

import { Plus, ShoppingCart, Star, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileRequestList } from "@/components/requests/MobileRequestList";
import { MobileAttentionChips } from "@/components/requests/MobileAttentionChips";

const Requests = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { currentOrgId } = useCurrentOrganization();
  const { canCreate } = useUserRole();
  const isMobile = useIsMobile();
  const { hasPermission } = useUserPermissions();
  const canAnalyze = hasPermission("ai.use");

  // Tab state
  const [activeTab, setActiveTab] = useState<"active" | "archived" | "procurement" | "favorites">("active");
  const progressive = activeTab === "active" || activeTab === "archived";
  const { data: requests, isLoading, isError, isComplete, refetch } = useRequests(activeTab === "archived", true, progressive);
  const createProcurement = useCreateProcurement();
  const { favoriteIds, toggleFavorite } = useRequestFavorites();

  // Filters
  const filters = useRequestsFilters(requests, activeTab);

  // Semantic search results
  const [semanticSearchIds, setSemanticSearchIds] = useState<string[] | null>(null);
  const visibleRequests = useMemo(() => (
    semanticSearchIds && !filters.hasUrlFilters
      ? filters.filteredRequests?.filter((request) => semanticSearchIds.includes(request.id))
      : filters.filteredRequests
  ) || [], [filters.filteredRequests, semanticSearchIds, filters.hasUrlFilters]);
  const listLoading = isLoading || (!isComplete && !visibleRequests.length);

  // Selection state
  const navigate = useNavigate();
  const [selectedRequestIds, setSelectedRequestIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setSelectedRequestIds(new Set());
  }, [currentOrgId, activeTab]);
  const [panelRequestOrder, setPanelRequestOrder] = useState<Request[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isDownloadingInvoices, setIsDownloadingInvoices] = useState(false);

  const downloadAllInvoices = async () => {
    if (!currentOrgId) return;
    setIsDownloadingInvoices(true);
    try {
      const { data, error } = await supabase
        .from("requests")
        .select("id, description, request_number, status, document_url")
        .eq("organization_id", currentOrgId)
        .eq("archived", false);
      if (error) throw error;

      // Статусы счетов встречаются с разным регистром и лишними пробелами — нормализуем
      const INVOICE_STATUSES = new Set(["счёт", "счет", "счёт в бухгалтерии", "счет в бухгалтерии", "обновить счёт", "обновить счет"]);
      const rows = (data || []).filter((r: any) => {
        const status = String(r.status ?? "").replace(/\s+/g, " ").trim().toLowerCase();
        if (!INVOICE_STATUSES.has(status)) return false;
        const urls = Array.isArray(r.document_url) ? r.document_url : (r.document_url ? [r.document_url] : []);
        return urls.length > 0;
      });

      if (rows.length === 0) {
        toast({ title: "Нет счетов", description: "Не найдено заявок со статусом «Счёт» с прикреплёнными файлами" });
        return;
      }

      const { resolveSignedUrl } = await import("@/lib/storageUrl");
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();

      const sanitize = (s: string) =>
        (s || "").replace(/[\\/:*?"<>|\r\n\t]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);

      let added = 0;
      const used = new Set<string>();
      for (const r of rows as any[]) {
        const urls: string[] = Array.isArray(r.document_url) ? r.document_url : [r.document_url];
        const base = sanitize(r.description) || "Заявка";
        for (let i = 0; i < urls.length; i++) {
          try {
            const signed = await resolveSignedUrl(urls[i]);
            const resp = await fetch(signed);
            if (!resp.ok) continue;
            const blob = await resp.blob();
            const urlPath = new URL(signed).pathname;
            const origName = decodeURIComponent(urlPath.split("/").pop() || `file-${i + 1}`);
            const ext = origName.includes(".") ? origName.split(".").pop() : "pdf";
            let fileName = urls.length > 1 ? `${base} (${i + 1}).${ext}` : `${base}.${ext}`;
            let n = 2;
            while (used.has(fileName)) {
              fileName = `${base} (${n++}).${ext}`;
            }
            used.add(fileName);
            zip.file(fileName, blob);
            added++;
          } catch (e) {
            console.warn("Failed to fetch invoice file", urls[i], e);
          }
        }
      }

      if (added === 0) {
        toast({ title: "Не удалось скачать", description: "Файлы счетов недоступны", variant: "destructive" });
        return;
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Счета-на-оплату-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);

      toast({ title: "Готово", description: `Скачано файлов: ${added} (заявок: ${rows.length})` });
    } catch (err: any) {
      console.error(err);
      toast({ title: "Ошибка", description: err.message || "Не удалось скачать счета", variant: "destructive" });
    } finally {
      setIsDownloadingInvoices(false);
    }
  };

  // Dialog state
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);
  const [panelInitialTab, setPanelInitialTab] = useState<"overview" | "docs" | "tasks" | "movement">("overview");
  const [panelOpen, setPanelOpen] = useState(false);
  const location = useLocation();
  const [qrRequestId, setQrRequestId] = useState<string | null>(null);
  useEffect(() => {
    if (location.state?.qrEntry) setQrRequestId(new URLSearchParams(location.search).get('request'));
  }, [location.key, location.search, location.state]);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateInitialData, setDuplicateInitialData] = useState<any>(null);
  const [requestToDelete, setRequestToDelete] = useState<Request | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const { data: columnUserId } = useAuthUserId();
  const { visibility: columnVisibility, updateVisibility, resetToDefaults: resetColumns } = useTableColumnVisibility(columnUserId);
  const [groupByObject, setGroupByObject] = useState(false);
  const [groupByProject, setGroupByProject] = useState(false);
  const [groupByPhase, setGroupByPhase] = useState(true);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("requests-group-by-phase-change", { detail: groupByPhase }));
  }, [groupByPhase]);

  useEffect(() => {
    localStorage.setItem("requests-group-by-phase", "1");
    localStorage.setItem("requests-group-by-object", "0");
    localStorage.setItem("requests-group-by-project", "0");
  }, []);

  useEffect(() => {
    if (!columnUserId) return;
    const migrationKey = `requests-redesign-date-column-v1:${columnUserId}`;
    if (localStorage.getItem(migrationKey)) return;
    if (!columnVisibility.request_date) updateVisibility({ ...columnVisibility, request_date: true });
    localStorage.setItem(migrationKey, "1");
  }, [columnUserId, columnVisibility, updateVisibility]);

  const changeGroupByObject = useCallback((value: boolean) => {
    setGroupByObject(value);
    localStorage.setItem("requests-group-by-object", value ? "1" : "0");
    if (value) {
      setGroupByProject(false);
      setGroupByPhase(false);
      localStorage.setItem("requests-group-by-project", "0");
      localStorage.setItem("requests-group-by-phase", "0");
    }
  }, []);

  const changeGroupByPhase = useCallback((value: boolean) => {
    setGroupByPhase(value);
    localStorage.setItem("requests-group-by-phase", value ? "1" : "0");
    if (value) {
      setGroupByObject(false);
      setGroupByProject(false);
      setPanelOpen(false);
      localStorage.setItem("requests-group-by-object", "0");
      localStorage.setItem("requests-group-by-project", "0");
    }
  }, []);

  const viewControls = (
    <RequestsViewControls
      mobile={isMobile}
      groupByObject={isComplete && groupByObject}
      groupByPhase={isComplete && groupByPhase}
      onGroupByObject={changeGroupByObject}
      onGroupByPhase={changeGroupByPhase}
      visibility={columnVisibility}
      onVisibilityChange={updateVisibility}
      onResetColumns={resetColumns}
    />
  );

  const toggleRequestSelection = (requestId: string) => {
    setSelectedRequestIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(requestId)) {
        newSet.delete(requestId);
      } else {
        newSet.add(requestId);
      }
      return newSet;
    });
  };

  const toggleAllRequests = (listedRequests: Request[]) => {
    const allSelected = listedRequests.every(request => selectedRequestIds.has(request.id));
    setSelectedRequestIds(allSelected ? new Set() : new Set(listedRequests.map(request => request.id)));
  };

  // Состояние карточки в адресной строке: ?request=<id>
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRequestId = searchParams.get("request");

  const setRequestParams = useCallback(
    (requestId: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (requestId) next.set("request", requestId);
          else next.delete("request");
          if (next.get("view") === "full") next.delete("view");
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const requestPanelOrigin = useRef<HTMLElement | null>(null);
  const handleEditClick = (request: Request) => {
    requestPanelOrigin.current = document.getElementById(`request-open-${request.id}`)
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setQrRequestId(null);
    setPanelInitialTab("overview");
    setSelectedRequest(request);
    setPanelOpen(true);
    setRequestParams(request.id);
  };

  const closePanel = useCallback((restoreFocus = true) => {
    setQrRequestId(null);
    setPanelOpen(false);
    setSelectedRequest(null);
    setPanelInitialTab("overview");
    setRequestParams(null);
    const origin = requestPanelOrigin.current;
    requestPanelOrigin.current = null;
    if (restoreFocus) requestAnimationFrame(() => {
      const target = origin?.isConnected && origin.getClientRects().length
        ? origin
        : document.getElementById("requests-registry-search");
      target?.focus();
    });
  }, [setRequestParams]);

  const closePanelFromTable = useCallback(() => {
    if (panelOpen) closePanel(false);
  }, [closePanel, panelOpen]);

  const patchSelectedRequest = useCallback((patch: Record<string, unknown>) => {
    setSelectedRequest((previous) => previous ? { ...previous, ...patch } : previous);
  }, []);

  const selectedRequestIndex = selectedRequest
    ? panelRequestOrder.findIndex((request) => request.id === selectedRequest.id)
    : -1;

  const selectAdjacentRequest = (offset: -1 | 1) => {
    setQrRequestId(null);
    const next = panelRequestOrder[selectedRequestIndex + offset];
    if (next) {
      setSelectedRequest(next);
      setRequestParams(next.id);
    }
  };

  // Восстановление заявки из адресной строки (перезагрузка, ссылка)
  useEffect(() => {
    setSelectedRequest(previous => {
      if (!previous) return previous;
      return requests?.find(r => r.id === previous.id) ?? previous;
    });
  }, [requests]);

  useEffect(() => {
    if (!urlRequestId) return;
    if (selectedRequest?.id === urlRequestId) {
      if (!panelOpen) setPanelOpen(true);
      return;
    }
    const found = requests?.find((r) => r.id === urlRequestId)
      ?? (panelRequestOrder as Request[]).find((r) => r.id === urlRequestId);
    if (found) {
      setSelectedRequest(found);
      setPanelOpen(true);
      return;
    }
    if (!currentOrgId) return;
    let cancelled = false;
    void supabase.from("requests").select("*").eq("organization_id", currentOrgId).eq("id", urlRequestId).maybeSingle().then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) { toast({ title: "Не удалось открыть заявку", variant: "destructive" }); return; }
      setSelectedRequest(data as unknown as Request);
      setPanelOpen(true);
    });
    return () => { cancelled = true; };
  }, [urlRequestId, selectedRequest?.id, panelOpen, requests, panelRequestOrder, currentOrgId]);


  const handleRequestOrderChange = useCallback((orderedRequests: Request[]) => {
    setPanelRequestOrder(orderedRequests);
  }, []);

  // Панель как колонка раскладки при широком окне, оверлей — при узком
  const { width: panelWidth, setWidth: setPanelWidth } = useRequestPanelWidth();
  const [panelInline, setPanelInline] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1400
  );
  useEffect(() => {
    const onResize = () => setPanelInline(window.innerWidth >= 1400);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);



  const handleDeleteClick = (request: Request, e: React.MouseEvent) => {
    e.stopPropagation();
    setRequestToDelete(request);
    setShowDeleteDialog(true);
  };

  const handleDuplicateClick = (request: Request) => {
    setDuplicateInitialData({
      description: request.description,
      status: request.status,
      priority: request.priority || undefined,
      applicant: request.applicant || undefined,
      executor: request.executor || undefined,
      object_id: request.object_id || undefined,
      contractor: request.contractor || undefined,
      transport_company: request.transport_company || undefined,
      comments: request.comments || undefined,
      amount: request.amount || undefined,
      invoice_number: request.invoice_number || undefined,
    });
    setDuplicateDialogOpen(true);
  };

  const handleCreateProcurement = async (request: Request) => {
    if (!currentOrgId) return;
    try {
      await createProcurement.mutateAsync([{
        request_id: request.id,
        name: request.description,
        qty: 1,
        price: Number(request.amount) || 0,
      }]);
      toast({
        title: "Поставка создана",
        description: `Создана поставка для заявки "${request.description}"`,
      });
    } catch (error) {
      toast({
        title: "Ошибка",
        description: "Не удалось создать поставку",
        variant: "destructive",
      });
    }
  };

  const handleBulkDelete = () => {
    if (selectedRequestIds.size === 0) return;
    setRequestToDelete(null);
    setShowDeleteDialog(true);
  };

  const handleDeleteConfirm = async () => {
    if (!currentOrgId) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Пользователь не авторизован");

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", user.id)
        .single();

      const userName = profile?.full_name || profile?.email || "Неизвестный пользователь";

      if (requestToDelete) {
        await supabase.rpc("log_audit_event", {
          _organization_id: currentOrgId,
          _action: "archive",
          _entity_type: "request",
          _entity_id: requestToDelete.id,
          _old_values: {
            request_number: requestToDelete.request_number,
            description: requestToDelete.description,
            status: requestToDelete.status,
            archived_by: userName,
            archive_reason: "Перемещена в архив",
          },
        });

        const { error } = await supabase
          .from("requests")
          .update({ archived: true })
          .eq("id", requestToDelete.id);

        if (error) throw error;

        toast({
          title: "Заявка перемещена в архив",
          description: `Заявка "${requestToDelete.description}" перемещена в архив.`,
        });
      } else {
        let archivedCount = 0;
        for (const requestId of Array.from(selectedRequestIds)) {
          const request = requests?.find((r) => r.id === requestId);
          if (!request) continue;

          await supabase.rpc("log_audit_event", {
            _organization_id: currentOrgId,
            _action: "archive",
            _entity_type: "request",
            _entity_id: requestId,
            _old_values: {
              request_number: request.request_number,
              description: request.description,
              status: request.status,
              archived_by: userName,
              archive_reason: "Перемещена в архив (массовое действие)",
            },
          });

          const { data, error } = await supabase
            .from("requests")
            .update({ archived: true })
            .eq("id", requestId)
            .select("id");
          if (!error) archivedCount += data.length;
        }

        const missed = selectedRequestIds.size - archivedCount;
        toast({
          title: archivedCount ? "Архивация заявок завершена" : "Не удалось переместить заявки в архив",
          description: `Перемещено: ${archivedCount}.${missed ? ` Не удалось переместить: ${missed}.` : ""}`,
        });

        setSelectedRequestIds(new Set());
      }

      queryClient.invalidateQueries({ queryKey: ["requests"] });
      setShowDeleteDialog(false);
      setRequestToDelete(null);
    } catch (error) {
      console.error("Error archiving request:", error);
      toast({
        title: "Не удалось переместить заявки в архив",
        description: "Повторите действие.",
        variant: "destructive",
      });
    }
  };

  const favoriteRequests = useMemo(() => {
    if (!requests) return [];
    return requests.filter(r => favoriteIds.has(r.id));
  }, [requests, favoriteIds]);

  const mainTabs = [
    { value: "active", label: "Активные" },
    { value: "favorites", label: "Избранные", icon: <Star className="h-3.5 w-3.5" />, count: isComplete ? favoriteRequests.length : undefined },
    { value: "archived", label: "Архив" },
  ] as const;

  const analyticsTabs = [
    { value: "procurement", label: "Стоимость закупок", icon: <ShoppingCart className="h-3.5 w-3.5" /> },
  ] as const;

  const tabs = [...mainTabs, ...analyticsTabs] as const;

  const emptyRegistry = isError && !requests ? (
    <WorkspaceLoadError title="Не удалось загрузить заявки" onRetry={() => void refetch()} />
  ) : isComplete && !visibleRequests.length ? (
    <WorkspaceEmpty>
      {requests?.length || filters.searchQuery || filters.hasUrlFilters || semanticSearchIds ? (
        <>
          <p>По заданным условиям заявок нет</p>
          {filters.searchQuery && <Button variant="ghost" onClick={() => { filters.setSearchQuery(""); setSemanticSearchIds(null); }}>Очистить поиск</Button>}
          <Button variant="ghost" onClick={() => { filters.clearFilters(); setSemanticSearchIds(null); }}>Сбросить все фильтры</Button>
        </>
      ) : activeTab === "archived" ? <p>В архиве пока нет заявок</p> : (
        <>
          <p>Активных заявок пока нет</p>
          {canCreate && <Button variant="outline" onClick={() => setIsCreateDialogOpen(true)}>Создать заявку</Button>}
        </>
      )}
    </WorkspaceEmpty>
  ) : null;

  return (
    <div className="requests-registry mobile-brand flex h-full min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-hidden bg-background p-1.5 xs:p-2 sm:p-2.5 md:p-3 gap-2">
      {/* === LEVEL 1: Page Header === */}
      <div className="flex shrink-0 flex-col gap-1.5 border-b border-border bg-card px-2 py-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:contents">
          <div className="min-w-0">
            <h1 className="text-[35px] leading-tight font-semibold md:text-base">Заявки</h1>
            <p className="text-xs text-muted-foreground font-numeric">
              {isComplete ? `${filters.filteredRequests?.length || 0} найдено` : "Загружаем заявки…"}
              {isComplete && (requests?.length || 0) > 0 && (filters.filteredRequests?.length || 0) === 0 && (
                <button
                  onClick={filters.clearFilters}
                  className="ml-2 text-primary underline hover:no-underline"
                >
                  Сбросить фильтры ({requests?.length} всего)
                </button>
              )}
              {canAnalyze && selectedRequestIds.size > 0 && (
                <Button type="button" variant="outline" size="sm" className="ml-2"
                  disabled={selectedRequestIds.size > 20}
                  title={selectedRequestIds.size > 20 ? "Выберите не более 20 заявок для одного анализа" : "Анализ выбранных заявок"}
                  onClick={() => navigate(intelligenceRequestPath(Array.from(selectedRequestIds)))}>
                  <Sparkles className="mr-1 h-4 w-4" />AI-анализ
                </Button>
              )}
              {selectedRequestIds.size > 0 && (
                <span className="ml-2 text-primary font-medium">
                  • {selectedRequestIds.size} выбр.
                </span>
              )}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2 sm:order-3 sm:[&_button]:h-10 sm:[&_button]:w-40 sm:[&_button]:gap-2 sm:[&_button]:px-2 sm:[&_button]:text-xs">
            {canCreate && activeTab === "active" && (
              <>
                <Button
                  onClick={downloadAllInvoices}
                  disabled={isDownloadingInvoices}
                  size="sm"
                  variant="outline"
                  title="Скачать все счета на оплату (ZIP)"
                  className="hidden font-medium shadow-none sm:inline-flex"
                >
                  <Printer className="h-4 w-4" />
                  <span className="hidden sm:inline">{isDownloadingInvoices ? "Собираем..." : "Счета на оплату"}</span>
                </Button>
                {isComplete && requests && requests.length > 0 && (
                  <div className="hidden sm:contents">
                    <ExcelExportButton requests={requests} filteredRequests={filters.filteredRequests} />
                    <MeetingReportButton requests={requests} filteredRequests={filters.filteredRequests} />
                  </div>
                )}
                <Button
                  onClick={() => setIsCreateDialogOpen(true)}
                  aria-label="Новая заявка"
                  size="sm"
                  className="max-sm:h-[46px] gap-2 font-semibold shadow-none sm:sticky sm:top-16 sm:z-10"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden xs:inline">Новая заявка</span>
                  <span className="xs:hidden" aria-hidden="true">Новая</span>
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto sm:order-2 sm:flex-[1_1_18rem]" role="tablist" aria-label="Разделы заявок">
            {mainTabs.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setActiveTab(tab.value)}
                className={cn(
                  "min-h-7 rounded-md px-2.5 py-1 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap",
                  activeTab === tab.value
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {"icon" in tab && tab.icon}
                {tab.label}
                {"count" in tab && (tab as any).count > 0 && (
                  <span className="bg-primary/10 text-primary text-xs rounded-full px-1.5 py-0.5 font-semibold">
                    {(tab as any).count}
                  </span>
                )}
              </button>
            ))}
            <div className="mx-1 h-4 w-px bg-border" />
            {analyticsTabs.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setActiveTab(tab.value)}
                className={cn(
                  "min-h-7 rounded-md px-2.5 py-1 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap",
                  activeTab === tab.value
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
      </div>

      {!isComplete && progressive && requests && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
          {isError ? "Не удалось загрузить остальные заявки. Итоги и поиск пока недоступны." : "Показаны свежие заявки. Догружаем остальные; итоги и поиск появятся после загрузки."}
          {isError && <Button variant="link" size="sm" onClick={() => void refetch()}>Повторить загрузку</Button>}
        </div>
      )}

      {/* === Tab Content + боковая панель как колонка раскладки === */}
      <div
        className="grid min-h-0 flex-1 items-stretch gap-2"
        style={{
          gridTemplateColumns: `minmax(0,1fr) ${panelInline && panelOpen ? panelWidth : 0}px`,
          gap: panelInline && panelOpen ? "8px" : "0px",
          transition: "grid-template-columns var(--dur) var(--ease)",
        }}
      >
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
      {activeTab === "active" && (

        <div className="flex min-h-0 flex-1 flex-col gap-2 [&>*:not(:last-child)]:flex-none">

          {isMobile && isComplete && (
            <MobileAttentionChips
              active={filters.specialDateFilter}
              onChange={(f) => {
                if (f) { filters.setPriorityFilter("all"); filters.setStatusFilter([]); }
                filters.setSpecialDateFilter(f);
              }}
            />
          )}
          {/* LEVEL 3: KPI Dashboard */}
          {!isMobile && isComplete && <RequestsMiniDashboard
            requests={requests}
            onFilterClick={(type, value) => {
              filters.setSpecialDateFilter(null);
              if (type === "priority") {
                filters.setPriorityFilter(filters.priorityFilter === value ? "all" : value);
              } else {
                filters.setStatusFilter(filters.statusFilter.length === 1 && filters.statusFilter[0] === value ? [] : [value]);
              }
            }}
            onSpecialFilterClick={(filter) => {
              if (filter) {
                filters.setPriorityFilter("all");
                filters.setStatusFilter([]);
              }
              filters.setSpecialDateFilter(filter);
            }}
            activeSpecialFilter={filters.specialDateFilter}
            activePriorityFilter={filters.priorityFilter}
            activeStatusFilter={filters.statusFilter}
          />}

          {/* LEVEL 4-6: Filters (search, quick, advanced) */}
          {isComplete && <RequestsFilters
            searchQuery={filters.searchQuery}
            setSearchQuery={filters.setSearchQuery}
            statusFilter={filters.statusFilter}
            setStatusFilter={filters.setStatusFilter}
            priorityFilter={filters.priorityFilter}
            setPriorityFilter={filters.setPriorityFilter}
            yearFilter={filters.yearFilter}
            setYearFilter={filters.setYearFilter}
            applicantFilter={filters.applicantFilter}
            setApplicantFilter={filters.setApplicantFilter}
            executorFilter={filters.executorFilter}
            setExecutorFilter={filters.setExecutorFilter}
            hideDelivered={filters.hideDelivered}
            setHideDelivered={filters.setHideDelivered}
            years={filters.years}
            uniqueApplicants={filters.uniqueApplicants}
            uniqueExecutors={filters.uniqueExecutors}
            currentFilters={filters.currentFilters}
            selectAllStatuses={filters.selectAllStatuses}
            addYear={filters.addYear}
            applyFilters={filters.applyFilters}
            resetFilters={filters.clearFilters}
            isSmartSearchActive={semanticSearchIds !== null && !filters.hasUrlFilters}
            onSemanticSearch={setSemanticSearchIds}
            organizationId={currentOrgId}
            deliveredCount={requests?.filter(r => r.status === "Доставлено").length || 0}
            objectFilter={filters.objectFilter}
            setObjectFilter={filters.setObjectFilter}
            transportCompanyFilter={filters.transportCompanyFilter}
            setTransportCompanyFilter={filters.setTransportCompanyFilter}
            uniqueTransportCompanies={filters.uniqueTransportCompanies}
            requests={requests}
            specialDateFilter={filters.specialDateFilter}
            setSpecialDateFilter={filters.setSpecialDateFilter}
            resultCount={visibleRequests.length}
            contractor={filters.hasUrlFilters ? searchParams.get("contractor") : null}
            viewControls={viewControls}
          />}

          {/* Bulk Actions Toolbar */}
          {isComplete && (isMobile && selectedRequestIds.size > 0 ? (
            <Button className="min-h-11 shrink-0" variant="outline" onClick={() => setSelectedRequestIds(new Set())}>
              Снять выделение ({selectedRequestIds.size})
            </Button>
          ) : <RequestsBulkActions
            requests={requests}
            filteredRequests={filters.filteredRequests}
            selectedRequestIds={selectedRequestIds}
            setSelectedRequestIds={setSelectedRequestIds}
            canCreate={canCreate}
            isSending={isSending}
            setIsSending={setIsSending}
            onBulkDelete={handleBulkDelete}
            isArchiveTab={false}
          />)}

          {filters.hasUrlFilters && <div role="status" className="flex flex-wrap items-center gap-x-1 rounded-md border border-border bg-muted px-3 text-xs text-muted-foreground">
            <span>Отфильтровано с панели руководителя: {filters.urlFilterDescription}</span><span>·</span>
            <Button variant="link" className="min-h-11 px-1 text-xs" onClick={() => { filters.clearUrlFilters(); setSemanticSearchIds(null); }}>Сбросить</Button>
          </div>}
          {/* LEVEL 7: Table */}
          {emptyRegistry || (isMobile ? (
            <div className="requests-table-surface flex min-h-0 flex-1 flex-col overflow-hidden bg-card">
              <MobileRequestList
                requests={visibleRequests}
                attentionFilter={filters.specialDateFilter}
                isLoading={listLoading}
                selectedIds={selectedRequestIds}
                onToggle={canAnalyze ? toggleRequestSelection : undefined}
                grouped={isComplete && groupByPhase}
                onOpen={handleEditClick}
              />
            </div>
          ) : (
          <div className="requests-table-surface flex min-h-0 flex-1 flex-col overflow-hidden bg-card" onClickCapture={closePanelFromTable}>

            <RequestsTable
              isPartial={!isComplete}
              requests={visibleRequests}
              attentionFilter={filters.specialDateFilter}
              isLoading={listLoading}
              selectedRequestIds={selectedRequestIds}
              toggleRequestSelection={toggleRequestSelection}
              toggleAllRequests={() => toggleAllRequests(visibleRequests)}
              onDeleteClick={handleDeleteClick}
              onEditClick={handleEditClick}
              onOpenRequest={handleEditClick}
              onDuplicateClick={handleDuplicateClick}
              onCreateProcurement={handleCreateProcurement}
              searchQuery={filters.searchQuery}
              favoriteIds={favoriteIds}
              onToggleFavorite={toggleFavorite}
              activeRequestId={panelOpen ? selectedRequest?.id : null}
              onRequestOrderChange={handleRequestOrderChange}
              onClearSelection={() => setSelectedRequestIds(new Set())}
              groupByObject={isComplete && groupByObject}
              groupByProject={isComplete && groupByProject}
              groupByPhase={isComplete && groupByPhase}
              columnVisibility={columnVisibility}
            />
          </div>
          ))}
        </div>
      )}

      {activeTab === "archived" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 [&>*:not(:last-child)]:flex-none">

          {isComplete && <RequestsFilters
            searchQuery={filters.searchQuery}
            setSearchQuery={filters.setSearchQuery}
            statusFilter={filters.statusFilter}
            setStatusFilter={filters.setStatusFilter}
            priorityFilter={filters.priorityFilter}
            setPriorityFilter={filters.setPriorityFilter}
            yearFilter={filters.yearFilter}
            setYearFilter={filters.setYearFilter}
            applicantFilter={filters.applicantFilter}
            setApplicantFilter={filters.setApplicantFilter}
            executorFilter={filters.executorFilter}
            setExecutorFilter={filters.setExecutorFilter}
            hideDelivered={filters.hideDelivered}
            setHideDelivered={filters.setHideDelivered}
            years={filters.years}
            uniqueApplicants={filters.uniqueApplicants}
            uniqueExecutors={filters.uniqueExecutors}
            currentFilters={filters.currentFilters}
            selectAllStatuses={filters.selectAllStatuses}
            addYear={filters.addYear}
            applyFilters={filters.applyFilters}
            resetFilters={filters.clearFilters}
            isSmartSearchActive={semanticSearchIds !== null && !filters.hasUrlFilters}
            onSemanticSearch={setSemanticSearchIds}
            organizationId={currentOrgId}
            deliveredCount={requests?.filter(r => r.status === "Доставлено").length || 0}
            objectFilter={filters.objectFilter}
            setObjectFilter={filters.setObjectFilter}
            transportCompanyFilter={filters.transportCompanyFilter}
            setTransportCompanyFilter={filters.setTransportCompanyFilter}
            uniqueTransportCompanies={filters.uniqueTransportCompanies}
            requests={requests}
            specialDateFilter={filters.specialDateFilter}
            setSpecialDateFilter={filters.setSpecialDateFilter}
            resultCount={visibleRequests.length}
            contractor={filters.hasUrlFilters ? searchParams.get("contractor") : null}
            viewControls={viewControls}
          />}

          {isComplete && <RequestsBulkActions
            requests={requests}
            filteredRequests={filters.filteredRequests}
            selectedRequestIds={selectedRequestIds}
            setSelectedRequestIds={setSelectedRequestIds}
            canCreate={canCreate}
            isSending={isSending}
            setIsSending={setIsSending}
            onBulkDelete={handleBulkDelete}
            isArchiveTab={true}
          />}

          <div className="requests-table-surface flex min-h-0 flex-1 flex-col overflow-hidden bg-card" onClickCapture={closePanelFromTable}>

            {emptyRegistry || <RequestsTable
              isPartial={!isComplete}
              requests={visibleRequests}
              isLoading={listLoading}
              selectedRequestIds={selectedRequestIds}
              toggleRequestSelection={toggleRequestSelection}
              toggleAllRequests={() => toggleAllRequests(visibleRequests)}
              onDeleteClick={handleDeleteClick}
              onEditClick={handleEditClick}
              onOpenRequest={handleEditClick}
              onDuplicateClick={handleDuplicateClick}
              onCreateProcurement={handleCreateProcurement}
              searchQuery={filters.searchQuery}
              activeRequestId={panelOpen ? selectedRequest?.id : null}
              onRequestOrderChange={handleRequestOrderChange}
              onClearSelection={() => setSelectedRequestIds(new Set())}
              groupByObject={isComplete && groupByObject}
              groupByProject={isComplete && groupByProject}
              groupByPhase={isComplete && groupByPhase}
              columnVisibility={columnVisibility}
            />}
          </div>
        </div>
      )}

      {activeTab === "favorites" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 [&>*:not(:last-child)]:flex-none">
          {favoriteRequests.length === 0 ? (
            <Card className="p-8 text-center">
              <Star className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
              <p className="text-muted-foreground font-medium">Нет избранных заявок</p>
              <p className="text-xs text-muted-foreground mt-1">
                Нажмите ⭐ в таблице заявок, чтобы добавить в избранное
              </p>
            </Card>
          ) : (
            <div className="requests-table-surface flex min-h-0 flex-1 flex-col overflow-hidden bg-card" onClickCapture={closePanelFromTable}>
              <RequestsTable
              isPartial={!isComplete}
                requests={favoriteRequests}
                isLoading={listLoading}
                selectedRequestIds={selectedRequestIds}
                toggleRequestSelection={toggleRequestSelection}
                toggleAllRequests={() => toggleAllRequests(favoriteRequests)}
              onDeleteClick={handleDeleteClick}
              onEditClick={handleEditClick}
              onOpenRequest={handleEditClick}
              onDuplicateClick={handleDuplicateClick}
              onCreateProcurement={handleCreateProcurement}
              searchQuery=""
              favoriteIds={favoriteIds}
              onToggleFavorite={toggleFavorite}
              activeRequestId={panelOpen ? selectedRequest?.id : null}
              onRequestOrderChange={handleRequestOrderChange}
              onClearSelection={() => setSelectedRequestIds(new Set())}
              groupByObject={isComplete && groupByObject}
              groupByProject={isComplete && groupByProject}
              groupByPhase={isComplete && groupByPhase}
              columnVisibility={columnVisibility}
            />
            </div>
          )}
        </div>
      )}

      {activeTab === "procurement" && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain">
          <div className="flex items-center gap-2 mb-2">
            <Button variant="outline" size="sm" onClick={() => setActiveTab("active")} className="gap-1.5">
              ← Назад к заявкам
            </Button>
          </div>
          <ProcurementList />
        </div>
      )}
        </div>

        {/* Колонка панели — таблица сжимается, а не перекрывается */}
        <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
          {panelInline && (
            <RequestSidePanel
              inline
              width={panelWidth}
              onWidthChange={setPanelWidth}
              request={selectedRequest as any}
              initialTab={panelInitialTab}
              qrEntry={selectedRequest?.id === qrRequestId}
              open={panelOpen}
              onClose={closePanel}
              onRequestPatch={patchSelectedRequest}
              onPrevious={() => selectAdjacentRequest(-1)}
              onNext={() => selectAdjacentRequest(1)}
              hasPrevious={selectedRequestIndex > 0}
              hasNext={selectedRequestIndex >= 0 && selectedRequestIndex < panelRequestOrder.length - 1}
              position={selectedRequestIndex >= 0 ? selectedRequestIndex + 1 : undefined}
              requestCount={panelRequestOrder.length}
            />
          )}
        </div>
      </div>

      {canCreate && (
        <CreateRequestDialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <span className="hidden" />
        </CreateRequestDialog>
      )}

      {duplicateInitialData && (
        <CreateRequestDialog
          open={duplicateDialogOpen}
          onOpenChange={(open) => {
            setDuplicateDialogOpen(open);
            if (!open) setDuplicateInitialData(null);
          }}
          initialData={duplicateInitialData}
        >
          <span className="hidden" />
        </CreateRequestDialog>
      )}

      {!panelInline && (
        <RequestSidePanel
          width={panelWidth}
          onWidthChange={setPanelWidth}
          request={selectedRequest as any}
          initialTab={panelInitialTab}
          qrEntry={selectedRequest?.id === qrRequestId}
          open={panelOpen}
          onClose={closePanel}
          onPrevious={() => selectAdjacentRequest(-1)}
          onNext={() => selectAdjacentRequest(1)}
          hasPrevious={selectedRequestIndex > 0}
          hasNext={selectedRequestIndex >= 0 && selectedRequestIndex < panelRequestOrder.length - 1}
          position={selectedRequestIndex >= 0 ? selectedRequestIndex + 1 : undefined}
          requestCount={panelRequestOrder.length}
        />
      )}



      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{requestToDelete ? `Переместить заявку «${requestToDelete.description}» в архив?` : "Переместить выбранные заявки в архив?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {requestToDelete
                ? "Заявка исчезнет из активного списка и будет доступна в архиве."
                : `Выбрано заявок: ${selectedRequestIds.size}. Заявки исчезнут из активного списка и будут доступны в архиве.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Переместить в архив
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Requests;
