import { RequestSupplyPanel } from "@/components/RequestSupplyPanel";
import { CLOSED_REQUEST_STATUSES } from "@/lib/requestStaleness";
import { ProcurementMailDialog } from "@/components/ProcurementMailDialog";
import { intelligenceRequestPath } from "@/lib/intelligenceRequests";
import { requestDocumentAccept, requestAttachmentPath } from "@/lib/requestAttachment";
import { Link, useNavigate } from "react-router-dom";
import { interceptRequestStatus, openRequestDeliveryReceipt, openRequestLogistics } from "@/lib/requestDeliveryReceipt";
import { hasShipmentArrived, useRequestShipments } from "@/hooks/useRequestShipments";
import { isPartiallyDelivered, RequestShipmentsTree, ShipmentsProgressChip } from "./RequestShipmentsTree";
import { sendRequestToAppleReminders } from "@/lib/appleReminders";
import { TrackCargoButton } from "./TrackCargoButton";
import { RecognizeWaybillButton } from "./RecognizeWaybillButton";
import { useOrgStatuses } from "@/hooks/useOrgStatuses";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { EquipmentSelectWithAdd } from "@/components/EquipmentSelectWithAdd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { X, Loader2, ArrowLeft, MoreVertical, PackageCheck, FileText, Download, ExternalLink, Paperclip, ChevronDown, Sparkles } from "lucide-react";
import { openStoredFile, downloadStoredFile } from "@/lib/storageUrl";
import { supabase } from "@/integrations/supabase/client";
import { Request } from "@/hooks/useRequests";
import { getStatusColor, getPriorityColor, PRIORITIES } from "@/hooks/useRequestsFilters";
import { useToast } from "@/hooks/use-toast";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { useRequestParticipants } from "@/hooks/useRequestParticipants";
import { formatPersonName } from "@/lib/personName";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { useUserRole } from "@/hooks/useUserRole";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToastAction } from "@/components/ui/toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PanelField, PanelFieldOption } from "./PanelField";
import { PanelItemsTable } from "./PanelItemsTable";
import { PanelDocuments, UploadTask, detectKind, validateFile } from "./PanelDocuments";
import { EditRequestDialog } from "@/components/EditRequestDialog";
import { LinkedPlannerTasks } from "@/components/request/LinkedPlannerTasks";
import { RequestWarehouseMovement } from "@/components/request/RequestWarehouseMovement";
import { ClaudeRequestAssistant } from "./ClaudeRequestAssistant";
import { RequestQrWorkflow } from "@/components/warehouse-qr/RequestQrWorkflow";
import { RequestQrButton } from '@/components/warehouse-qr/RequestQrButton';
import { RequestInlineField } from "./RequestInlineField";
import { parseManualPaymentPercent } from "@/lib/manualPaymentPercent";
import { RequestRoute } from "./RequestRoute";
import { getRequestObjectLabel } from "@/lib/requestCard";
import { getRequestFileUrls } from "@/lib/requestDocuments";
import { selectRequestInvoiceUrl } from "@/lib/requestInvoiceMax";
import { sendRequestInvoiceToMax } from "@/lib/sendRequestInvoiceToMax";
import { RequestDocumentDeleteButton } from "./RequestDocumentDeleteButton";
import { RequestInvoiceActions } from "./RequestInvoiceActions";
import { recognizeInvoiceFile } from "@/lib/recognizeInvoice";
import { buildInvoiceAutofill, invoiceAutofillMessage, mergeRecognizedItems, normalizeRecognizedItems } from "@/lib/invoiceAutofill";

interface RequestSidePanelProps {
  request: (Request & { object_name?: string | null }) | null;
  open: boolean;
  initialTab?: "overview" | "docs" | "tasks" | "movement";
  qrEntry?: boolean;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
  position?: number;
  requestCount?: number;
  /** Панель как колонка раскладки (широкий экран) вместо оверлея. */
  inline?: boolean;
  width?: number;
  onWidthChange?: (width: number) => void;
  /** Полноэкранный режим — состояние хранится снаружи (в адресной строке). */
  onRequestPatch?: (patch: Record<string, unknown>) => void;
}


const DEFAULT_PANEL_WIDTH = 560;
const MIN_PANEL_WIDTH = 360;
const MAX_PANEL_WIDTH = 720;
const VIEW_SECTIONS = [
  { id: "overview", label: "Обзор" },
  { id: "invoice", label: "Счёт и оплата" },
  { id: "logistics", label: "Логистика" },
  { id: "items", label: "Позиции" },
  { id: "docs", label: "Файлы" },
  { id: "tasks", label: "Задачи" },
  { id: "movement", label: "Движение" },
] as const;
type ViewSection = typeof VIEW_SECTIONS[number]["id"];

function RequestViewSection({ section, title, children, defaultOpen, onToggle }: {
  section?: ViewSection;
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  return (
    <details
      className="request-view-section"
      data-request-view-section={section}
      open={defaultOpen}
      onToggle={onToggle ? (event) => onToggle(event.currentTarget.open) : undefined}
    >
      <summary>
        {title}
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      </summary>
      <div className="request-view-section__content">{children}</div>
    </details>
  );
}

const money = (v: number) =>
  new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);

const dt = (v?: string | null) => (v ? format(new Date(v), "dd.MM.yy") : null);


