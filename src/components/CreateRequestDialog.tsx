import { useUserPermissions } from "@/hooks/useUserPermissions";
import { RequestOffersSection } from "./create-request/RequestOffersSection";
import { isOfferStatus, offerRecords, uploadOfferFiles, type RequestOffer } from "@/lib/requestOffers";
import { requestDocumentAccept, requestAttachmentPath } from "@/lib/requestAttachment";
import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { revealRequestErrors, validateAccountingInvoice, validateRequiredZrsFields } from "./create-request/requiredZrsFields";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQuery } from "@tanstack/react-query";
import { useRequestDraft } from "@/hooks/useRequestDraft";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { Form } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, AlertTriangle, Paperclip } from "lucide-react";
import { MultiFileDropZone } from "@/components/MultiFileDropZone";
import { FormSectionCard } from "./create-request/FormSectionCard";
import { RequestFormNav } from "./create-request/RequestFormNav";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { notifyTelegram } from "@/lib/telegram";
import { useContractorSuggestions } from "@/hooks/useContractorSuggestions";

// Section components
import { ContextSection, RequestJustification } from "./create-request/ContextSection";
import { CoreParamsSection } from "./create-request/CoreParamsSection";
import { StatusResponsiblesSection } from "./create-request/StatusResponsiblesSection";
import { LogisticsSection } from "./create-request/LogisticsSection";
import { FinanceSection } from "./create-request/FinanceSection";
import { AdditionalSection } from "./create-request/AdditionalSection";

import { RequestItemsSection, type RequestItem } from "./create-request/RequestItemsSection";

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
  object_id: z.string().trim().min(1, "Выберите объект"),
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

interface InitialRequestData {
  quantity?: number;
  unit?: string;
  description?: string;
  applicant_justification?: string | null;
  status?: string;
  priority?: string;
  applicant?: string;
  executor?: string;
  object_id?: string;
  parent_request_id?: string;
  estimated_delivery_days?: number | null;
  order_days?: number | null;
  availability_delivery_time?: string;
  contractor?: string;
  invoice_number?: string;
  amount?: number;
  payment_status?: string;
  transport_company?: string;
  comments?: string;
}

interface CreateRequestDialogProps {
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialData?: InitialRequestData;
}

