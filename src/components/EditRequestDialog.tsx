import { RequestOffersSection } from "./create-request/RequestOffersSection";
import { isOfferStatus, offerRecords, uploadOfferFiles, type RequestOffer } from "@/lib/requestOffers";
import { requestDocumentAccept, requestAttachmentPath } from "@/lib/requestAttachment";
import { reportError } from "@/lib/errorReporter";
import { interceptRequestStatus, openRequestLogistics, requiresLogistics, type RequestWorkflowPatch } from "@/lib/requestDeliveryReceipt";
import { useState, useRef, useEffect, useMemo, useCallback, useId } from "react";
import { useForm, type SubmitErrorHandler } from "react-hook-form";
import { focusRequestError, revealRequestErrors, validateAccountingInvoice, validateRequiredZrsFields } from "./create-request/requiredZrsFields";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQuery } from "@tanstack/react-query";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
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
import { Form } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { 
  Loader2, 
  Trash2,
  Paperclip, 
  Save,
  Check,
  AlertTriangle,
  RefreshCw,
  X,
  Clock,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Request } from "@/hooks/useRequests";
import { getRequestFileUrls } from "@/lib/requestDocuments";
import { selectRequestInvoiceUrl } from "@/lib/requestInvoiceMax";
import { useUserRole } from "@/hooks/useUserRole";
import { notifyTelegram } from "@/lib/telegram";
import { useEditRequestDraft } from "@/hooks/useEditRequestDraft";
import { useContractorSuggestions } from "@/hooks/useContractorSuggestions";
import { cn } from "@/lib/utils";

// Section components (shared with CreateRequestDialog)
import { ContextSection, RequestJustification } from "./create-request/ContextSection";
import { CoreParamsSection } from "./create-request/CoreParamsSection";
import { StatusResponsiblesSection } from "./create-request/StatusResponsiblesSection";
import { LogisticsSection } from "./create-request/LogisticsSection";
import { FinanceSection } from "./create-request/FinanceSection";
import { AdditionalSection } from "./create-request/AdditionalSection";

import { RequestItemsSection, type RequestItem } from "./create-request/RequestItemsSection";
import { MultiFileDropZone } from "@/components/MultiFileDropZone";
import { FormSectionCard } from "./create-request/FormSectionCard";
import { RequestFormNav } from "./create-request/RequestFormNav";

const requestSchema = z.object({
  ai_intake_used:z.boolean().optional(),
  request_date: z.string()
    .min(1, "Дата заявки обязательна")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Неверный формат даты"),
  applicant_justification: z.string().trim().max(2000, "До 2000 символов"),
  justification_not_required: z.boolean().optional(),
  description: z.string()
    .trim()
    .min(3, "Описание должно содержать минимум 3 символа")
    .max(500, "Описание не должно превышать 500 символов"),
  status: z.string()
    .min(1, "Выберите статус"),
  priority: z.string()
    .min(1, "Выберите приоритет"),
  applicant: z.string()
    .trim()
    .min(1, "Укажите заявителя")
    .max(200, "Максимум 200 символов"),
  executor: z.string()
    .trim()
    .max(200, "Максимум 200 символов")
    .optional(),
  object_id: z.string().optional(),
  parent_request_id: z.string().optional(),
  estimated_delivery_days: z.number()
    .min(0, "Не может быть отрицательным")
    .optional()
    .nullable(),
  order_days: z.number()
    .int("Укажите целое число дней")
    .min(0, "Не может быть отрицательным")
    .optional()
    .nullable(),
  availability_delivery_time: z.string()
    .max(200, "Максимум 200 символов")
    .optional(),
  contractor: z.string()
    .trim()
    .max(200, "Название контрагента не должно превышать 200 символов")
    .optional(),
  invoice_number: z.string()
    .trim()
    .max(100, "Номер счета не должен превышать 100 символов")
    .optional(),
  amount: z.number()
    .min(0, "Сумма не может быть отрицательной")
    .nullable()
    .optional(),
  invoice_number_2: z.string().trim().max(100).optional().nullable(),
  amount_2: z.number().min(0).nullable().optional(),
  invoice_number_3: z.string().trim().max(100).optional().nullable(),
  amount_3: z.number().min(0).nullable().optional(),
  payment_percentage: z.number().min(0).max(100).nullable().optional(),
  payment_percent: z.number().min(0).max(100).nullable().optional(),
  payment_status: z.string().optional(),
  shipment_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Неверный формат даты")
    .optional()
    .or(z.literal("")),
  delivery_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Неверный формат даты")
    .optional()
    .or(z.literal("")),
  transport_company: z.string()
    .trim()
    .max(200, "Название ТК не должно превышать 200 символов")
    .optional(),
  waybill_number: z.string()
    .trim()
    .max(100, "Номер ТТН не должен превышать 100 символов")
    .optional(),
  comments: z.string()
    .trim()
    .max(1000, "Комментарий не должен превышать 1000 символов")
    .optional(),
  product_id: z.string().optional(),
  warehouse_id: z.string().optional(),
  quantity: z.number().min(1, "Минимум 1").nullable().optional(),
  unit: z.string().optional(),
  operation_type: z.string().optional(),
  planned_delivery_date: z.string().optional().or(z.literal("")),
  reserve_on_warehouse: z.boolean().optional(),
  equipment_id: z.string().optional(),
});

type RequestFormData = z.infer<typeof requestSchema>;

interface EditRequestDialogProps {
  onReturnFocus?: () => void;
  request: Request | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export const EditRequestDialog = ({ request, open, onOpenChange, onReturnFocus }: EditRequestDialogProps) => {
  const isMobile = useIsMobile();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showCloseConfirmDialog, setShowCloseConfirmDialog] = useState(false);
  const [showConflictDialog, setShowConflictDialog] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [recognizingOffers, setRecognizingOffers] = useState(false);
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [requestItems, setRequestItems] = useState<RequestItem[]>([]);
  const [existingPhotoUrls, setExistingPhotoUrls] = useState<string[]>([]);
  const [existingDocumentUrls, setExistingDocumentUrls] = useState<string[]>([]);
  const [serverSaveState, setServerSaveState] = useState<SaveState>('idle');
  const [serverUpdatedAt, setServerUpdatedAt] = useState<string | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { canEdit, isViewer } = useUserRole();
  const { recentContractors, recentTransportCompanies } = useContractorSuggestions();
  const formId = useId();

