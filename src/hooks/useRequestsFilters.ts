import { useAuthUserId } from "./useOrgMembership";
import { isMyOpenRequest } from "@/lib/personalCabinet";
import { isRecentArrival } from "@/lib/requestArrivals";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Request } from "@/hooks/useRequests";
import { addDays, startOfToday, isBefore, isAfter } from "date-fns";
import { isStale, isOpenRequest, isOverdueDelivery } from "@/lib/requestStaleness";
import { isOverdue, isUnpaid } from "@/lib/requestAttention";
import { REQUEST_URL_FILTER_KEYS, requestUrlFilterKey, requestUrlFilterDescription } from "@/lib/executivePanel";

export type SpecialDateFilter = 
  | "deliveredLast7Days" 
  | "upcomingNext7Days" 
  | "overdue" 
  | "stale" 
  | "deliveryToday" 
  | "overdueDelivery" 
  | "overdueShipment"
  | "unpaid" 
  | "paid" 
  | "invoiced"
  | null;

export interface RequestFilters {
  searchQuery: string;
  statusFilter: string[];
  priorityFilter: string;
  yearFilter: string;
  applicantFilter: string;
  executorFilter: string;
  hideDelivered: boolean;
  specialDateFilter: SpecialDateFilter;
  objectFilter: string;
  transportCompanyFilter: string;
}

export const STATUSES = [
  "Новая заявка",
  "На согласовании",
  "КП",
  "Счёт",
  "Счёт в Бухгалтерии",
  "В оплату",
  "В ТО",
  "На доработке",
  "В работе",
  "Готов к отгрузке",
  "В пути",
  "Доставлено в ТК",
  "Доставлено",
  "Выполнено",
];

export const PRIORITIES = ["Аварийно", "Планово", "Приоритетно"];

export const DEFAULT_YEARS = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];
const CURRENT_YEAR = new Date().getFullYear().toString();
const FINAL_STATUSES = ["Доставлено", "Выполнено", "Отменено", "Закрыто"];

const FILTERS_STORAGE_KEY = "requests_filters";

export const getStatusColor = (status: string) => {
  switch (status.trim().replace(/\s+/g, " ")) {
    case "Новая заявка":
      return "#6b7280"; // Серый (нейтральный)
    case "В работе":
      return "#eab308"; // Жёлтый
    case "На согласовании":
      return "#8b5cf6"; // Фиолетовый
    case "КП":
      return "#a855f7"; // Светло-фиолетовый
    case "Счёт":
    case "Счёт в бухгалтерии":
    case "Счёт в Бухгалтерии":
      return "#a78bfa"; // Серо-фиолетовый
    case "Оплачено":
      return "#3b82f6"; // Сине-голубой
    case "Готов к отгрузке":
      return "#93c5fd"; // Бледно-синий
    case "В пути":
      return "#22c55e"; // Зелёный
    case "Доставлено в ТК":
      return "#16a34a"; // Тёмно-зелёный
    case "Доставлено":
      return "#10b981"; // Изумрудный
    case "Выполнено":
      return "#15803d"; // Очень тёмно-зелёный
    default:
      return customStatusColors.get(status?.trim()) || "#6b7280";
  }
};

const customStatusColors = new Map<string, string>();
export const registerCustomStatusColors = (list: { name: string; color: string | null }[]) => {
  list.forEach((s) => s.color && customStatusColors.set(s.name, s.color));
};

export const getPriorityColor = (priority: string) => {
  switch (priority) {
    case "Аварийно":
      return "#ef4444";
    case "Приоритетно":
      return "#f97316";
    case "Планово":
      return "#3b82f6";
    default:
      return "#6b7280";
  }
};

const loadFiltersFromStorage = (): Partial<RequestFilters> | null => {
  try {
    const stored = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error("Failed to load filters from storage:", e);
  }
  return null;
};