export const CreateRequestDialog = ({ children, open: externalOpen, onOpenChange, initialData }: CreateRequestDialogProps) => {
  const navigate=useNavigate();
  const startAiAfterSave=useRef(false);
  const canUseAi=useUserPermissions().hasPermission("ai.use");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = externalOpen !== undefined ? externalOpen : internalOpen;
  const isMobile = useIsMobile();
  const [showExitWarning, setShowExitWarning] = useState(false);
  const [pendingClose, setPendingClose] = useState(false);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const formId = "create-request-form";
  
  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen && hasUnsavedChanges()) {
      setShowExitWarning(true);
      setPendingClose(true);
      return;
    }
    
    if (onOpenChange) {
      onOpenChange(newOpen);
    } else {
      setInternalOpen(newOpen);
    }
  };
  
  const confirmClose = () => {
    setShowExitWarning(false);
    setPendingClose(false);
    clearDraft();
    form.reset();
    setPhotoFiles([]);
    setDocumentFiles([]);
    setOffers([]);
    setRequestItems([]);
    
    if (onOpenChange) {
      onOpenChange(false);
    } else {
      setInternalOpen(false);
    }
  };
  
  const cancelClose = () => {
    setShowExitWarning(false);
    setPendingClose(false);
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [recognizingOffers, setRecognizingOffers] = useState(false);
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [requestItems, setRequestItems] = useState<RequestItem[]>([]);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { currentOrgId } = useCurrentOrganization();
  const { recentContractors, recentTransportCompanies } = useContractorSuggestions();

  const addDocumentFile = (file: File) => {
    setDocumentFiles((current) => current.some((item) =>
      item.name === file.name && item.size === file.size && item.lastModified === file.lastModified
    ) ? current : [...current, file]);
  };

  // Fetch participants
  const { data: participants } = useQuery({
    queryKey: ["request-participants", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("request_participants")
        .select("*")
        .eq("organization_id", currentOrgId)
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  const applicants = participants?.filter((p) => p.participant_type === "applicant") || [];
  const executors = participants?.filter((p) => p.participant_type === "executor") || [];

  // Fetch suppliers
  const { data: suppliers } = useQuery({
    queryKey: ["suppliers", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("suppliers")
        .select("id, name, inn")
        .eq("organization_id", currentOrgId)
        .eq("status", "Активный")
        .order("name");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  // Fetch statuses
  const { data: statusesData } = useQuery({
    queryKey: ["request-statuses", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("request_statuses")
        .select("*")
        .eq("organization_id", currentOrgId)
        .order("order");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  // Fetch priorities
  const { data: prioritiesData } = useQuery({
    queryKey: ["request-priorities", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("request_priorities")
        .select("*")
        .eq("organization_id", currentOrgId)
        .order("order");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  // Fetch objects
  const { data: objectsData } = useQuery({
    queryKey: ["request-objects", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("request_objects")
        .select("*")
        .eq("organization_id", currentOrgId)
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  // Fetch warehouses for auto-binding
  const { data: warehousesData } = useQuery({
    queryKey: ["warehouses-for-objects", currentOrgId],
    queryFn: async () => {
      if (!currentOrgId) return [];
      const { data, error } = await supabase
        .from("warehouses")
        .select("id, name, object_id")
        .eq("organization_id", currentOrgId!)
        .order("name");
      if (error) throw error;
      return data;
    },
    enabled: !!currentOrgId,
  });

  const statuses = statusesData?.map((s) => s.name) || [];
  const priorities = prioritiesData?.map((p) => p.name) || [];

  const hasInvoiceFile = documentFiles.length > 0;
  const workflowSchema = requestSchema.superRefine((values, context) => {
    validateAccountingInvoice(values, context);
    validateRequiredZrsFields(values, context, hasInvoiceFile, false, true, !isOfferStatus(values.status));
  });
  const form = useForm<RequestFormData>({
    resolver: zodResolver(workflowSchema),
    defaultValues: {
      request_date: new Date().toISOString().split("T")[0],
      description: initialData?.description || "",
      applicant_justification: initialData?.applicant_justification ?? "",
      justification_not_required: initialData?.applicant_justification === "",
      status: initialData?.status || "Новая заявка",
      priority: initialData?.priority || "Планово",
      applicant: initialData?.applicant || "",
      executor: initialData?.executor || "",
      object_id: initialData?.object_id || "",
      parent_request_id: (initialData as any)?.parent_request_id || "",
      estimated_delivery_days: initialData?.estimated_delivery_days ?? null,
      order_days: initialData?.order_days ?? null,
      availability_delivery_time: initialData?.availability_delivery_time || "",
      contractor: initialData?.contractor || "",
      invoice_number: "",
      amount: null,
      invoice_number_2: "",
      amount_2: null,
      invoice_number_3: "",
      amount_3: null,
      payment_percentage: null,
      payment_percent: null,
      payment_status: "Не оплачено",
      shipment_date: "",
      delivery_date: "",
      transport_company: initialData?.transport_company || "",
      waybill_number: "",
      comments: initialData?.comments || "",
      product_id: "",
      warehouse_id: "",
      quantity: initialData?.quantity ?? 1,
      unit: initialData?.unit || "шт",
      operation_type: "",
      planned_delivery_date: "",
      reserve_on_warehouse: false,
    },
  });

  const formValues = form.watch();
  
  // Auto-save draft (localStorage only, NO server calls until submit)
  const { clearDraft, draftSaveState, hasUnsavedChanges } = useRequestDraft(
    { ...formValues, requestItems },
    (values) => {
      const { requestItems: draftItems, ...fields } = values;
      Object.entries(fields).forEach(([key, value]) => {
        form.setValue(key as keyof RequestFormData, value as never, { shouldDirty: true });
      });
      if (Array.isArray(draftItems)) setRequestItems(draftItems as RequestItem[]);
    },
    open
  );

  // На телефоне клавиатура открывается только после явного тапа по полю.
  useEffect(() => {
    if (!open || isMobile || !descriptionRef.current) return;
    const timer = setTimeout(() => descriptionRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [open, isMobile]);

  // Auto-bind warehouse when object changes
  const watchedObjectId = form.watch("object_id");
  useEffect(() => {
    if (watchedObjectId && objectsData?.length) {
      // First check if the object has a direct warehouse_id
      const selectedObj = objectsData.find((o: any) => o.id === watchedObjectId);
      if (selectedObj?.warehouse_id) {
        form.setValue("warehouse_id", selectedObj.warehouse_id);
        return;
      }
      // Fallback: find warehouse linked via object_id
      if (warehousesData?.length) {
        const objectWarehouse = warehousesData.find((w: any) => w.object_id === watchedObjectId);
        if (objectWarehouse) {
          form.setValue("warehouse_id", objectWarehouse.id);
          return;
        }
      }
    }
    if (!watchedObjectId) {
      form.setValue("warehouse_id", "");
    }
  }, [watchedObjectId, warehousesData, objectsData]);

  const onSubmit = async (data: RequestFormData) => {
    setIsSubmitting(true);
    try {
      if (!currentOrgId) {
        toast({
          title: "Выберите организацию",
          description: "Затем повторите создание заявки.",
          variant: "destructive",
        });
        setIsSubmitting(false);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({
          title: "Войдите в CRM",
          description: "Затем повторите создание заявки.",
          variant: "destructive",
        });
        setIsSubmitting(false);
        return;
      }

      const date = new Date(data.request_date);
      const requestNumber = `REQ-${date.getFullYear()}-${Date.now()}`;

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      
      const isCurrentUserApplicant = profile?.full_name && 
        data.applicant.toLowerCase().includes(profile.full_name.toLowerCase());
      
      const requestData = {
        ...(offers.length ? { commercial_offers: offerRecords(offers) } : {}),
        request_number: requestNumber,
        request_date: data.request_date,
        description: data.description ? data.description.charAt(0).toUpperCase() + data.description.slice(1) : data.description,
        applicant_justification: data.justification_not_required ? "" : data.applicant_justification.trim(),
        status: data.status,
        priority: data.priority,
        applicant: data.applicant,
        applicant_user_id: isCurrentUserApplicant ? user.id : null,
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
        organization_id: currentOrgId,
        created_by: user.id,
      };

      const { data: newRequest, error } = await supabase
        .from("requests")
        .insert([requestData])
        .select()
        .single();

      if (error) throw error;

      // Storage checks organization access against the saved request.
      const uploadAttachments = (bucket: "request-photos" | "request-documents", files: File[]) =>
        Promise.allSettled(files.map(async (file) => {
          const path = requestAttachmentPath(newRequest.id, file.name);
          const storage = supabase.storage.from(bucket);
          const { error: uploadError } = await storage.upload(path, file);
          if (uploadError) throw uploadError;
          return storage.getPublicUrl(path).data.publicUrl;
        }));

      const [photos, documents] = await Promise.all([
        uploadAttachments("request-photos", photoFiles),
        uploadAttachments("request-documents", documentFiles),
      ]);
      const photoUrls = photos.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      const documentUrls = documents.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      let attachmentsFailed = photoUrls.length !== photoFiles.length || documentUrls.length !== documentFiles.length;

      if (photoUrls.length || documentUrls.length) {
        const { error: attachmentError } = await supabase.from("requests").update({
          photo_url: photoUrls[0] ?? null,
          document_url: documentUrls[0] ?? null,
          photo_urls: photoUrls,
          document_urls: documentUrls,
        }).eq("id", newRequest.id).eq("organization_id", currentOrgId).select("id").single();
        attachmentsFailed ||= Boolean(attachmentError);
      }

      if (offers.some(offer => offer.file)) {
        try {
          const uploadedOffers = await uploadOfferFiles(newRequest.id, offers);
          const { error: offerError } = await supabase.from("requests")
            .update({ commercial_offers: offerRecords(uploadedOffers) }).eq("id", newRequest.id);
          attachmentsFailed ||= Boolean(offerError);
        } catch {
          attachmentsFailed = true;
        }
      }

      toast(attachmentsFailed ? {
        title: "Заявка создана. Часть файлов не прикрепилась",
        description: "Откройте заявку и добавьте отсутствующие файлы.",
        variant: "destructive",
      } : { title: "Заявка создана" });

      // Send Telegram notification if auto-send is enabled
      if (newRequest) {
        const { data: tgSettings } = await supabase
          .rpc("get_telegram_auto_send_settings", { _org_id: currentOrgId });
        
        const settings = Array.isArray(tgSettings) ? tgSettings[0] : tgSettings;
        if (settings?.auto_send_on_create !== false) {
          await notifyTelegram(newRequest.id);
        }
      }

      // Save request items and auto-create nomenclature
      if (newRequest && requestItems.length > 0 && currentOrgId) {
        try {
          // Save items to request_items table
          const itemsToInsert = requestItems
            .filter(item => item.name.trim())
            .map(item => ({
              request_id: newRequest.id,
              organization_id: currentOrgId,
              article: item.article || null,
              name: item.name,
              quantity: item.quantity || 1,
              unit: item.unit || "шт",
              price: item.price ?? 0,
            }));

          if (itemsToInsert.length > 0) {
            const { error: itemsError } = await supabase.from("request_items").insert(itemsToInsert);
            if (itemsError) throw itemsError;
          }

          // Auto-create nomenclature entries for items with article
          for (const item of data.ai_intake_used ? [] : requestItems) {
            if (!item.article || !item.name.trim()) continue;

            // Build query to check for existing nomenclature
            let existingQuery = supabase
              .from("warehouse_products")
              .select("id")
              .eq("article", item.article)
              .eq("organization_id", currentOrgId);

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
                organization_id: currentOrgId,
              });
            }
          }
          queryClient.invalidateQueries({ queryKey: ["warehouse-products"] });
        } catch (itemsError: any) {
          attachmentsFailed = true;
          toast({
            title: "Заявка создана, но позиции не сохранены",
            description: "Откройте заявку и добавьте позиции в разделе «Позиции».",
            variant: "destructive",
          });
        }
      }

      // Auto-add new contractor to suppliers
      if (!data.ai_intake_used && data.contractor?.trim() && currentOrgId) {
        try {
          const contractorName = data.contractor.trim();
          const { data: existingSupplier } = await supabase
            .from("suppliers")
            .select("id")
            .eq("name", contractorName)
            .eq("organization_id", currentOrgId)
            .maybeSingle();

          if (!existingSupplier) {
            const { data: { user: currentUser } } = await supabase.auth.getUser();
            if (currentUser) {
              await supabase.from("suppliers").insert({
                name: contractorName,
                organization_id: currentOrgId,
                created_by: currentUser.id,
                category: "Другое",
                status: "Активный",
              });
              queryClient.invalidateQueries({ queryKey: ["suppliers", currentOrgId] });
            }
          }
        } catch {
          // Non-critical
        }
      }

      queryClient.invalidateQueries({ queryKey: ["requests"] });
      queryClient.invalidateQueries({ queryKey: ["director-invoices", currentOrgId] });
      queryClient.invalidateQueries({ queryKey: ["request-stats"] });

      form.reset();
      setPhotoFiles([]);
      setDocumentFiles([]);
      setOffers([]);
      setRequestItems([]);
      clearDraft();
      if(startAiAfterSave.current && newRequest && !attachmentsFailed){
        startAiAfterSave.current=false;
        try{
          const {error:agentError}=await supabase.functions.invoke("procurement-agent",{
            body:{action:"start",organizationId:currentOrgId,requestId:newRequest.id,publicQuery:"",approved:false}
          });
          if(agentError)throw agentError;
          navigate("/intelligence",{state:{requestIds:[newRequest.id]}});
        }catch{
          toast({title:"Заявка создана",description:"Не удалось запустить AI. Откройте заявку и повторите отработку.",variant:"destructive"});
        }
      }
      
      if (onOpenChange) {
        onOpenChange(false);
      } else {
        setInternalOpen(false);
      }
    } catch (error: any) {
      toast({
        title: "Не удалось создать заявку",
        description: "Повторите сохранение. Если ошибка повторится, обратитесь к администратору.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Auto-scroll to focused input on mobile
  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (isMobile) {
      setTimeout(() => {
        e.target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }, 300);
    }
  };

  const handleOpenAutoFocus = (event: Event) => {
    if (!isMobile) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
  };

  const formContent = (
    <Form {...form}>
      <form
        id={formId}
        onSubmit={form.handleSubmit(onSubmit, revealRequestErrors)}
        className="request-form-stack"
        onFocus={handleInputFocus as any}
      >
        
        
        <section id="req-sec-main" data-request-section="req-sec-main" className="request-top">
        <ContextSection
              items={requestItems} onItemsChange={setRequestItems} onIntakeFile={addDocumentFile}
              organizationId={currentOrgId}
              objectNames={Object.fromEntries((objectsData || []).map(o => [o.id, o.name]))}
          ref={descriptionRef}
          form={form} 
          draftSaveState={draftSaveState}
          autoFocus={false}
        />

        {/* 2. Основные поля сразу после описания */}
        <CoreParamsSection
          priorities={priorities}
          form={form}
          objectsData={objectsData}
          currentOrgId={currentOrgId}
          showProjectField
          objectRequired
        />

        {/* 3. Статус и исполнитель видимы без прокрутки */}
        <StatusResponsiblesSection
          form={form}
          statuses={statuses}
          priorities={priorities}
          applicants={applicants}
          executors={executors}
          currentOrgId={currentOrgId}
          onStatusChange={status => {
            if (status !== "Доставлено") return true;
            toast({ title: "Необходимо осуществить приёмку", description: "Сначала создайте заявку, затем откройте приёмку." });
            return false;
          }}
        />

        <RequestJustification form={form} />
        {/* 4. Счёт и оплата */}
        </section>
        {isOfferStatus(form.watch("status")) ? (
          <RequestOffersSection offers={offers} onChange={setOffers} onBusyChange={setRecognizingOffers} disabled={isSubmitting} />
        ) : (
        <FinanceSection
          availabilityRequired={false}
          form={form}
          suppliers={suppliers}
          recentContractors={recentContractors}
          invoiceFile={documentFiles[documentFiles.length - 1] || null}
          items={requestItems}
          onItemsChange={setRequestItems}
          onInvoiceSelected={addDocumentFile}
        />
        )}

        {/* 5. Позиции заполняются вручную или существующим OCR счёта */}
        <RequestItemsSection
          items={requestItems}
          onItemsChange={setRequestItems}
          onInvoiceSelected={addDocumentFile}
        />

        {/* 7. Logistics: Availability, TK, Dates, TTN */}
        <LogisticsSection
          hasInvoiceFile={hasInvoiceFile}
          form={form}
          recentTransportCompanies={recentTransportCompanies}
          organizationId={currentOrgId}
        />

        {/* 8. Files — always visible */}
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
              label="Фото"
              hint="до 5 МБ · 10 файлов"
              icon="image"
              maxSizeMB={5}
              maxFiles={10}
              attachmentsBelow
            />
            <MultiFileDropZone
              accept={requestDocumentAccept}
              files={documentFiles}
              onFilesChange={setDocumentFiles}
              label="Документы"
              hint="до 10 МБ · 10 файлов"
              icon="document"
              maxSizeMB={10}
              maxFiles={10}
              attachmentsBelow
            />
          </div>
        </FormSectionCard>

        {/* 9. Additional (Collapsed by default): ZRS */}
        <AdditionalSection
          form={form}
          formValues={formValues}
          objectsData={objectsData}
          photoFiles={photoFiles}
          setPhotoFiles={setPhotoFiles}
          documentFiles={documentFiles}
          setDocumentFiles={setDocumentFiles}
          organizationId={currentOrgId}
        />
      </form>
    </Form>
  );

  const desktopActions = (
    <div className="request-form-actions shrink-0 sticky bottom-0 z-10 flex justify-end gap-2 border-t bg-card px-6 py-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => handleOpenChange(false)}
        disabled={isSubmitting}
      >
        Отмена
      </Button>
      {canUseAi && <Button type="button" variant="outline" disabled={recognizingOffers || isSubmitting}
        onClick={()=>{startAiAfterSave.current=true;void form.handleSubmit(onSubmit, revealRequestErrors)();}}>Создать и начать отработку</Button>}
      <Button type="submit" form={formId} disabled={recognizingOffers || isSubmitting} onClick={()=>{startAiAfterSave.current=false;}}>
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Создать заявку
      </Button>
    </div>
  );


  const mobileActions = (
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => handleOpenChange(false)}
        disabled={isSubmitting}
        className="w-full"
      >
        Отмена
      </Button>
      {canUseAi && <Button type="button" variant="outline" disabled={recognizingOffers || isSubmitting}
        onClick={()=>{startAiAfterSave.current=true;void form.handleSubmit(onSubmit, revealRequestErrors)();}}>Создать и начать отработку</Button>}
      <Button type="submit" form={formId} disabled={recognizingOffers || isSubmitting} className="w-full" onClick={()=>{startAiAfterSave.current=false;}}>
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Создать заявку
      </Button>
    </div>
  );

  // Exit warning dialog
  const exitWarningDialog = (
    <AlertDialog open={showExitWarning} onOpenChange={setShowExitWarning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning" />
            Несохранённые изменения
          </AlertDialogTitle>
          <AlertDialogDescription>
            У вас есть несохранённые данные в форме. Если вы закроете форму, черновик будет сохранён локально и восстановлен при следующем открытии.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={cancelClose}>
            Продолжить редактирование
          </AlertDialogCancel>
          <AlertDialogAction onClick={confirmClose} className="bg-destructive hover:bg-destructive/90">
            Закрыть и сбросить
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (isMobile) {
    return (
      <>
        {exitWarningDialog}
        <Sheet open={open} onOpenChange={handleOpenChange}>
          <DrawerTrigger asChild>{children}</DrawerTrigger>
          <SheetContent
            side="bottom"
            className="request-form-redesign p-0 mt-0 h-[100dvh] max-h-[100dvh] w-full max-w-full rounded-t-xl flex flex-col"
            tabIndex={-1}
            onOpenAutoFocus={handleOpenAutoFocus}
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <SheetHeader className="text-left border-b pb-3 pt-3 pl-4 pr-14 flex-shrink-0 flex-row items-center justify-between space-y-0">
              <SheetTitle>Новая заявка</SheetTitle>
            </SheetHeader>
            <RequestFormNav />
            <SheetDescription className="sr-only">Заполните форму для создания заявки</SheetDescription>
            <div
              className="request-form-body flex-1 min-h-0 w-full max-w-full overflow-y-auto overscroll-contain overflow-x-hidden p-3 pb-[calc(6rem+env(safe-area-inset-bottom))]"
            >

              {formContent}
            </div>
            <div className="request-form-actions shrink-0 border-t bg-background/95 backdrop-blur px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {mobileActions}
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <>
      {exitWarningDialog}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>{children}</DialogTrigger>
        <DialogContent className="request-form-redesign request-form-window flex flex-col overflow-hidden p-0 gap-0">
          <DialogHeader className="request-form-header shrink-0 px-6 pt-6 pb-4 pr-16 text-left">
            <DialogTitle>Новая заявка</DialogTitle>
            <DialogDescription>
              Заполните поля со звёздочкой. Файл счёта можно прикрепить позже.
            </DialogDescription>
          </DialogHeader>
          <RequestFormNav />
          <div className="request-form-body flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5">
            {formContent}
          </div>
          {desktopActions}
        </DialogContent>

      </Dialog>
    </>
  );
};