  const addDocumentFile = (file: File) => {
    setDocumentFiles((current) => current.some((item) =>
      item.name === file.name && item.size === file.size && item.lastModified === file.lastModified
    ) ? current : [...current, file]);
  };
  
  const serverSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictCheckIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastServerSaveRef = useRef<string>("");

  // Fetch participants
  const { data: participants } = useQuery({
    queryKey: ["request-participants", request?.organization_id],
    queryFn: async () => {
      if (!request?.organization_id) return [];
      const { data, error } = await supabase
        .from("request_participants")
        .select("*")
        .eq("organization_id", request.organization_id)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.organization_id && open,
  });

  const applicants = participants?.filter((p) => p.participant_type === "applicant") || [];
  const executors = participants?.filter((p) => p.participant_type === "executor") || [];

  // Fetch suppliers
  const { data: suppliers } = useQuery({
    queryKey: ["suppliers", request?.organization_id],
    queryFn: async () => {
      if (!request?.organization_id) return [];
      const { data, error } = await supabase
        .from("suppliers")
        .select("id, name, inn")
        .eq("organization_id", request.organization_id)
        .eq("status", "Активный")
        .order("name");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.organization_id && open,
  });

  // Fetch statuses
  const { data: statusesData } = useQuery({
    queryKey: ["request-statuses", request?.organization_id],
    queryFn: async () => {
      if (!request?.organization_id) return [];
      const { data, error } = await supabase
        .from("request_statuses")
        .select("*")
        .eq("organization_id", request.organization_id)
        .order("order");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.organization_id && open,
  });

  // Fetch priorities
  const { data: prioritiesData } = useQuery({
    queryKey: ["request-priorities", request?.organization_id],
    queryFn: async () => {
      if (!request?.organization_id) return [];
      const { data, error } = await supabase
        .from("request_priorities")
        .select("*")
        .eq("organization_id", request.organization_id)
        .order("order");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.organization_id && open,
  });

  // Fetch request items
  const { data: requestItemsData } = useQuery({
    queryKey: ["request-items", request?.id],
    queryFn: async () => {
      if (!request?.id) return [];
      const { data, error } = await supabase
        .from("request_items")
        .select("*")
        .eq("request_id", request.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.id && open,
  });

  // Sync request items from DB
  useEffect(() => {
    if (requestItemsData) {
      setRequestItems(requestItemsData.map(item => ({
        article: item.article || "",
        name: item.name,
        quantity: item.quantity || 1,
        unit: item.unit || "шт",
        price: Number(item.price) > 0 ? Number(item.price) : null,
      })));
    }
  }, [requestItemsData]);

  // Fetch objects
  const { data: objectsData } = useQuery({
    queryKey: ["request-objects", request?.organization_id],
    queryFn: async () => {
      if (!request?.organization_id) return [];
      const { data, error } = await supabase
        .from("request_objects")
        .select("*")
        .eq("organization_id", request.organization_id)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
    enabled: !!request?.organization_id && open,
  });

  const statuses = statusesData?.map((s) => s.name) || [];
  const priorities = prioritiesData?.map((p) => p.name) || [];

  const hasInvoiceFile = documentFiles.length > 0 || existingDocumentUrls.length > 0;
  const requireJustification = Boolean(request?.applicant_justification?.trim());
  const workflowSchema = useMemo(() => requestSchema.superRefine((values, context) => {
    const requireAvailability = values.status?.trim() !== "Новая заявка";
    validateAccountingInvoice(values, context, request?.status);
    validateRequiredZrsFields(values, context, hasInvoiceFile, requireAvailability && !isOfferStatus(values.status), requireJustification, !isOfferStatus(values.status));
  }), [hasInvoiceFile, requireJustification, request?.status]);
  const form = useForm<RequestFormData>({
    resolver: zodResolver(workflowSchema),
    defaultValues: {
      request_date: "",
      description: "",
      applicant_justification: "",
      justification_not_required: false,
      status: "Новая заявка",
      priority: "Планово",
      applicant: "",
      executor: "",
      object_id: "",
      parent_request_id: "",
      estimated_delivery_days: null,
      order_days: null,
      availability_delivery_time: "",
      contractor: "",
      invoice_number: "",
      amount: null,
      invoice_number_2: "",
      amount_2: null,
      invoice_number_3: "",
      amount_3: null,
      payment_status: "Не выставлен",
      shipment_date: "",
      delivery_date: "",
      transport_company: "",
      waybill_number: "",
      comments: "",
      product_id: "",
      warehouse_id: "",
      quantity: 1,
      unit: "шт",
      operation_type: "",
      planned_delivery_date: "",
      reserve_on_warehouse: false,
      equipment_id: "",
    },
  });

  // Original values for draft comparison
  const originalValues = useMemo(() => {
    if (!request) return null;
    return {
      request_date: request.request_date,
      description: request.description,
      applicant_justification: request.applicant_justification ?? "",
      justification_not_required: request.applicant_justification === "",
      status: request.status,
      priority: request.priority,
      applicant: request.applicant || "",
      executor: request.executor || "",
      object_id: request.object_id || "",
      parent_request_id: (request as any).parent_request_id || "",
      estimated_delivery_days: request.estimated_delivery_days,
      order_days: (request as any).order_days ?? null,
      availability_delivery_time: request.availability_delivery_time || "",
      contractor: request.contractor || "",
      invoice_number: request.invoice_number || "",
      amount: request.amount ?? null,
      invoice_number_2: (request as any).invoice_number_2 || "",
      amount_2: (request as any).amount_2 ?? null,
      invoice_number_3: (request as any).invoice_number_3 || "",
      amount_3: (request as any).amount_3 ?? null,
      payment_percentage: request.payment_percentage ?? null,
      payment_percent: (request as any).payment_percent ?? 0,
      shipment_date: request.shipment_date || "",
      delivery_date: request.delivery_date || "",
      transport_company: request.transport_company || "",
      waybill_number: request.waybill_number || "",
      comments: request.comments || "",
      product_id: (request as any).product_id || "",
      warehouse_id: (request as any).warehouse_id || "",
      quantity: (request as any).quantity ?? 1,
      unit: (request as any).unit || "шт",
      operation_type: (request as any).operation_type || "",
      planned_delivery_date: (request as any).planned_delivery_date || "",
      reserve_on_warehouse: (request as any).reserve_on_warehouse || false,
      equipment_id: (request as any).equipment_id || "",
    };
  }, [request]);

  const originalDraftValues = useMemo(() => originalValues ? {
    ...originalValues,
    requestItems: (requestItemsData || []).map((item) => ({
      article: item.article || "",
      name: item.name,
      quantity: item.quantity || 1,
      unit: item.unit || "шт",
      price: Number(item.price) > 0 ? Number(item.price) : null,
    })),
  } : null, [originalValues, requestItemsData]);

  const formValues = form.watch();
  
  // Draft hook with enhanced features
  const { 
    clearDraft, 
    restoreDraft, 
    dismissDraft,
    draftSaveState, 
    draftInfo,
    hasUnsavedChanges,
  } = useEditRequestDraft<RequestFormData & { requestItems: RequestItem[] }>(
    request?.id,
    { ...(formValues as RequestFormData), requestItems },
    (values) => {
      const { requestItems: draftItems, ...fields } = values;
      Object.entries(fields).forEach(([key, value]) => {
        form.setValue(key as keyof RequestFormData, value as any, { shouldDirty: true });
      });
      if (Array.isArray(draftItems)) setRequestItems(draftItems as RequestItem[]);
    },
    open,
    originalDraftValues
  );

  // Initialize form with request data
  useEffect(() => {
    if (request && open) {
      form.reset({
        request_date: request.request_date,
        description: request.description,
        applicant_justification: request.applicant_justification ?? "",
        justification_not_required: request.applicant_justification === "",
        status: request.status,
        priority: request.priority,
        applicant: request.applicant || "",
        executor: request.executor || "",
        object_id: request.object_id || "",
        parent_request_id: (request as any).parent_request_id || "",
        estimated_delivery_days: request.estimated_delivery_days,
      order_days: (request as any).order_days ?? null,
        availability_delivery_time: request.availability_delivery_time || "",
        contractor: request.contractor || "",
        invoice_number: request.invoice_number || "",
        amount: request.amount ?? null,
        invoice_number_2: (request as any).invoice_number_2 || "",
        amount_2: (request as any).amount_2 ?? null,
        invoice_number_3: (request as any).invoice_number_3 || "",
        amount_3: (request as any).amount_3 ?? null,
        payment_percentage: request.payment_percentage ?? null,
        payment_percent: (request as any).payment_percent ?? 0,
        payment_status: (() => {
          const p = (request as any).payment_percent ?? 0;
          return p === 0 ? "Не оплачено" : p >= 100 ? "Оплачено" : "Частично оплачено";
        })(),
        shipment_date: request.shipment_date || "",
        delivery_date: request.delivery_date || "",
        transport_company: request.transport_company || "",
        waybill_number: request.waybill_number || "",
        comments: request.comments || "",
        product_id: (request as any).product_id || "",
        warehouse_id: (request as any).warehouse_id || "",
        quantity: (request as any).quantity ?? 1,
        unit: (request as any).unit || "шт",
        operation_type: (request as any).operation_type || "",
        planned_delivery_date: (request as any).planned_delivery_date || "",
        reserve_on_warehouse: (request as any).reserve_on_warehouse || false,
        equipment_id: (request as any).equipment_id || "",
      });
      
      setExistingPhotoUrls(getRequestFileUrls(request, "photo"));
      setExistingDocumentUrls(getRequestFileUrls(request, "document"));
      setOffers(Array.isArray(request.commercial_offers) ? request.commercial_offers as unknown as RequestOffer[] : []);
      setPhotoFiles([]);
      setDocumentFiles([]);
      setServerUpdatedAt(request.updated_at || null);
      setServerSaveState('idle');
    }
    // Инициализируем только при открытии или смене заявки: добавление файла и OCR
    // не должны сбрасывать уже заполненные поля старым объектом request.
  }, [request?.id, open, form]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (serverSaveTimeoutRef.current) clearTimeout(serverSaveTimeoutRef.current);
      if (conflictCheckIntervalRef.current) clearInterval(conflictCheckIntervalRef.current);
    };
  }, []);

  // Check for conflicts periodically
  useEffect(() => {
    if (!open || !request?.id) return;
    
    const checkConflict = async () => {
      try {
        const { data } = await supabase
          .from("requests")
          .select("updated_at")
          .eq("id", request.id)
          .single();
        
        if (data?.updated_at && serverUpdatedAt && data.updated_at !== serverUpdatedAt) {
          if (!hasUnsavedChanges()) {
            setServerUpdatedAt(data.updated_at);
            return;
          }

          const timeSinceLastSave = Date.now() - (lastServerSaveRef.current ? parseInt(lastServerSaveRef.current) : 0);
          if (timeSinceLastSave > 5000) {
            setShowConflictDialog(true);
          }
        }
      } catch {
        // Ignore errors
      }
    };
    
    conflictCheckIntervalRef.current = setInterval(checkConflict, 15000);
    return () => {
      if (conflictCheckIntervalRef.current) clearInterval(conflictCheckIntervalRef.current);
    };
  }, [open, request?.id, serverUpdatedAt, hasUnsavedChanges]);

  // Auto-save to server with debounce
  const applyWorkflowPatch = (patch: RequestWorkflowPatch) => {
    setServerUpdatedAt(patch.updated_at);
    form.setValue("status", patch.status);
    if (patch.shipment_date !== undefined) form.setValue("shipment_date", patch.shipment_date || "");
    if (patch.delivery_date !== undefined) form.setValue("delivery_date", patch.delivery_date || "");
    if (patch.waybill_number !== undefined) form.setValue("waybill_number", patch.waybill_number || "");
    if (patch.transport_company !== undefined) form.setValue("transport_company", patch.transport_company || "");
  };

  const lastPromptedPayment = useRef<{ id: string; percent: number } | null>(null);
  const saveToServer = useCallback(async (data: RequestFormData) => {
    if (!request || !canEdit) return;
    
    const result = workflowSchema.safeParse(data);
    if (!result.success) return;
    
    setServerSaveState('saving');
    
    try {
      const requestData = {
        request_date: data.request_date,
        description: data.description ? data.description.charAt(0).toUpperCase() + data.description.slice(1) : data.description,
        applicant_justification: data.justification_not_required ? "" : data.applicant_justification.trim(),
        status: data.status,
        priority: data.priority,
        applicant: data.applicant,
        executor: data.executor || null,
        object_id: data.object_id || null,
        parent_request_id: data.parent_request_id || null,
        estimated_delivery_days: data.estimated_delivery_days ?? null,
        order_days: data.order_days ?? null,
        availability_delivery_time: data.availability_delivery_time || null,
        contractor: data.contractor || null,
        invoice_number: data.invoice_number || null,
        amount: data.amount ?? null,
        invoice_number_2: data.invoice_number_2 || null,
        amount_2: data.amount_2 ?? null,
        invoice_number_3: data.invoice_number_3 || null,
        amount_3: data.amount_3 ?? null,
        payment_percentage: data.payment_percentage ?? null,
        payment_percent: data.payment_percent ?? 0,
        payment_status: (() => {
          const p = data.payment_percent ?? 0;
          return p === 0 ? "Не оплачено" : p >= 100 ? "Оплачено" : "Частично оплачено";
        })(),
        shipment_date: data.shipment_date || null,
        delivery_date: data.delivery_date || null,
        transport_company: data.transport_company || null,
        waybill_number: data.waybill_number || null,
        comments: data.comments || null,
        product_id: data.product_id || null,
        warehouse_id: data.warehouse_id || null,
        quantity: data.quantity || 1,
        unit: data.unit || "шт",
        operation_type: data.operation_type || null,
        planned_delivery_date: data.planned_delivery_date || null,
        reserve_on_warehouse: data.reserve_on_warehouse || false,
        equipment_id: data.equipment_id || null,
        photo_url: existingPhotoUrls[0] || null,
        document_url: existingDocumentUrls[0] || null,
        photo_urls: existingPhotoUrls,
        document_urls: existingDocumentUrls,
      };

      const { data: updatedData, error } = await supabase
        .from("requests")
        .update(requestData)
        .eq("id", request.id)
        .select("updated_at")
        .single();

      if (error) throw error;

      const nextPayment = Number(data.payment_percent);
      if (!requiresLogistics(data.status) && nextPayment >= 50 && nextPayment !== Number((request as { payment_percent?: number }).payment_percent ?? 0) &&
          (lastPromptedPayment.current?.id !== request.id || lastPromptedPayment.current.percent !== nextPayment)) {
        lastPromptedPayment.current = { id: request.id, percent: nextPayment };
        openRequestLogistics({ requestId: request.id, percent: nextPayment, onSaved: applyWorkflowPatch });
      } else if (nextPayment < 50) {
        lastPromptedPayment.current = null;
      }

      setServerUpdatedAt(updatedData.updated_at);
      lastServerSaveRef.current = Date.now().toString();
      setServerSaveState('saved');
      
      // Auto-send telegram if status changed
      const statusChanged = data.status !== request.status;
      if (statusChanged) {
        const { data: tgSettings } = await supabase
          .rpc("get_telegram_auto_send_settings", { _org_id: request.organization_id });
        
        const settings = Array.isArray(tgSettings) ? tgSettings[0] : tgSettings;
        if (settings?.auto_send_on_status_change !== false) {
          await notifyTelegram(request.id);
        }
      }
      
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      queryClient.invalidateQueries({ queryKey: ["request", request.id] });
      
    } catch (error) {
      console.error("Auto-save error:", error);
      setServerSaveState('error');
    }
  }, [request, canEdit, queryClient, workflowSchema]);

  // ⚠️ Серверное автосохранение отключено намеренно: смена статуса и отправка
  // уведомлений в Telegram/MAX должны происходить ТОЛЬКО после нажатия кнопки
  // "Сохранить" (onSubmit). Локальный draft продолжает сохраняться отдельно.


  // Handle close with confirmation
  const handleClose = useCallback(() => {
    if (serverSaveState === 'saved' || !hasUnsavedChanges()) {
      clearDraft();
      onOpenChange(false);
    } else {
      setShowCloseConfirmDialog(true);
    }
  }, [serverSaveState, hasUnsavedChanges, clearDraft, onOpenChange]);

  // Force close without saving
  const forceClose = useCallback(() => {
    clearDraft();
    setShowCloseConfirmDialog(false);
    onOpenChange(false);
  }, [clearDraft, onOpenChange]);

  // Refresh data from server (conflict resolution)
  const refreshFromServer = useCallback(async () => {
    if (!request?.id) return;
    
    const { data } = await supabase
      .from("requests")
      .select("*")
      .eq("id", request.id)
      .single();
    
    if (data) {
      form.reset({
        request_date: data.request_date,
        description: data.description ? data.description.charAt(0).toUpperCase() + data.description.slice(1) : data.description,
        applicant_justification: data.applicant_justification ?? "",
        justification_not_required: (data.applicant_justification ?? "").trim() === "",
        status: data.status,
        priority: data.priority,
        applicant: data.applicant || "",
        executor: data.executor || "",
        object_id: data.object_id || "",
        estimated_delivery_days: data.estimated_delivery_days,
        order_days: data.order_days ?? null,
        availability_delivery_time: data.availability_delivery_time || "",
        contractor: data.contractor || "",
        invoice_number: data.invoice_number || "",
        amount: data.amount ?? null,
        invoice_number_2: (data as any).invoice_number_2 || "",
        amount_2: (data as any).amount_2 ?? null,
        invoice_number_3: (data as any).invoice_number_3 || "",
        amount_3: (data as any).amount_3 ?? null,
        payment_status: (data as any).payment_status || "Не выставлен",
        shipment_date: data.shipment_date || "",
        delivery_date: data.delivery_date || "",
        transport_company: data.transport_company || "",
        waybill_number: data.waybill_number || "",
        comments: data.comments || "",
        product_id: data.product_id || "",
        warehouse_id: data.warehouse_id || "",
        quantity: data.quantity ?? 1,
        unit: data.unit || "шт",
        operation_type: data.operation_type || "",
        planned_delivery_date: data.planned_delivery_date || "",
        reserve_on_warehouse: data.reserve_on_warehouse || false,
        equipment_id: data.equipment_id || "",
      });
      setServerUpdatedAt(data.updated_at);
      clearDraft();
    }
    setShowConflictDialog(false);
  }, [request?.id, form, clearDraft]);

  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const validationMessages = Object.entries(form.formState.errors).flatMap(([field, error]) =>
    typeof error?.message === "string" ? [{ field: field as keyof RequestFormData, message: error.message }] : []);

  const handleInvalidSubmit: SubmitErrorHandler<RequestFormData> = (errors) => {
    revealRequestErrors(errors);
    requestAnimationFrame(() => errorSummaryRef.current?.focus());
  };

  const onSubmit = async (data: RequestFormData) => {
    if (!request) return;
    if (!requestItemsData && requestItems.length > 0) {
      toast({
        title: "Не удалось сверить позиции заявки",
        description: "Дождитесь загрузки позиций и повторите сохранение.",
        variant: "destructive",
      });
      return;
    }
    
    setIsSubmitting(true);
    setServerSaveState('saving');
    
    const normalizeItem = (item: RequestItem) => ({
      article: item.article || null,
      name: item.name,
      quantity: item.quantity || 1,
      unit: item.unit || "шт",
      price: item.price ?? 0,
    });
    const items = requestItems.filter(item => item.name.trim()).map(normalizeItem);
    const savedItems = requestItemsData?.map(item => normalizeItem({
      ...item,
      article: item.article || "",
      price: Number(item.price) > 0 ? Number(item.price) : null,
    }));
    const itemsChanged = savedItems !== undefined &&
      JSON.stringify(items) !== JSON.stringify(savedItems);

    let step = "upload-photo";
    try {
      // Upload new photos
      const newPhotoUrls: string[] = [];
      for (const photoFile of photoFiles) {
        const photoPath = requestAttachmentPath(request.id, photoFile.name);
        const { error: photoError } = await supabase.storage
          .from("request-photos")
          .upload(photoPath, photoFile);
        if (photoError) throw photoError;
        const { data: photoData } = supabase.storage.from("request-photos").getPublicUrl(photoPath);
        newPhotoUrls.push(photoData.publicUrl);
      }

      step = "upload-document";
      // Upload new documents
      const newDocumentUrls: string[] = [];
      for (const documentFile of documentFiles) {
        const documentPath = requestAttachmentPath(request.id, documentFile.name);
        const { error: documentError } = await supabase.storage
          .from("request-documents")
          .upload(documentPath, documentFile);
        if (documentError) throw documentError;
        const { data: documentData } = supabase.storage.from("request-documents").getPublicUrl(documentPath);
        newDocumentUrls.push(documentData.publicUrl);
      }

      const finalPhotoUrls = [...existingPhotoUrls, ...newPhotoUrls];
      const finalDocumentUrls = [...existingDocumentUrls, ...newDocumentUrls];

      const uploadedOffers = await uploadOfferFiles(request.id, offers);
      const requestData = {
        ...(offers.length || Array.isArray(request.commercial_offers) && request.commercial_offers.length ? { commercial_offers: offerRecords(uploadedOffers) } : {}),
        request_date: data.request_date,
        description: data.description ? data.description.charAt(0).toUpperCase() + data.description.slice(1) : data.description,
        applicant_justification: data.justification_not_required ? "" : data.applicant_justification.trim(),
        status: data.status,
        priority: data.priority,
        applicant: data.applicant,
        executor: data.executor || null,
        object_id: data.object_id || null,
        parent_request_id: data.parent_request_id || null,
        estimated_delivery_days: data.estimated_delivery_days ?? null,
        order_days: data.order_days ?? null,
        availability_delivery_time: data.availability_delivery_time || null,
        contractor: data.contractor || null,
        invoice_number: data.invoice_number || null,
        amount: data.amount ?? null,
        invoice_number_2: data.invoice_number_2 || null,
        amount_2: data.amount_2 ?? null,
        invoice_number_3: data.invoice_number_3 || null,
        amount_3: data.amount_3 ?? null,
        payment_percentage: data.payment_percentage ?? null,
        payment_percent: data.payment_percent ?? 0,
        payment_status: (() => {
          const p = data.payment_percent ?? 0;
          return p === 0 ? "Не оплачено" : p >= 100 ? "Оплачено" : "Частично оплачено";
        })(),
        shipment_date: data.shipment_date || null,
        delivery_date: data.delivery_date || null,
        transport_company: data.transport_company || null,
        waybill_number: data.waybill_number || null,
        comments: data.comments || null,
        product_id: data.product_id || null,
        warehouse_id: data.warehouse_id || null,
        quantity: data.quantity || 1,
        unit: data.unit || "шт",
        operation_type: data.operation_type || null,
        planned_delivery_date: data.planned_delivery_date || null,
        reserve_on_warehouse: data.reserve_on_warehouse || false,
        equipment_id: data.equipment_id || null,
        photo_url: finalPhotoUrls[0] || null,
        document_url: finalDocumentUrls[0] || null,
        photo_urls: finalPhotoUrls,
        document_urls: finalDocumentUrls,
      };

      step = "update-request";
      const { error } = await supabase
        .from("requests")
        .update(requestData)
        .eq("id", request.id)
        .select("id")
        .single();

      if (error) throw error;
      if (!requiresLogistics(data.status) && Number(data.payment_percent) >= 50 && Number(data.payment_percent) !== Number((request as { payment_percent?: number }).payment_percent ?? 0) &&
          (lastPromptedPayment.current?.id !== request.id || lastPromptedPayment.current.percent !== Number(data.payment_percent))) {
        openRequestLogistics({ requestId: request.id, percent: Number(data.payment_percent) });
      }

      // Save request items: delete old, insert new
      if (request.organization_id && itemsChanged) {
        step = "save-items";
        const { error: deleteItemsError } = await supabase
          .from("request_items")
          .delete()
          .eq("request_id", request.id);
        if (deleteItemsError) throw deleteItemsError;

        const itemsToInsert = items.map(item => ({
          ...item,
          request_id: request.id,
          organization_id: request.organization_id!,
        }));

        if (itemsToInsert.length > 0) {
          const { error: insertItemsError } = await supabase.from("request_items").insert(itemsToInsert);
          if (insertItemsError) throw insertItemsError;
        }

        // Auto-create nomenclature for items with article
        for (const item of data.ai_intake_used ? [] : requestItems) {
          if (!item.article || !item.name.trim()) continue;
          let existingQuery = supabase
            .from("warehouse_products")
            .select("id")
            .eq("article", item.article)
            .eq("organization_id", request.organization_id!);
          if (data.equipment_id) {
            existingQuery = existingQuery.eq("equipment_id", data.equipment_id);
          } else {
            existingQuery = existingQuery.is("equipment_id", null);
          }
          const { data: existing } = await existingQuery.maybeSingle();
          if (!existing) {
            await supabase.from("warehouse_products").insert({
              name: item.name,
              article: item.article,
              equipment_id: data.equipment_id || null,
              organization_id: request.organization_id!,
            });
          }
        }
        queryClient.invalidateQueries({ queryKey: ["warehouse-products"] });
        queryClient.invalidateQueries({ queryKey: ["request-items", request.id] });
      }

      step = "after-save";
      toast({
        title: "Изменения сохранены",
      });

      const statusChanged = data.status !== request.status;
      if (statusChanged) {
        const { data: tgSettings } = await supabase
          .rpc("get_telegram_auto_send_settings", { _org_id: request.organization_id });
        
        const settings = Array.isArray(tgSettings) ? tgSettings[0] : tgSettings;
        if (settings?.auto_send_on_status_change !== false) {
          await notifyTelegram(request.id);
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["request-stats"] }),
        queryClient.invalidateQueries({ queryKey: ["request", request.id] }),
        queryClient.invalidateQueries({ queryKey: ["director-invoices", request.organization_id] }),
      ]);

      clearDraft();
      setServerSaveState('saved');
      setPhotoFiles([]);
      setDocumentFiles([]);
      onOpenChange(false);
    } catch (error: unknown) {
      const serverError = error as { code?: string; statusCode?: string; error?: string; message?: string } | null;
      const isUploadError = step === "upload-document" || step === "upload-photo";
      const code = serverError?.code ?? serverError?.statusCode ?? serverError?.error;
      const uploadMessage = isUploadError && serverError?.message
        ? serverError.message.replace(/[\r\n]+/g, " ").slice(0, 180)
        : undefined;
      reportError({
        message: `Request edit failed: ${step} (${code ?? "unknown"})`,
        context: { request_id: request.id, step, ...(uploadMessage ? { storage_error: uploadMessage } : {}) },
      });
      setServerSaveState('error');
      toast({
        title: "Не удалось сохранить заявку",
        description: isUploadError
          ? `Не удалось загрузить вложение.${code ? ` Код: ${code}.` : ""}${uploadMessage ? ` Ответ хранилища: ${uploadMessage}` : ""}`
          : step === "save-items"
            ? "Данные заявки записаны, но сохранить позиции не удалось. Сообщите номер заявки администратору."
            : "Повторите сохранение. Если ошибка повторится, сообщите номер заявки администратору.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!request) return;
    
    setIsDeleting(true);
    try {
      const { error } = await supabase
        .from("requests")
        .delete()
        .eq("id", request.id);

      if (error) throw error;

      toast({
        title: "Заявка удалена",
      });

      queryClient.invalidateQueries({ queryKey: ["requests"] });
      queryClient.invalidateQueries({ queryKey: ["request-stats"] });
      clearDraft();
      setShowDeleteDialog(false);
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: "Не удалось удалить заявку",
        description: "Повторите действие.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Save indicator component
  const SaveIndicator = () => {
    const getDraftIndicator = () => {
      if (draftSaveState === 'saving') {
        return (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            Сохраняем черновик…
          </span>
        );
      }
      if (draftSaveState === 'saved') {
        return (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Save className="h-3 w-3" />
            Черновик сохранён в этом браузере
          </span>
        );
      }
      return null;
    };

    const getServerIndicator = () => {
      switch (serverSaveState) {
        case 'saving':
          return (
            <Badge variant="outline" className="text-xs gap-1 bg-warning/10 text-warning dark:text-warning border-warning/30">
              <Loader2 className="h-3 w-3 animate-spin" />
              Сохраняется...
            </Badge>
          );
        case 'saved':
          return (
            <Badge variant="outline" className="text-xs gap-1 bg-success/10 text-success dark:text-success border-success/30">
              <Check className="h-3 w-3" />
              Сохранено
            </Badge>
          );
        case 'error':
          return (
            <Badge variant="outline" className="text-xs gap-1 bg-destructive/10 text-destructive dark:text-destructive border-destructive/30">
              <AlertTriangle className="h-3 w-3" />
              Ошибка
            </Badge>
          );
        default:
          return getDraftIndicator();
      }
    };

    return getServerIndicator();
  };

  // Draft recovery banner
  const DraftRecoveryBanner = () => {
    if (!draftInfo.exists || isViewer) return null;
    
    return (
      <div className="mb-4 p-3 rounded-lg bg-warning/10 border border-warning/30 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-warning dark:text-warning" />
          <span className="text-warning dark:text-warning">
            Найден черновик от {draftInfo.formattedDate}
          </span>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={restoreDraft}
            className="h-7 text-xs"
          >
            <RefreshCw className="h-3 w-3 mr-1" />
            Восстановить
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={dismissDraft}
            className="h-7 text-xs"
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      </div>
    );
  };

  // Auto-scroll to focused input on mobile
  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (isMobile) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      setTimeout(() => {
        e.target.scrollIntoView({ behavior, block: "center", inline: "nearest" });
      }, 300);
    }
  };

  const handleOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    const dialog = event.currentTarget as HTMLElement;
    const initial = isMobile ? dialog : dialog.querySelector<HTMLElement>(".request-description-input:not(:disabled)") ?? dialog;
    initial.focus({ preventScroll: true });
  };

  const invoiceUrl = selectRequestInvoiceUrl(existingDocumentUrls);

  const formContent = (
    <Form {...form}>
      <form
        id={formId}
        noValidate
        onSubmit={form.handleSubmit(onSubmit, handleInvalidSubmit)}
        className="request-form-stack"
        onFocus={handleInputFocus as any}
      >
        {/* Draft Recovery Banner */}
        <DraftRecoveryBanner />

        {form.formState.submitCount > 0 && validationMessages.length > 0 && (
          <div ref={errorSummaryRef} tabIndex={-1} aria-labelledby={`${formId}-errors`}
            className="rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive">
            <p id={`${formId}-errors`} className="font-semibold">Исправьте отмеченные поля</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {validationMessages.map(({ field, message }) => <li key={field}>
                <button type="button" className="text-left underline" onClick={() => focusRequestError(field, () => form.setFocus(field))}>{message}</button>
              </li>)}
            </ul>
          </div>
        )}

        <div className="request-form-stack">
          <section id="req-sec-main" data-request-section="req-sec-main" className="request-top">
            <ContextSection
              editing
              items={requestItems} onItemsChange={setRequestItems} onIntakeFile={addDocumentFile}
              organizationId={request?.organization_id}
              objectNames={Object.fromEntries((objectsData || []).map(o => [o.id, o.name]))}
              form={form}
              draftSaveState={draftSaveState}
              showDraftStatus={false}
              justificationRequired={requireJustification}
              autoFocus={false}
              disabled={isViewer}
            />
            <div className="request-edit-details">
              <CoreParamsSection
                priorities={priorities}
                showProjectField
                form={form}
                objectsData={objectsData}
                currentOrgId={request?.organization_id || null}
                disabled={isViewer}
              />
              <StatusResponsiblesSection
                form={form}
                statuses={statuses}
                priorities={priorities}
                applicants={applicants}
                executors={executors}
                currentOrgId={request?.organization_id || null}
                disabled={isViewer}
                onStatusChange={status => {
                  if (!request || request.status === status) return true;
                  if (requiresLogistics(status)) {
                    const draft = form.getValues();
                    if (draft.shipment_date && (status !== "В пути" || (draft.delivery_date && draft.delivery_date >= draft.shipment_date && draft.transport_company?.trim()))) return true;
                    openRequestLogistics({
                      requestId: request.id,
                      status: status.trim(),
                      draft: {
                        shipment: draft.shipment_date || "",
                        arrival: draft.delivery_date || "",
                        carrier: draft.transport_company || "",
                        waybill: draft.waybill_number || "",
                        apply: async fields => {
                          form.setValue("status", fields.status, { shouldDirty: true });
                          form.setValue("shipment_date", fields.shipment_date, { shouldDirty: true });
                          if (fields.delivery_date !== undefined) form.setValue("delivery_date", fields.delivery_date, { shouldDirty: true });
                          if (fields.transport_company !== undefined) form.setValue("transport_company", fields.transport_company, { shouldDirty: true });
                          if (fields.waybill_number !== undefined) form.setValue("waybill_number", fields.waybill_number, { shouldDirty: true });
                          await form.handleSubmit(onSubmit, handleInvalidSubmit)();
                        },
                      },
                    });
                    return false;
                  }
                  return !interceptRequestStatus(request.id, status, applyWorkflowPatch);
                }}
              />
              <RequestJustification form={form} justificationRequired={requireJustification} disabled={isViewer} />
            </div>
          </section>
          {isOfferStatus(form.watch("status")) ? (
          <RequestOffersSection offers={offers} onChange={setOffers} onBusyChange={setRecognizingOffers} disabled={isViewer || isSubmitting} />
        ) : (
        <FinanceSection
            availabilityRequired={form.watch("status")?.trim() !== "Новая заявка"}
            form={form}
            suppliers={suppliers}
            recentContractors={recentContractors}
            disabled={isViewer}
            invoiceFile={documentFiles[documentFiles.length - 1] || null}
            invoiceUrl={invoiceUrl}
            requestId={request?.id}
            items={requestItems}
            onItemsChange={setRequestItems}
            onInvoiceSelected={addDocumentFile}
            onRemoveInvoiceDocument={() => {
              if (invoiceUrl) setExistingDocumentUrls((current) => current.filter((item) => item !== invoiceUrl));
            }}
          />
        )}
          <RequestItemsSection
            items={requestItems}
            onItemsChange={setRequestItems}
            onInvoiceSelected={addDocumentFile}
            disabled={isViewer}
          />
          <LogisticsSection
          hasInvoiceFile={hasInvoiceFile}
            form={form}
            recentTransportCompanies={recentTransportCompanies}
            disabled={isViewer}
            requestId={request?.id}
            organizationId={request?.organization_id}
          />
          <FormSectionCard
            title="Файлы"
            summary="Фото и документы заявки"
            sectionId="req-sec-files"
            collapsible
            defaultCollapsed
            icon={<Paperclip className="h-4 w-4 text-muted-foreground" />}
          >
            <div className="request-files-grid">
              <MultiFileDropZone
                accept="image/*"
                files={photoFiles}
                onFilesChange={setPhotoFiles}
                existingUrls={existingPhotoUrls}
                onRemoveExisting={(url) => setExistingPhotoUrls((current) => current.filter((item) => item !== url))}
                label="Фото"
                hint="до 5 МБ · 10 файлов"
                icon="image"
                maxSizeMB={5}
                maxFiles={10}
                attachmentsBelow
                confirmExistingRemoval
              />
              <MultiFileDropZone
                accept={requestDocumentAccept}
                files={documentFiles}
                onFilesChange={setDocumentFiles}
                existingUrls={existingDocumentUrls}
                onRemoveExisting={(url) => setExistingDocumentUrls((current) => current.filter((item) => item !== url))}
                label="Документы"
                hint="до 10 МБ · 10 файлов"
                icon="document"
                maxSizeMB={10}
                maxFiles={10}
                attachmentsBelow
                confirmExistingRemoval
              />
            </div>
          </FormSectionCard>
          <AdditionalSection
            form={form}
            formValues={formValues}
            objectsData={objectsData}
            photoFiles={photoFiles}
            setPhotoFiles={setPhotoFiles}
            documentFiles={documentFiles}
            setDocumentFiles={setDocumentFiles}
            disabled={isViewer}
            existingPhotoUrls={existingPhotoUrls}
            onRemoveExistingPhoto={(url) => setExistingPhotoUrls(prev => prev.filter(u => u !== url))}
            existingDocumentUrls={existingDocumentUrls}
            onRemoveExistingDocument={(url) => setExistingDocumentUrls(prev => prev.filter(u => u !== url))}
            organizationId={request?.organization_id || null}
          />
        </div>

      </form>
    </Form>
  );

  const footerActions = (
    <div className="request-form-actions request-edit-footer">
      {canEdit && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => setShowDeleteDialog(true)}
          disabled={isSubmitting || isDeleting}
          className="request-edit-footer__delete gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label="Удалить заявку"
        >
          <Trash2 className="h-4 w-4" />
          <span>Удалить</span>
        </Button>
      )}
      <div className="request-edit-footer__actions">
        <Button
          type="button"
          variant="outline"
          onClick={handleClose}
          disabled={isSubmitting || isDeleting}
        >
          {isViewer ? "Закрыть" : "Отмена"}
        </Button>
        {canEdit && (
          <Button type="submit" form={formId} disabled={recognizingOffers || isSubmitting || isDeleting} className="gap-2">
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {!isMobile && <Save className="h-4 w-4" />}
            {isSubmitting ? "Сохраняем…" : "Сохранить изменения"}
          </Button>
        )}
      </div>
    </div>
  );

  // Delete confirmation dialog
  const deleteDialogContent = (
    <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить заявку «{request?.description || "Без названия"}»?</AlertDialogTitle>
          <AlertDialogDescription>
            Заявка будет удалена безвозвратно.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Отмена</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Удалить
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // Close confirmation dialog
  const closeConfirmDialogContent = (
    <AlertDialog open={showCloseConfirmDialog} onOpenChange={setShowCloseConfirmDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Есть несохранённые изменения</AlertDialogTitle>
          <AlertDialogDescription>
            Изменения не были сохранены на сервер. Закрыть без сохранения?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Продолжить редактирование</AlertDialogCancel>
          <AlertDialogAction onClick={forceClose}>
            Закрыть без сохранения
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // Conflict resolution dialog
  const conflictDialogContent = (
    <AlertDialog open={showConflictDialog} onOpenChange={setShowConflictDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-warning" />
            Заявка обновилась
          </AlertDialogTitle>
          <AlertDialogDescription>
            Эта заявка была изменена другим пользователем. Выберите действие:
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowConflictDialog(false)}>
            Оставить мои изменения
          </AlertDialogCancel>
          <AlertDialogAction onClick={refreshFromServer}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Обновить данные
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => o ? onOpenChange(o) : handleClose()}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className={cn(
            "request-form-redesign request-edit-dialog flex flex-col gap-0 bg-card p-0",
            isMobile ? "h-dvh max-h-dvh w-full max-w-full rounded-t-xl" : "request-form-window",
          )}
          tabIndex={-1}
          onKeyDown={event => {
            if (event.defaultPrevented || !(event.target instanceof HTMLElement)
              || event.target.closest('[role="dialog"]') !== event.currentTarget) return;
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              void form.handleSubmit(onSubmit, handleInvalidSubmit)();
            }
          }}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={onReturnFocus ? event => { event.preventDefault(); onReturnFocus(); } : undefined}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <SheetHeader className="request-edit-header space-y-0">
            <div className="request-edit-header__title">
              <SheetTitle>{isViewer ? "Просмотр заявки" : "Редактировать заявку"}</SheetTitle>
              {!isViewer && <SaveIndicator />}
            </div>
            <p className="request-edit-header__description">
              {request?.description || "Без названия"}
            </p>
            <SheetDescription className="sr-only">Изменение данных заявки</SheetDescription>
          </SheetHeader>
          <div className="request-edit-layout">
            <div className="request-edit-layout__nav">
              <RequestFormNav includeFiles />
            </div>
            <div className="request-form-body request-edit-scroll">
              {formContent}
            </div>
          </div>
          {footerActions}
        </SheetContent>
      </Sheet>
      {deleteDialogContent}
      {closeConfirmDialogContent}
      {conflictDialogContent}
    </>
  );
};