const saveFiltersToStorage = (filters: RequestFilters) => {
  try {
    localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch (e) {
    console.error("Failed to save filters to storage:", e);
  }
};

// Full-text search across all request fields
const matchesFullTextSearch = (request: Request, query: string): boolean => {
  if (!query.trim()) return true;
  
  const searchLower = query.toLowerCase();
  
  // Search across all text fields
  const searchableFields = [
    request.description,
    request.request_number,
    request.applicant,
    request.executor,
    request.contractor,
    request.invoice_number,
    request.transport_company,
    request.waybill_number,
    request.comments,
    request.status,
    request.priority,
    request.availability_delivery_time,
    (request as any).equipment_display,
    (request as any).equipment_plate,
  ];
  
  return searchableFields.some(field => 
    field?.toLowerCase().includes(searchLower)
  );
};

export const useRequestsFilters = (
  requests: Request[] | undefined,
  activeTab: string
) => {
  const { data: authUserId } = useAuthUserId();
  const [searchParams, setSearchParams] = useSearchParams();
  const mineOnly = searchParams.get("mine") === "1";
  const urlFilterKey = requestUrlFilterKey(searchParams);
  const hasUrlFilters = Boolean(urlFilterKey);
  const appliedUrlKey = useRef<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  
  // Load saved filters from localStorage on init
  const savedFilters = useMemo(() => loadFiltersFromStorage(), []);
  
  // Search text is intentionally NOT restored between sessions
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>(savedFilters?.statusFilter || []);
  const [priorityFilter, setPriorityFilter] = useState(savedFilters?.priorityFilter || "all");
  const [yearFilter, setYearFilter] = useState(CURRENT_YEAR);
  const [applicantFilter, setApplicantFilter] = useState(savedFilters?.applicantFilter || "all");
  const [executorFilter, setExecutorFilter] = useState(savedFilters?.executorFilter || "all");
  const [hideDelivered, setHideDelivered] = useState(savedFilters?.hideDelivered ?? true);
  const [phaseMode, setPhaseMode] = useState<boolean>(true);
  useEffect(() => {
    const h = (e: Event) => setPhaseMode(Boolean((e as CustomEvent).detail));
    window.addEventListener("requests-group-by-phase-change", h);
    return () => window.removeEventListener("requests-group-by-phase-change", h);
  }, []);
  const [objectFilter, setObjectFilter] = useState(savedFilters?.objectFilter || "all");
  const [transportCompanyFilter, setTransportCompanyFilter] = useState(savedFilters?.transportCompanyFilter || "all");
  const [specialDateFilter, setSpecialDateFilter] = useState<SpecialDateFilter>(null);
  const [extraYears, setYears] = useState<string[]>([]);
  const years = useMemo(() => {
    const set = new Set<string>([...extraYears, CURRENT_YEAR, String(Number(CURRENT_YEAR) + 1)]);
    requests?.forEach((r) => {
      const y = (r.request_date || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [requests, extraYears]);

  // Save filters to localStorage whenever they change (exclude specialDateFilter as it's temporary)
  useEffect(() => {
    if (hasUrlFilters || appliedUrlKey.current !== urlFilterKey) return;
    const currentFilters = {
      searchQuery: "",
      statusFilter,
      priorityFilter,
      yearFilter,
      applicantFilter,
      executorFilter,
      hideDelivered,
      objectFilter,
      transportCompanyFilter,
    };
    saveFiltersToStorage(currentFilters as RequestFilters);
  }, [statusFilter, priorityFilter, yearFilter, applicantFilter, executorFilter, hideDelivered, objectFilter, transportCompanyFilter, hasUrlFilters, urlFilterKey]);

  // Apply filters from URL params on mount — reset ALL filters first so dashboard links work cleanly
  useEffect(() => {
    if (appliedUrlKey.current === urlFilterKey) return;
    const previousKey = appliedUrlKey.current;
    appliedUrlKey.current = urlFilterKey;
    if (!hasUrlFilters) {
      if (previousKey) {
        const saved = loadFiltersFromStorage();
        setSearchQuery(saved?.searchQuery || "");
        setStatusFilter(saved?.statusFilter || []);
        setPriorityFilter(saved?.priorityFilter || "all");
        setYearFilter(saved?.yearFilter || CURRENT_YEAR);
        setApplicantFilter(saved?.applicantFilter || "all");
        setExecutorFilter(saved?.executorFilter || "all");
        setObjectFilter(saved?.objectFilter || "all");
        setTransportCompanyFilter(saved?.transportCompanyFilter || "all");
        setHideDelivered(saved?.hideDelivered ?? true);
        setSpecialDateFilter(null);
        setOpenOnly(false);
      }
      return;
    }
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const isNew = searchParams.get("new");
    const filter = searchParams.get("filter") as SpecialDateFilter | null;
    const paymentStatus = searchParams.get("payment_status");

    // If any URL param is present, reset everything to defaults first
    if (hasUrlFilters) {
      setSearchQuery("");
      setStatusFilter([]);
      setPriorityFilter("all");
      setYearFilter("all");
      setApplicantFilter("all");
      setExecutorFilter("all");
      setObjectFilter(searchParams.get("object") || "all");
      setOpenOnly(searchParams.get("open") === "1");
      setTransportCompanyFilter("all");
      setHideDelivered(false);
      setSpecialDateFilter(null);
    }


    if (status) {
      if (status.startsWith("!")) {
        const excludeStatus = status.substring(1);
        if (excludeStatus === "Доставлено") {
          setHideDelivered(true);
        }
      } else {
        setStatusFilter(status.split(","));
      }
    }
    if (priority) {
      setPriorityFilter(priority);
    }
    if (isNew === "true") {
      setYearFilter(new Date().getFullYear().toString());
    }
    if (filter) {
      setSpecialDateFilter(filter);
    }
    if (paymentStatus) {
      // Map payment_status to the appropriate special filter
      if (paymentStatus === "unpaid") setSpecialDateFilter("unpaid");
      else if (paymentStatus === "paid") setSpecialDateFilter("paid");
      else if (paymentStatus === "partial") setSpecialDateFilter("invoiced");
    }
  }, [urlFilterKey, hasUrlFilters, searchParams]);

  const urlContractor = searchParams.get("contractor")?.trim().toLowerCase();
  const filteredRequests = useMemo(() => {
    const today = startOfToday();
    const sevenDaysAgo = addDays(today, -7);
    const sevenDaysFromNow = addDays(today, 7);
    
    return requests?.filter((request) => {
      if (urlContractor && request.contractor?.trim().toLowerCase() !== urlContractor) return false;
      if (mineOnly && !isMyOpenRequest(request, authUserId ?? null)) return false;
      if (openOnly && !isOpenRequest(request)) return false;
      // Special date filter
      if (specialDateFilter === "deliveredLast7Days") {
        if (request.status !== "Доставлено" || !request.delivery_date) return false;
        const deliveryDate = new Date(request.delivery_date);
        if (!(isAfter(deliveryDate, sevenDaysAgo) && isBefore(deliveryDate, addDays(today, 1)))) return false;
      }
      
      if (specialDateFilter === "upcomingNext7Days") {
        if (request.status === "Доставлено" || !request.delivery_date) return false;
        const deliveryDate = new Date(request.delivery_date);
        if (!(isAfter(deliveryDate, addDays(today, -1)) && isBefore(deliveryDate, addDays(sevenDaysFromNow, 1)))) return false;
      }

      if (specialDateFilter === "overdue") {
        if (!isOverdue(request, today)) return false;
      }

      if (specialDateFilter === "stale") {
        if (!isStale(request, today)) return false;
      }

      if (specialDateFilter === "deliveryToday") {
        if (request.status === "Доставлено" || request.status === "Выполнено") return false;
        if (!request.delivery_date) return false;
        const dd = new Date(request.delivery_date);
        if (dd.toDateString() !== today.toDateString()) return false;
      }

      if (specialDateFilter === "overdueDelivery") {
        if (!isOverdueDelivery(request, today)) return false;
      }

      if (specialDateFilter === "overdueShipment") {
        const shipDate = (request as any).shipment_date;
        if (!shipDate) return false;
        if (["В пути", "Доставлено", "Доставлено в ТК", "Выполнено", "Отменено", "Закрыто"].includes(request.status)) return false;
        if (!isBefore(new Date(shipDate), today)) return false;
      }

      if (specialDateFilter === "unpaid") {
        if (!isUnpaid(request)) return false;
      }

      if (specialDateFilter === "paid") {
        if (request.status === "Доставлено" || request.status === "Выполнено") return false;
        const pct = (request as any).payment_percent ?? request.payment_percentage ?? 0;
        if (!(pct >= 100)) return false;
      }

      if (specialDateFilter === "invoiced") {
        if (request.status !== "Счёт в Бухгалтерии") return false;
      }
      
      // Full-text search across all fields
      const matchesSearch = matchesFullTextSearch(request, searchQuery);
      const matchesStatus =
        statusFilter.length === 0 || statusFilter.includes((request.status ?? "").trim().replace(/\s+/g, " "));
      const matchesPriority =
        priorityFilter === "all" || request.priority === priorityFilter;
      const matchesYear = (() => {
        if (yearFilter === "all") return true;
        const y = parseInt((request.request_date || request.created_at || "").slice(0, 4), 10);
        const sel = parseInt(yearFilter, 10);
        if (!y || !sel) return true;
        if (y === sel) return true;
        // Неотработанные заявки прошлых лет переходят в следующие годы
        return y < sel && !FINAL_STATUSES.includes(request.status);
      })();
      const matchesApplicant =
        applicantFilter === "all" || request.applicant === applicantFilter;
      const matchesExecutor =
        executorFilter === "all" || request.executor === executorFilter;
      const matchesDelivered =
        activeTab === "archived"
          ? true
          : statusFilter.includes("Доставлено")
            ? true
            : specialDateFilter === "deliveredLast7Days"
              ? true
              : !hideDelivered || request.status !== "Доставлено" || (phaseMode && isRecentArrival(request));
      const matchesObject =
        objectFilter === "all" || request.object_id === objectFilter;
      const matchesTransportCompany =
        transportCompanyFilter === "all" || (request.transport_company?.trim().toLowerCase() === transportCompanyFilter.trim().toLowerCase());
      return (
        matchesSearch &&
        matchesStatus &&
        matchesPriority &&
        matchesYear &&
        matchesApplicant &&
        matchesExecutor &&
        matchesDelivered &&
        matchesObject &&
        matchesTransportCompany
      );
    });
  }, [
    requests,
    openOnly,
    mineOnly,
    authUserId,
    searchQuery,
    statusFilter,
    priorityFilter,
    yearFilter,
    applicantFilter,
    executorFilter,
    hideDelivered,
    activeTab,
    specialDateFilter,
    objectFilter,
    transportCompanyFilter,
    urlContractor,
    phaseMode,
  ]);

  const uniqueApplicants = useMemo(() => {
    return Array.from(
      new Set(requests?.map((r) => r.applicant).filter(Boolean))
    ).sort() as string[];
  }, [requests]);

  const uniqueExecutors = useMemo(() => {
    return Array.from(
      new Set(requests?.map((r) => r.executor).filter(Boolean))
    ).sort() as string[];
  }, [requests]);

  const uniqueTransportCompanies = useMemo(() => {
    const companies = requests?.map((r) => r.transport_company).filter((c): c is string => !!c && c.trim().length > 0) || [];
    // Normalize: group by lowercased+trimmed, pick the most frequent original form
    const normalizedMap = new Map<string, Map<string, number>>();
    for (const c of companies) {
      const key = c.trim().toLowerCase();
      if (!normalizedMap.has(key)) normalizedMap.set(key, new Map());
      const variants = normalizedMap.get(key)!;
      variants.set(c.trim(), (variants.get(c.trim()) || 0) + 1);
    }
    const result: string[] = [];
    for (const variants of normalizedMap.values()) {
      // Pick variant with highest count
      let best = "";
      let bestCount = 0;
      for (const [variant, count] of variants) {
        if (count > bestCount) { best = variant; bestCount = count; }
      }
      result.push(best);
    }
    return result.sort();
  }, [requests]);

  const selectAllStatuses = useCallback(() => {
    if (statusFilter.length === STATUSES.length) {
      setStatusFilter([]);
    } else {
      setStatusFilter([...STATUSES]);
    }
  }, [statusFilter.length]);

  const addYear = useCallback((newYear: string) => {
    const trimmedYear = newYear.trim();
    if (trimmedYear && !years.includes(trimmedYear)) {
      setYears(prev => [...prev, trimmedYear].sort());
      return true;
    }
    return false;
  }, [years]);

  const applyFilters = useCallback((filters: Partial<RequestFilters>) => {
    if (filters.searchQuery !== undefined) setSearchQuery(filters.searchQuery);
    if (filters.statusFilter !== undefined) setStatusFilter(filters.statusFilter);
    if (filters.priorityFilter !== undefined) setPriorityFilter(filters.priorityFilter);
    if (filters.yearFilter !== undefined) setYearFilter(filters.yearFilter);
    if (filters.applicantFilter !== undefined) setApplicantFilter(filters.applicantFilter);
    if (filters.executorFilter !== undefined) setExecutorFilter(filters.executorFilter);
    if (filters.hideDelivered !== undefined) setHideDelivered(filters.hideDelivered);
    if (filters.objectFilter !== undefined) setObjectFilter(filters.objectFilter);
    if (filters.transportCompanyFilter !== undefined) setTransportCompanyFilter(filters.transportCompanyFilter);
  }, []);

  const clearUrlFilters = useCallback(() => {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      for (const key of REQUEST_URL_FILTER_KEYS) next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const clearFilters = useCallback(() => {
    if (hasUrlFilters) {
      appliedUrlKey.current = "";
      clearUrlFilters();
    }
    setOpenOnly(false);
    setSearchQuery("");
    setStatusFilter([]);
    setPriorityFilter("all");
    setYearFilter("all");
    setApplicantFilter("all");
    setExecutorFilter("all");
    setHideDelivered(false);
    setSpecialDateFilter(null);
    setObjectFilter("all");
    setTransportCompanyFilter("all");
  }, [hasUrlFilters, clearUrlFilters]);

  const currentFilters: RequestFilters = {
    searchQuery,
    statusFilter,
    priorityFilter,
    yearFilter,
    applicantFilter,
    executorFilter,
    hideDelivered,
    specialDateFilter,
    objectFilter,
    transportCompanyFilter,
  };

  return {
    hasUrlFilters,
    urlFilterDescription: requestUrlFilterDescription(searchParams, (requests?.find(r => r.object_id === searchParams.get("object")) as (Request & { object_name?: string | null }) | undefined)?.object_name || undefined),
    clearUrlFilters,
    // State
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    priorityFilter,
    setPriorityFilter,
    yearFilter,
    setYearFilter,
    applicantFilter,
    setApplicantFilter,
    executorFilter,
    setExecutorFilter,
    hideDelivered,
    setHideDelivered,
    specialDateFilter,
    setSpecialDateFilter,
    objectFilter,
    setObjectFilter,
    transportCompanyFilter,
    setTransportCompanyFilter,
    years,
    
    // Computed
    filteredRequests,
    uniqueApplicants,
    uniqueExecutors,
    uniqueTransportCompanies,
    currentFilters,
    
    // Actions
    selectAllStatuses,
    addYear,
    applyFilters,
    clearFilters,
  };
};
