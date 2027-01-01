import type { Json } from "@/integrations/supabase/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadRequestList } from "@/lib/requestListLoading";

export interface Request {
  id: string;
  request_number: string;
  request_date: string;
  description: string;
  applicant_justification?: string | null;
  status: string;
  priority: string;
  applicant: string | null;
  applicant_user_id: string | null;
  created_by?: string | null;
  executor: string | null;
  object_id: string | null;
  estimated_delivery_days: number | null;
  order_days: number | null;
  availability_delivery_time: string | null;
  contractor: string | null;
  invoice_number: string | null;
  amount: number;
  payment_percentage: number;
  payment_percent: number;
  payment_status: string;
  shipment_date: string | null;
  delivery_date: string | null;
  planned_delivery_date?: string | null;
  actual_arrival_date?: string | null;
  transport_company: string | null;
  waybill_number: string | null;
  comments: string | null;
  photo_url: string | null;
  document_url: string | null;
  photo_urls: string[] | null;
  document_urls: string[] | null;
  commercial_offers?: Json;
  organization_id: string | null;
  created_at: string;
  updated_at: string;
  archived: boolean;
  received_by?: string | null;
}

// Keep list loading separate from volatile delivery/integration metadata that no list consumer reads.
// Full request dialogs still receive every field used by their forms, while PostgREST no longer serializes SELECT *.
const REQUEST_LIST_SELECT = [
  "id", "request_number", "request_date", "description", "applicant_justification", "status", "priority",
  "applicant", "applicant_user_id", "created_by", "executor", "object_id",
  "estimated_delivery_days", "order_days", "availability_delivery_time", "contractor",
  "invoice_number", "invoice_number_2", "invoice_number_3", "invoice_date",
  "amount", "amount_2", "amount_3", "payment_percentage", "payment_percent",
  "payment_status", "payment_date", "shipment_date", "delivery_date",
  "planned_delivery_date", "actual_arrival_date", "transport_company", "waybill_number",
  "comments", "photo_url", "document_url", "photo_urls", "document_urls", "commercial_offers",
  "organization_id", "created_at", "updated_at", "archived", "received_by",
  "equipment_id", "parent_request_id", "is_project", "product_id", "warehouse_id",
  "quantity", "unit", "operation_type", "reserve_on_warehouse",
  "request_objects(id,name)", "equipment(id,brand,model,plate_number,vin)",
].join(",");

export const useRequests = (showArchived: boolean = false, enabled: boolean = true, progressive: boolean = false) => {
  const queryClient = useQueryClient();
  const orgId =
    typeof window !== "undefined"
      ? localStorage.getItem("currentOrganizationId")
      : null;

  const previewKey = ["request-list-preview", showArchived, orgId];
  const preview = useQuery({
    queryKey: previewKey,
    queryFn: async () => [] as Request[],
    enabled: false,
    gcTime: 10 * 60_000,
  });
  const query = useQuery({
    queryKey: ["requests", showArchived, orgId],
    enabled,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const buildQuery = () => {
        let query = supabase
          .from("requests")
          .select(REQUEST_LIST_SELECT)
          .eq("archived", showArchived)
          .eq("is_project", false);
        if (orgId) query = query.eq("organization_id", orgId);
        return query.order("created_at", { ascending: false }).order("id", { ascending: false }).abortSignal(signal);
      };

      const mapRows = (rows: any[]) => rows.map((r: any) => ({
        ...r,
        object_name: r.request_objects?.name || null,
        equipment_display: r.equipment
          ? [r.equipment.brand, r.equipment.model].filter(Boolean).join(" ")
          : null,
        equipment_plate: r.equipment?.plate_number || null,
      })) as (Request & { object_name: string | null; equipment_display: string | null; equipment_plate: string | null })[];
      const allData = await loadRequestList<any>(async (from, to) => {
        const result = await buildQuery().range(from, to);
        if (result.error) throw result.error;
        return result.data || [];
      }, progressive ? rows => queryClient.setQueryData(previewKey, mapRows(rows)) : undefined);
      return mapRows(allData);
    },
  });
  // Never put partial rows in the shared complete-list cache used by reports.
  const data = query.data ?? (progressive ? preview.data : undefined);
  return {
    ...query,
    data,
    isLoading: query.isLoading && !data,
    isComplete: query.data !== undefined,
  };
};


export const useRequestStats = () => {
  const orgId =
    typeof window !== "undefined"
      ? localStorage.getItem("currentOrganizationId")
      : null;

  return useQuery({
    queryKey: ["request-stats", orgId],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      // Server-side counts only — no full-table download.
      const today = new Date().toISOString().split("T")[0];
      const base = () => {
        const q = supabase.from("requests").select("id", { count: "exact", head: true });
        return orgId ? q.eq("organization_id", orgId) : q;
      };

      const [t, n, e, c] = await Promise.all([
        base(),
        base().gte("created_at", `${today}T00:00:00Z`),
        base().eq("priority", "Аварийно"),
        base().eq("status", "Доставлено"),
      ]);
      const err = t.error || n.error || e.error || c.error;
      if (err) throw err;
      return {
        total: t.count ?? 0,
        newToday: n.count ?? 0,
        emergency: e.count ?? 0,
        completed: c.count ?? 0,
      };
    },
  });
};