export const RequestSidePanel = ({
  request: requestedRequest,
  open,
  initialTab = "overview",
  qrEntry = false,
  onClose,
  onPrevious,
  onNext,
  hasPrevious = false,
  hasNext = false,
  position,
  requestCount,
  inline = false,
  width,
  onWidthChange,
  onRequestPatch,
}: RequestSidePanelProps) => {
  const navigate = useNavigate();
  const [editingRequest, setEditingRequest] = useState<RequestSidePanelProps["request"]>(null);
  const [localRequestPatch, setLocalRequestPatch] = useState<Record<string, unknown>>({});
  const baseRequest = requestedRequest ?? editingRequest;
  const request = baseRequest ? { ...baseRequest, ...localRequestPatch } as NonNullable<RequestSidePanelProps["request"]> : null;
  const STATUSES = useOrgStatuses();
  const isPhone = useIsMobile();
  const { hasPermission: hasAiPermission } = useUserPermissions();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<ViewSection>(initialTab);
  const [positionsOpen, setPositionsOpen] = useState(false);
  const [movementRequestId, setMovementRequestId] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const viewScrollRef = useRef<HTMLDivElement>(null);
  const alignMovementAfterLoad = useRef(false);
  const goToSection = useCallback((section: ViewSection, behavior: ScrollBehavior = "smooth") => {
    const scroll = viewScrollRef.current;
    if (!scroll) return;
    setActiveSection(section);
    if (section === "items") setPositionsOpen(true);
    const target = scroll.querySelector<HTMLElement>(`[data-request-view-section="${section}"]`);
    alignMovementAfterLoad.current = section === "movement" && target instanceof HTMLDetailsElement && !target.open;
    if (target instanceof HTMLDetailsElement) target.open = true;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      const navHeight = scroll.querySelector<HTMLElement>(".request-view-nav")?.offsetHeight ?? 0;
      const top = target ? target.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop - navHeight - 12 : 0;
      scroll.scrollTo({ top: Math.max(0, top), behavior: smooth ? behavior : "auto" });
    });
  }, []);
  const onMovementReady = useCallback(() => {
    if (alignMovementAfterLoad.current) goToSection("movement", "auto");
  }, [goToSection]);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { currentOrgId } = useCurrentOrganization();
  const { canEdit } = useUserRole();
  const { data: applicantsDir = [] } = useRequestParticipants("applicant", currentOrgId);
  const { data: executorsDir = [] } = useRequestParticipants("executor", currentOrgId);
  const { data: transportCompanies = [] } = useQuery({
    queryKey: ["request-transport-companies", currentOrgId],
    enabled: !!currentOrgId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from("requests")
        .select("transport_company")
        .eq("organization_id", currentOrgId!)
        .not("transport_company", "is", null)
        .neq("transport_company", "")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return Array.from(new Set((data || []).map((row) => row.transport_company?.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ru"));
    },
  });
  const [savingField, setSavingField] = useState<string | null>(null);
  const [localWidth, setLocalWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [isRecognizingInvoice, setIsRecognizingInvoice] = useState(false);
  const [isSendingInvoiceToMax, setIsSendingInvoiceToMax] = useState(false);
  const [preserveInvoiceAmount, setPreserveInvoiceAmount] = useState(false);
  const [recognizedSupplier, setRecognizedSupplier] = useState<{ name: string; inn: string | null } | null>(null);
  const [activeEditor, setActiveEditor] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const panelWidth = width ?? localWidth;
  const readOnly = !canEdit;

  const exitEditMode = useCallback(
    (confirmIfDirty: boolean) => {
      if (confirmIfDirty && editDirty && !window.confirm("Отменить правку? Часть изменений уже сохранена.")) return;
      setEditMode(false);
      setEditDirty(false);
    },
    [editDirty]
  );



  const applyWidth = useCallback(
    (next: number) => {
      const value = Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, next));
      if (onWidthChange) onWidthChange(value);
      else setLocalWidth(value);
    },
    [onWidthChange]
  );
  const resizingRef = useRef(false);
  const invoiceInputRef = useRef<HTMLInputElement>(null);
  const invoiceAttachRef = useRef<HTMLInputElement>(null);


  const stopResize = useCallback(() => {
    if (!resizingRef.current) return;
    resizingRef.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!resizingRef.current) return;
      applyWidth(window.innerWidth - event.clientX);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopResize);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopResize);
      stopResize();
    };
  }, [applyWidth, stopResize]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || !panelRef.current?.contains(target)) return;
      const inField = !!target?.matches("input, textarea, select, [contenteditable='true']");
      if (editMode && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        setEditMode(false);
        setEditDirty(false);
        return;
      }
      if (inField) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (editMode) exitEditMode(true);
        else onClose();
      } else if (event.key === "ArrowUp" && hasPrevious) {
        event.preventDefault();
        onPrevious?.();
      } else if (event.key === "ArrowDown" && hasNext) {
        event.preventDefault();
        onNext?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editMode, exitEditMode, hasNext, hasPrevious, onClose, onNext, onPrevious, open]);



  useEffect(() => {
    setLocalRequestPatch({});
    setEditMode(false);
    setAssistantOpen(false);
    setEditDirty(false);
    setActiveEditor(null);
    setPositionsOpen(false);
    setMovementRequestId(null);
    setUploads([]);
    setRecognizedSupplier(null);
    setPreserveInvoiceAmount(false);
  }, [request?.id, open, initialTab]);

  useEffect(() => {
    if (open) goToSection(initialTab, "auto");
  }, [open, initialTab, request?.id, goToSection]);

  const applyLocalRequestPatch = useCallback((patch: Record<string, unknown>) => {
    setLocalRequestPatch((previous) => ({ ...previous, ...patch }));
    onRequestPatch?.(patch);
  }, [onRequestPatch]);

  /** Оптимистичное сохранение любого поля заявки + тост с «Отменить». */
  const saveField = useCallback(
    async (field: string, value: string | number | null, options?: { silent?: boolean }) => {
      if (!request) return;
      if (field === "status" && typeof value === "string" && value !== request.status && interceptRequestStatus(request.id, value)) return;
      const previous = (request as any)[field] ?? null;
      let next: any = value;
      if (field === "description" && typeof next === "string" && next) {
        next = next.charAt(0).toUpperCase() + next.slice(1);
      }
      if (next === "") next = null;

      if (next !== previous) setEditDirty(true);
      setSavingField(field);
      const updateData: Record<string, string | number | null> = { [field]: next };
      if (field === "payment_percent") {
        updateData.payment_status = Number(next) >= 100 ? "Оплачено" : Number(next) > 0 ? "Частично оплачено" : "Не оплачено";
      }
      applyLocalRequestPatch(updateData);

      queryClient.setQueriesData({ queryKey: ["requests"] }, (old: any) =>
        Array.isArray(old) ? old.map((r: any) => (r?.id === request.id ? { ...r, ...updateData } : r)) : old
      );

      try {
        const { error } = await supabase.from("requests").update(updateData).eq("id", request.id);
        if (error) throw error;
        if (field === "payment_percent" && Number(next) >= 50 && Number(next) !== Number(previous)) {
          openRequestLogistics({ requestId: request.id, percent: Number(next) });
        }
        if (!options?.silent) {
          toast({
            title: "Сохранено",
            duration: 5000,
            action: (
              <ToastAction altText="Отменить" onClick={() => saveField(field, previous, { silent: true })}>
                Отменить
              </ToastAction>
            ),
          });
        }
        queryClient.invalidateQueries({ queryKey: ["requests"] });
      } catch (e) {
        console.error("SidePanel save:", e);
        applyLocalRequestPatch({ [field]: previous });
        queryClient.setQueriesData({ queryKey: ["requests"] }, (old: any) =>
          Array.isArray(old) ? old.map((r: any) => (r?.id === request.id ? { ...r, [field]: previous } : r)) : old
        );
        toast({ title: "Не удалось сохранить", description: "Значение осталось прежним", variant: "destructive" });
      } finally {
        setSavingField(null);
      }
    },
    [applyLocalRequestPatch, queryClient, request, toast]
  );

  const { data: items } = useQuery({
    queryKey: ["request-items", request?.id],
    queryFn: async () => {
      const requestId = request?.id;
      if (!requestId) return [];
      const { data, error } = await supabase
        .from("request_items")
        .select("*")
        .eq("request_id", requestId)
        .order("created_at");
      if (error) throw error;
      return data || [];
    },
    enabled: !!request?.id && open,
  });

  const { data: objects } = useQuery({
    queryKey: ["panel-objects", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("request_objects")
        .select("id, name")
        .eq("organization_id", currentOrgId)
        .order("name");
      if (error) throw error;
      return data || [];
    },
    enabled: !!currentOrgId && open,
  });

  const { data: suppliers } = useQuery({
    queryKey: ["panel-suppliers", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("suppliers")
        .select("id, name, inn")
        .eq("organization_id", currentOrgId)
        .order("name");
      if (error) throw error;
      return data || [];
    },
    enabled: !!currentOrgId && open,
  });

  const photoUrls = useMemo(() => request ? getRequestFileUrls(request, "photo") : [], [request]);
  const documentUrls = useMemo(() => request ? getRequestFileUrls(request, "document") : [], [request]);

  /** Загрузка файлов: свой прогресс и своя ошибка у каждого файла. */
  const handleUpload = useCallback(
    async (files: File[], forcedKind?: "document") => {
      if (!request || readOnly) return;
      for (const file of files) {
        const id = `${file.name}-${Date.now()}-${Math.random()}`;
        const problem = validateFile(file);
        if (problem) {
          setUploads((u) => [...u, { id, name: file.name, progress: 0, error: problem }]);
          continue;
        }
        setUploads((u) => [...u, { id, name: file.name, progress: 5 }]);
        const kind = forcedKind ?? detectKind(file);
        const bucket = kind === "photo" ? "request-photos" : "request-documents";
        const column = kind === "photo" ? "photo_urls" : "document_urls";
        const path = requestAttachmentPath(request.id, file.name);
        const tick = setInterval(
          () => setUploads((u) => u.map((t) => (t.id === id && t.progress < 90 ? { ...t, progress: t.progress + 10 } : t))),
          200
        );
        try {
          const { error } = await supabase.storage.from(bucket).upload(path, file);
          if (error) throw error;
          const { data } = supabase.storage.from(bucket).getPublicUrl(path);
          const nextList = [...(kind === "photo" ? photoUrls : documentUrls), data.publicUrl];
          const { error: updateError } = await supabase
            .from("requests")
            .update({ [column]: nextList })
            .eq("id", request.id);
          if (updateError) throw updateError;
          applyLocalRequestPatch({ [column]: nextList });
          setUploads((u) => u.map((t) => (t.id === id ? { ...t, progress: 100 } : t)));
          setTimeout(() => setUploads((u) => u.filter((t) => t.id !== id)), 1200);
          queryClient.invalidateQueries({ queryKey: ["requests"] });
        } catch (e) {
          console.error("upload:", e);
          setUploads((u) =>
            u.map((t) => (t.id === id ? { ...t, error: "Файл не загрузился. Проверьте связь и попробуйте ещё раз." } : t))
          );
        } finally {
          clearInterval(tick);
        }
      }
      if (files.length) goToSection("docs");
    },
    [applyLocalRequestPatch, documentUrls, photoUrls, queryClient, readOnly, request]
  );

  const handleRecognizeInvoice = async (file: File) => {
    if (!request || readOnly || isRecognizingInvoice) return;
    let addedItems = 0;
    let fieldsSaved = false;
    setIsRecognizingInvoice(true);
    try {
      const data = await recognizeInvoiceFile(file, "all");
      const result = buildInvoiceAutofill(data, 1, suppliers || []);
      if (!result.filledFields.length && !result.items.length) {
        toast({ title: "Не удалось распознать", description: invoiceAutofillMessage(result, 0, 0) || "Данные не найдены", variant: "destructive" });
        return;
      }

      const { data: currentItems, error: itemsReadError } = await supabase
        .from("request_items")
        .select("article, name, quantity, unit, price")
        .eq("request_id", request.id);
      if (itemsReadError) throw itemsReadError;
      const existing = normalizeRecognizedItems(currentItems || []);
      const merged = mergeRecognizedItems(existing, result.items);
      const additions = merged.items.slice(existing.length);
      if (result.patch.amount != null) setPreserveInvoiceAmount(true);
      if (additions.length) {
        const { error } = await supabase.from("request_items").insert(additions.map((item) => ({
          request_id: request.id,
          organization_id: request.organization_id,
          article: item.article || null,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          price: item.price ?? 0,
        })));
        if (error) throw error;
        addedItems = additions.length;
      }

      if (Object.keys(result.patch).length) {
        const { error } = await supabase.from("requests").update(result.patch).eq("id", request.id);
        if (error) throw error;
        fieldsSaved = true;
        applyLocalRequestPatch(result.patch);
      }
      setRecognizedSupplier(result.contractorName && !result.matchedSupplier
        ? { name: result.contractorName, inn: result.contractorInn }
        : null);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["request-items", request.id] }),
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["request", request.id] }),
      ]);
      const alreadyAttached = documentUrls.some((url) => {
        try { return decodeURIComponent(url.split("/").pop() || "").replace(/^\d+-/, "") === file.name; }
        catch { return false; }
      });
      await handleUpload([...(alreadyAttached ? [] : [file]), ...(data.preparedFile ? [data.preparedFile] : [])], "document");
      toast({
        title: result.missing.length ? "Счёт распознан частично" : "Счёт распознан",
        description: [invoiceAutofillMessage(result, addedItems, result.items.length), data.preparationMessage].filter(Boolean).join(". "),
      });
    } catch (error) {
      const progress = [
        fieldsSaved ? "Реквизиты сохранены" : "",
        addedItems ? `Добавлено позиций: ${addedItems}` : "",
      ].filter(Boolean).join(". ");
      toast({
        title: fieldsSaved || addedItems ? "Счёт распознан частично" : "Ошибка распознавания",
        description: [progress, error instanceof Error ? error.message : "Не удалось обработать документ"].filter(Boolean).join(". "),
        variant: "destructive",
      });
    } finally {
      setIsRecognizingInvoice(false);
    }
  };

  const addRecognizedSupplier = async () => {
    if (!recognizedSupplier || !currentOrgId) return;
    const { error } = await supabase.from("suppliers").insert({
      organization_id: currentOrgId,
      name: recognizedSupplier.name,
      inn: recognizedSupplier.inn,
    });
    if (error) {
      toast({ title: "Не удалось добавить контрагента", description: error.message, variant: "destructive" });
      return;
    }
    setRecognizedSupplier(null);
    await queryClient.invalidateQueries({ queryKey: ["panel-suppliers", currentOrgId] });
    toast({ title: "Контрагент добавлен" });
  };

  const goods = request?.amount || 0;
  const extra = ((request as any)?.amount_2 || 0) + ((request as any)?.amount_3 || 0);
  const total = goods + extra;
  const paid = (request as any)?.payment_percent ?? request?.payment_percentage ?? 0;

  const applicantOptions: PanelFieldOption[] = useMemo(
    () => applicantsDir.map((p) => ({ value: p.name, label: p.label })),
    [applicantsDir]
  );
  const executorOptions: PanelFieldOption[] = useMemo(
    () => executorsDir.map((p) => ({ value: p.name, label: p.label })),
    [executorsDir]
  );
  const objectOptions: PanelFieldOption[] = useMemo(
    () => (objects || []).map((o: any) => ({ value: o.id, label: o.name })),
    [objects]
  );
  const supplierOptions: PanelFieldOption[] = useMemo(
    () => (suppliers || []).map((s: any) => ({ value: s.name, label: s.name })),
    [suppliers]
  );
  const movement = useMemo(() => {
    if (!request) return [] as { title: string; sub: string; done: boolean }[];
    const steps: { title: string; sub: string; done: boolean }[] = [
      {
        title: "Заявка создана",
        sub: `${dt(request.request_date) ?? "—"}${request.applicant ? ` • ${formatPersonName(request.applicant)}` : ""}`,
        done: true,
      },
    ];
    if (request.invoice_number) {
      steps.push({
        title: "Счёт получен и согласован",
        sub: `${dt((request as any).invoice_date || request.request_date) ?? "—"}${request.executor ? ` • ${formatPersonName(request.executor)}` : ""}`,
        done: true,
      });
    }
    if (request.shipment_date) {
      steps.push({
        title: "Передано перевозчику, в пути",
        sub: `${dt(request.shipment_date) ?? "—"}${request.delivery_date ? ` • ожидается ${dt(request.delivery_date)}` : ""}`,
        done: !request.delivery_date,
      });
    }
    if ((request as any).actual_arrival_date) {
      steps.push({
        title: "Приход подтверждён",
        sub: `${dt((request as any).actual_arrival_date) ?? "—"}${request.received_by ? ` • ${formatPersonName(request.received_by)}` : ""}`,
        done: true,
      });
    }
    return steps;
  }, [request]);

  const { data: requestShipments } = useRequestShipments(open ? request?.id : null);
  const shipmentProgress = {
    total: requestShipments?.length ?? 0,
    delivered: requestShipments?.filter(hasShipmentArrived).length ?? 0,
  };

  if (!request || (!open && !editorOpen)) return null;

  const asOverlay = !inline;

  const peopleBlock = (
    <div className="request-view-field-grid">
              <PanelField
              label="Объект"
              type="select"
              options={objectOptions}
              value={request.object_id}
              display={getRequestObjectLabel(request.object_id, objects?.find((object) => object.id === request.object_id)?.name || request.object_name)}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("object_id", v)}
            />
      {(/ремонт|восстановлен/i.test((request as any).object_name || "") || (request as any).equipment_id) && (
        <div className="request-view-equipment">
          <span className="request-view-field-label">Техника</span>
          <div className="min-w-0 flex-1">
            <EquipmentSelectWithAdd
              value={(request as any).equipment_id || ""}
              onChange={(v) => void saveField("equipment_id", v || null)}
              organizationId={currentOrgId ?? null}
              disabled={readOnly}
            />
          </div>
        </div>
      )}
              <PanelField
              label="Заявитель"
              type="select"
              options={applicantOptions}
              value={request.applicant}
              display={formatPersonName(request.applicant)}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("applicant", v)}
            />
              <PanelField
              label="Исполнитель"
              type="select"
              options={executorOptions}
              value={request.executor}
              display={formatPersonName(request.executor)}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("executor", v)}
            />
    </div>
  );
  const logisticsBlock = (
    <div className="request-view-field-grid">
              {!readOnly && (
                <div className="col-span-full flex justify-end">
                  <RecognizeWaybillButton
                    onRecognized={async (d) => {
                      if (d.transport_company) await saveField("transport_company", d.transport_company, { silent: true });
                      if (d.waybill_number) await saveField("waybill_number", d.waybill_number, { silent: true });
                      if (d.shipment_date) await saveField("shipment_date", d.shipment_date, { silent: true });
                      if (d.delivery_date) await saveField("delivery_date", d.delivery_date, { silent: true });
                    }}
                  />
                </div>
              )}
              <RequestInlineField
                label="Транспортная компания"
                type="combobox"
                options={transportCompanies.map((name) => ({ value: name, label: name }))}
                value={request.transport_company}
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "carrier" : null)}
                onSave={(v) => saveField("transport_company", v)}
              />
              <PanelField
              label="№ ТТН"
              type="text"
              value={request.waybill_number}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("waybill_number", v)}
              copyable
              copyLabel="Номер ТТН скопирован"
              extraAction={<TrackCargoButton carrier={request.transport_company} ttn={request.waybill_number} />}
            />
              <RequestInlineField
                label="Дата отгрузки"
                type="date"
                value={request.shipment_date}
                display={dt(request.shipment_date) || "—"}
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "shipment" : null)}
                onSave={(v) => saveField("shipment_date", v)}
              />
              <RequestInlineField
                label="Дата доставки"
                type="date"
                value={request.delivery_date}
                display={dt(request.delivery_date) || "—"}
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "delivery" : null)}
                onSave={(v) => saveField("delivery_date", v)}
              />
              {(request.actual_arrival_date || (request.planned_delivery_date && request.planned_delivery_date !== request.delivery_date)) && <RequestInlineField
                label={request.actual_arrival_date ? "Приход (факт)" : "Приход (план)"}
                type="date"
                value={request.actual_arrival_date || request.delivery_date}
                display={dt(request.actual_arrival_date || request.planned_delivery_date || request.delivery_date) || "—"}
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "route-date" : null)}
                onSave={(value) => saveField(request.actual_arrival_date ? "actual_arrival_date" : "delivery_date", value)}
              />}
    </div>
  );
  const invoiceNumberField = (
    <div className="request-view-field-grid request-view-invoice-details">
              <PanelField
              label="№ счёта"
              type="text"
              value={request.invoice_number}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("invoice_number", v)}
            />
              <PanelField
              label="Контрагент"
              align="end"
              type="select"
              options={supplierOptions}
              value={request.contractor}
              readOnly={readOnly}
              alwaysEdit={editMode}
              onSave={(v) => saveField("contractor", v)}
              extraAction={recognizedSupplier && !readOnly ? (
                <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 px-2 text-xs" onClick={() => void addRecognizedSupplier()}>
                  В справочник
                </Button>
              ) : undefined}
            />
    </div>
  );
  const docFileName = (url: string) => {
    try {
      return decodeURIComponent(url.split("/").pop() || "Документ").replace(/^\d+-/, "");
    } catch {
      return "Документ";
    }
  };
  // В карточке и редакторе выбран один и тот же сохранённый файл счёта.
  const mainInvoiceDoc = selectRequestInvoiceUrl(documentUrls);
  const displayInvoiceName = mainInvoiceDoc ? docFileName(mainInvoiceDoc) : "Счёт";
  const sendInvoiceToMax = async (url: string) => {
    if (isSendingInvoiceToMax) return;
    setIsSendingInvoiceToMax(true);
    try {
      await sendRequestInvoiceToMax({
        id: request.id,
        organization_id: request.organization_id || "",
        description: request.description || "Заявка",
      }, url, docFileName(url));
      toast({ title: "Счёт отправлен в MAX", description: request.description || "Заявка" });
    } catch (error) {
      toast({
        title: "Не удалось отправить счёт в MAX",
        description: error instanceof Error ? error.message : "Попробуйте ещё раз",
        variant: "destructive",
      });
    } finally {
      setIsSendingInvoiceToMax(false);
    }
  };
  const sendRequestToMax = async () => {
    try {
      const { data: textData, error: textError } = await supabase.rpc("build_request_message_by_id", { _request_id: request.id });
      if (textError) throw textError;
      const { data, error } = await supabase.functions.invoke("max-direct-send", {
        body: { chat_id: "-75086506652357", text: String(textData || ""), organization_id: request.organization_id, mode: "auto", request_id: request.id, document_url: mainInvoiceDoc || undefined, file_name: mainInvoiceDoc ? docFileName(mainInvoiceDoc) : undefined },
      });
      if (error || !(data?.ok || data?.delivered)) throw error || new Error("not delivered");
      toast({ title: "Отправлено в Макс", description: "Заявка повторно отправлена в группу поставок" });
    } catch {
      toast({ title: "Ошибка отправки", description: "Не удалось отправить заявку в Макс", variant: "destructive" });
    }
  };
  const invoiceBlock = (
    <div className="request-view-invoice">
      <div className="request-view-field-label">Файл счёта</div>
      {mainInvoiceDoc ? (
        <div className="request-view-invoice__card">
          <div className="request-view-invoice__file">
            <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
            <span title={displayInvoiceName}>{displayInvoiceName}</span>
          </div>
          <div className="request-view-invoice__actions">
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-2 text-[13px]"
              onClick={() => void openStoredFile(mainInvoiceDoc)}
            >
              <ExternalLink className="mr-1 h-3.5 w-3.5" />
              Открыть
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-2 text-[13px]"
              onClick={() => void downloadStoredFile(mainInvoiceDoc, displayInvoiceName)}
            >
              <Download className="mr-1 h-3.5 w-3.5" />
              Скачать
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-9 px-2 text-[13px]" disabled={isSendingInvoiceToMax} onClick={() => void sendInvoiceToMax(mainInvoiceDoc)}>
              {isSendingInvoiceToMax && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              {isSendingInvoiceToMax ? "Отправка…" : "Отправить в MAX"}
            </Button>
            <RequestDocumentDeleteButton
              request={request}
              url={mainInvoiceDoc}
              readOnly={readOnly}
              onDeleted={applyLocalRequestPatch}
              className="border border-destructive/40"
            />
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm text-muted-foreground">Файл счёта не прикреплён</span>
          {!readOnly && (
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-2 text-[13px]"
              onClick={() => invoiceAttachRef.current?.click()}
            >
              <Paperclip className="mr-1 h-3.5 w-3.5" />
              Прикрепить
            </Button>
          )}
        </div>
      )}
      <input
        ref={invoiceAttachRef}
        type="file"
        accept={requestDocumentAccept}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length) void handleUpload(files);
        }}
      />
    </div>
  );
  const totalsBlock = (
    <div className="request-view-totals">
            <div className="request-view-amounts">
              <PanelField
                label="Товар"
                type="number"
                value={goods}
                display={<span className="font-numeric">{money(goods)} ₽</span>}
                readOnly={readOnly}
                alwaysEdit={editMode}
                onSave={(v) => saveField("amount", Number(v.replace(",", ".")) || 0)}
              />
              <PanelField
                label="Доставка"
                type="number"
                value={(request as any).amount_2 || 0}
                display={<span className="font-numeric">{money(extra)} ₽</span>}
                readOnly={readOnly}
                alwaysEdit={editMode}
                onSave={(v) => saveField("amount_2", Number(v.replace(",", ".")) || 0)}
              />
              <div className="request-view-total">
                <span className="text-[0.8125rem] text-muted-foreground">Всего</span>
                <span className="font-numeric text-[1.375rem] font-semibold tracking-tight">{money(total)} ₽</span>
              </div>
            </div>
            {/* Оплата — отдельной строкой под блоком сумм */}
            <div className="request-view-payment">
              <RequestInlineField
                label="Предоплата по счёту, %"
                type="number"
                value={request?.payment_percentage ?? 0}
                display={<span className="font-numeric">{request?.payment_percentage ?? 0} %</span>}
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "prepayment" : null)}
                onSave={(value) => {
                  const percent = parseManualPaymentPercent(value);
                  if (percent === null) {
                    toast({ title: "Укажите целый процент от 0 до 100", variant: "destructive" });
                    throw new Error("Invalid prepayment percentage");
                  }
                  return saveField("payment_percentage", percent);
                }}
              />
              <RequestInlineField
                label="Факт оплаты, %"
                type="number"
                value={paid}
                display={
                  <span className={cn("font-numeric text-[0.9375rem] font-semibold", paid >= 100 ? "text-success" : paid > 0 ? "text-warning" : "text-destructive")}>
                    {paid} % — {paid >= 100 ? "оплачено полностью" : paid > 0 ? "оплачено частично" : "не оплачено"}
                  </span>
                }
                readOnly={readOnly}
                onEditingChange={(editing) => setActiveEditor(editing ? "payment" : null)}
                onSave={(v) => saveField("payment_percent", Math.min(100, Math.max(0, Number(v.replace(",", ".")) || 0)))}
              />
              {!readOnly && paid < 100 && (
                <div className="request-view-payment__actions">
                  {paid <= 0 && <>
                    <Button type="button" size="sm" variant="default" className="h-8 bg-primary px-3 text-sm text-primary-foreground hover:bg-primary/90" onClick={() => void saveField("payment_percent", 50)}>
                      Оплачено 50%
                    </Button>
                    <Button type="button" size="sm" variant="default" className="h-8 bg-success px-3 text-sm text-success-foreground hover:bg-success/90" onClick={() => void saveField("payment_percent", 100)}>
                      Оплачено 100%
                    </Button>
                  </>}
                  {paid > 0 && paid < 100 && <Button type="button" size="sm" variant="default" className="h-8 bg-success px-3 text-sm text-success-foreground hover:bg-success/90" onClick={() => void saveField("payment_percent", 100)}>
                    Доплата 50%
                  </Button>}
                </div>
              )}
            </div>
    </div>
  );

  const movementBlock = (
    <>
            <div className="border-t border-border pt-3">
              <h3 className="mb-2 text-sm font-semibold text-foreground">Доставка по заявке</h3>

              <div className="space-y-2.5">
                {movement.map((m, i) => (
                  <div key={i} className="flex gap-2">
                    <span
                      className={cn(
                        "mt-[3px] h-2 w-2 shrink-0 rounded-full border",
                        m.done && i === movement.length - 1 ? "border-primary bg-primary" : "border-border bg-card"
                      )}
                    />
                    <div className="min-w-0">
                      <div className="text-sm leading-5">{m.title}</div>
                      <div className="font-numeric text-xs leading-4 text-muted-foreground">{m.sub}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
    </>
  );
  const linkedTasksBlock = (
    <LinkedPlannerTasks
      requestId={request.id}
      organizationId={currentOrgId || request.organization_id}
      requestTitle={request.description ?? undefined}
      objectId={request.object_id ?? null}
      expectedDate={request.delivery_date ?? null}
    />
  );
  const itemsBlock = (
          <PanelItemsTable
            requestId={request.id}
            organizationId={currentOrgId}
            items={(items || []) as any}
            readOnly={readOnly}
            onRecognizeInvoice={readOnly ? undefined : () => invoiceInputRef.current?.click()}
            recognizing={isRecognizingInvoice}
            onTotalChange={(itemsTotal) => {
              if (!readOnly && !preserveInvoiceAmount && itemsTotal > 0 && Math.abs(itemsTotal - goods) > 0.009) {
                void saveField("amount", itemsTotal, { silent: true });
              }
            }}
          />
  );
  const docsBlock = (
          <PanelDocuments
            request={request}
            requestId={request.id}
            requestNumber={request.request_number}
            photoUrls={photoUrls}
            documentUrls={documentUrls}
            documentDisplayName={`${(request.description || "Заявка").replace(/[\\/:*?"<>|\r\n\t]/g, "").replace(/\s+/g, " ").trim() || "Заявка"}-ZRS.pdf`}
            readOnly={readOnly}
            uploads={uploads}
            onUpload={handleUpload}
            onDeleted={applyLocalRequestPatch}
          />
  );
  const containerClass = "request-view-width";

  const sectionContent = (
    <div className={cn("request-view-sections", containerClass)} key={request.id}>
      <RequestViewSection section="invoice" title="Счёт и оплата" defaultOpen={!isPhone}>
        {invoiceNumberField}
        <RequestInvoiceActions request={request} readOnly={readOnly} onUpdated={applyLocalRequestPatch} />
        {totalsBlock}
        {invoiceBlock}
      </RequestViewSection>
      <RequestViewSection
        section="logistics"
        title={isPhone && shipmentProgress.total > 0 ? `Логистика · ${shipmentProgress.total}` : "Логистика"}
        defaultOpen={!isPhone}
      >
        {isPhone && shipmentProgress.total > 0 && (
          <RequestShipmentsTree request={request} embedded readOnly={readOnly} />
        )}
        {logisticsBlock}
      </RequestViewSection>
      <RequestViewSection title="Объект и ответственные">
        {peopleBlock}
      </RequestViewSection>
      <RequestViewSection section="items" title={`Позиции · ${items?.length || 0}`} onToggle={setPositionsOpen}>
        {positionsOpen && itemsBlock}
      </RequestViewSection>
      {open && request.organization_id && request.organization_id === currentOrgId &&
        !CLOSED_REQUEST_STATUSES.includes(request.status.trim()) && (
          <RequestSupplyPanel
            key={request.id}
            requestId={request.id}
            organizationId={request.organization_id}
            defaultOpen
            readOnly={readOnly}
          />
        )}
      <RequestViewSection section="docs" title="Файлы и документы">
        {docsBlock}
      </RequestViewSection>
      <RequestViewSection section="tasks" title="Задачи по заявке">
        {linkedTasksBlock}
      </RequestViewSection>
      <RequestViewSection section="movement" title="Движение" onToggle={expanded => {
        if (!expanded) alignMovementAfterLoad.current = false;
        setMovementRequestId(expanded ? request.id : null);
      }}>
        <RequestWarehouseMovement
          requestId={request.id}
          organizationId={request.organization_id}
          enabled={movementRequestId === request.id && open}
          onReady={onMovementReady}
        />
        {movementBlock}
      </RequestViewSection>
    </div>
  );

  const content = (
    <aside ref={panelRef} tabIndex={-1}
      className={cn(
        "request-side-panel request-view requests-registry mobile-brand flex min-h-0 flex-col border-l border-border bg-card",
        assistantOpen && "max-sm:!fixed max-sm:!inset-0 max-sm:!z-[220] max-sm:!h-[100dvh] max-sm:!w-screen",
        dragActive && "ring-2 ring-inset ring-primary",
        asOverlay
          ? "fixed inset-y-0 right-0 z-50 h-[100dvh] max-w-[100vw] max-md:!w-screen max-md:!inset-x-0 max-md:border-l-0 overflow-hidden shadow-panel motion-reduce:animate-none"
          : "h-full w-full overflow-hidden"
      )}
      style={
        asOverlay
          ? {
              width: `min(${panelWidth}px, 92vw)`,
              transition: "width var(--dur) var(--ease), transform 300ms var(--ease)",
              animation: "slide-in-right var(--dur) var(--ease)",
            }
          : { transition: "transform 300ms var(--ease)" }
      }

      aria-label="Карточка заявки"
      onDragOver={(e) => {
        if (readOnly) return;
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragActive(false);
      }}
      onDrop={(e) => {
        if (readOnly) return;
        e.preventDefault();
        setDragActive(false);
        handleUpload(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        ref={invoiceInputRef}
        type="file"
        hidden
        accept=".pdf,.xlsx,.xls,.csv,.ods,image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleRecognizeInvoice(file);
        }}
      />
      {!isPhone && (

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Изменить ширину панели"
          className="absolute inset-y-0 left-0 z-10 w-1.5 -translate-x-1/2 cursor-col-resize hover:bg-primary/20"
          onMouseDown={(event) => {
            event.preventDefault();
            resizingRef.current = true;
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
          }}
        />
      )}

      {assistantOpen ? (
        <div className="min-h-0 flex-1">
          <ClaudeRequestAssistant key={request.id} requestId={request.id} organizationId={request.organization_id}
            documentUrls={[...documentUrls, ...photoUrls]} onBack={() => setAssistantOpen(false)} />
        </div>
      ) : <>
        <div
          className="request-view-scroll"
          ref={viewScrollRef}
          onWheel={() => { alignMovementAfterLoad.current = false; }}
          onTouchMove={() => { alignMovementAfterLoad.current = false; }}
        >
          <header className={cn("request-view-header", containerClass)}>
            <div className="request-view-heading">
              {isPhone && (
                <Button type="button" variant="ghost" size="sm" className="request-view-back" onClick={onClose}>
                  <ArrowLeft className="h-4 w-4" />Назад
                </Button>
              )}
              <div className="request-view-title-group">
                <RequestInlineField
                  label="Название заявки"
                  type="textarea"
                  hideLabel
                  value={request.description}
                  display={<span className="request-side-panel__title">{request.description || "Заявка"}</span>}
                  readOnly={readOnly}
                  onEditingChange={(editing) => setActiveEditor(editing ? "description" : null)}
                  onSave={(value) => saveField("description", value.trim())}
                />
              </div>
              {hasAiPermission("ai.use") && <Button type="button" size="sm" variant="outline" onClick={() => setAssistantOpen(true)}>
                <Sparkles className="h-4 w-4" />AI-помощник
              </Button>}
              {hasAiPermission("ai.use") && <Button type="button" size="sm" variant="outline"
                onClick={() => navigate(intelligenceRequestPath([request.id]))}>
                <Sparkles className="h-4 w-4" />Отработать заявку с AI
              </Button>}
              {request.organization_id&&hasAiPermission("crm.requests")&&hasAiPermission("erp.suppliers")&&<>
                <ProcurementMailDialog organizationId={request.organization_id} requestIds={[request.id]} kind="quote"/>
                <ProcurementMailDialog organizationId={request.organization_id} requestIds={[request.id]} kind="invoice"/>
              </>}
              {request.request_date && <p className="request-view-created">Создана {dt(request.request_date)}</p>}
              {!isPhone && (
                <div className="request-view-toolbar" aria-label="Действия с заявкой">
                  <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Закрыть">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span><span className="text-muted-foreground">Исполнитель:</span> {request.executor ? formatPersonName(request.executor) : "Не назначен"}</span>
              {request.delivery_date && <span><span className="text-muted-foreground">Приход:</span> {dt(request.delivery_date)}</span>}
              {request.status !== "Доставлено" && (
                <Button type="button" size="sm" variant="outline" onClick={() => goToSection(
                  request.status === "В пути" || request.shipment_date ? "logistics" : "invoice"
                )}>
                  {request.status === "В пути" || request.shipment_date ? "Открыть логистику" : "Открыть счёт и оплату"}
                </Button>
              )}
            </div>
            <RequestRoute request={request} />

            <div className="request-view-field-grid request-view-meta">
              <RequestInlineField
                label="Статус"
                type="select"
                value={request.status}
                options={STATUSES.map((value) => ({ value, label: value }))}
                display={
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="request-card-status"><i aria-hidden="true" style={{ backgroundColor: getStatusColor(request.status) }} />{request.status}</span>
                    {isPartiallyDelivered(shipmentProgress) && <ShipmentsProgressChip {...shipmentProgress} />}
                  </span>
                }
                saveOnChange
                readOnly={readOnly || (!!activeEditor && activeEditor !== "status")}
                onEditingChange={(editing) => setActiveEditor((current) => editing ? "status" : current === "status" ? null : current)}
                onSave={(value) => saveField("status", value)}
              />
              <RequestInlineField
                label="Приоритет"
                className="request-view-priority"
                type="select"
                value={request.priority || "Планово"}
                options={PRIORITIES.map((value) => ({ value, label: value }))}
                display={<span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2 shrink-0 rotate-45 rounded-[1px]" style={{ backgroundColor: getPriorityColor(request.priority || "Планово") }} />{request.priority || "Планово"}</span>}
                saveOnChange
                readOnly={readOnly || (!!activeEditor && activeEditor !== "priority")}
                onEditingChange={(editing) => setActiveEditor((current) => editing ? "priority" : current === "priority" ? null : current)}
                onSave={(value) => saveField("priority", value)}
              />
            </div>

            <div className="request-view-quick-actions">
              <RequestQrWorkflow key={request.id} request={request} qrEntry={qrEntry} receiptOpenSignal={0} />
              {savingField && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" role="status" aria-label="Сохранение" />}
              <div className="ms-auto min-w-0">
                <RequestQrButton key={`qr-${request.id}`} request={request} />
              </div>
            </div>

            <RequestInlineField
              label="Комментарий"
              type="textarea"
              value={request.comments}
              className="request-view-comment"
              display={<span className="whitespace-pre-wrap">{request.comments || "—"}</span>}
              readOnly={readOnly}
              onEditingChange={(editing) => setActiveEditor(editing ? "comments" : null)}
              onSave={(value) => saveField("comments", value)}
            />
          </header>

          <nav className={cn("request-view-nav", containerClass)} aria-label="Разделы заявки">
            {VIEW_SECTIONS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className="request-view-nav__item"
                aria-current={activeSection === id ? "location" : undefined}
                onClick={() => goToSection(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          {sectionContent}
        </div>



      {/* Footer */}
      <div className="request-side-panel__footer flex-none border-t border-border bg-card">
        <div className={cn("request-view-footer-actions", containerClass)}>
        {editMode ? (
          <>
            <Button
              size="sm"
              className="h-9 gap-1 bg-primary px-3 text-sm text-primary-foreground hover:bg-primary/90"
              onClick={() => {
                (document.activeElement as HTMLElement | null)?.blur();
                setEditMode(false);
                setEditDirty(false);
              }}
            >
              Сохранить
            </Button>
            <Button size="sm" variant="outline" className="h-9 px-3 text-sm" onClick={() => exitEditMode(true)}>
              Отмена
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            className="h-9 gap-1 bg-primary px-3 text-sm text-primary-foreground hover:bg-primary/90"
            disabled={readOnly}
            onClick={(event) => {
              event.currentTarget.blur();
              setEditMode(false);
              setEditDirty(false);
              setEditingRequest(request);
              setEditorOpen(true);
              onClose();
            }}
          >
            Редактировать
          </Button>
        )}
        <Button asChild size="sm" variant="ghost" className="h-9 gap-1 px-3 text-sm">
          <Link to={`/requests/${request.id}`}>Полная карточка</Link>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-1 px-3 text-sm"
          disabled={readOnly || request.status === "Доставлено"}
          onClick={() => {
            openRequestDeliveryReceipt(request.id);
          }}
        >
          <PackageCheck className="h-3.5 w-3.5" />
          Отметить приход
        </Button>


        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="ml-auto h-8 w-8" aria-label="Ещё">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[130]">
            <DropdownMenuItem onClick={() => window.open(`/requests/${request.id}`, "_blank")}>
              Открыть в новой вкладке
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                navigator.clipboard.writeText(`${window.location.origin}/requests/${request.id}`);
                toast({ title: "Ссылка скопирована" });
              }}
            >
              Скопировать ссылку
            </DropdownMenuItem>
            <DropdownMenuItem disabled={readOnly} onClick={() => goToSection("docs")}>
              Добавить файлы
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => sendRequestToAppleReminders(request as any)}>
              В Напоминания Apple
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void sendRequestToMax()}>
              Повторно отправить в Макс
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>
      </>}
    </aside>
  );

  const panelBody = open ? content : null;

  return (
    <>
      {asOverlay ? createPortal(panelBody, document.body) : panelBody}
      <EditRequestDialog
        request={request as any}
        open={editorOpen}
        onReturnFocus={() => {
          const target = document.getElementById(`request-open-${request.id}`) ?? document.getElementById("requests-registry-search");
          target?.focus({ preventScroll: true });
        }}
        onOpenChange={(o) => {
          setEditorOpen(o);
          if (!o) {
            queryClient.invalidateQueries({ queryKey: ["requests"] });
            queryClient.invalidateQueries({ queryKey: ["request", request.id] });
            setEditingRequest(null);
          }
        }}
      />

    </>
  );
};
