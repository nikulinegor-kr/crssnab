import { useMemo } from "react";
import { Request } from "@/hooks/useRequests";
import { SpecialDateFilter } from "@/hooks/useRequestsFilters";
import { cn } from "@/lib/utils";
import { isOverdue, isStale, isUnpaid } from "@/lib/requestAttention";

interface RequestsMiniDashboardProps {
  requests: Request[] | undefined;
  onFilterClick: (type: "priority" | "status", value: string) => void;
  onSpecialFilterClick: (filter: SpecialDateFilter) => void;
  activeSpecialFilter?: SpecialDateFilter;
  activePriorityFilter?: string;
  activeStatusFilter?: string[];
}

export const RequestsMiniDashboard = ({
  requests,
  onSpecialFilterClick,
  activeSpecialFilter,
}: RequestsMiniDashboardProps) => {
  const metrics = useMemo(() => {
    const all = requests || [];

    return {
      overdue: all.filter((r) => isOverdue(r)).length,
      stale: all.filter((r) => isStale(r)).length,
      unpaid: all.filter((r) => isUnpaid(r)).length,
    };
  }, [requests]);

  const items: Array<{ label: string; count: number; filter: Exclude<SpecialDateFilter, null> }> = [
    { label: "Просрочено", count: metrics.overdue, filter: "overdue" },
    { label: "Без обновлений более 2 дней", count: metrics.stale, filter: "stale" },
    { label: "Ждёт оплаты", count: metrics.unpaid, filter: "unpaid" },
  ];

  return (
    <div className="requests-attention-surface flex min-h-9 flex-wrap items-center gap-2 bg-card px-2 py-1.5">
      <span className="text-[0.8125rem] font-semibold text-foreground">Требует внимания</span>
      <span className="h-4 w-px shrink-0 bg-border" />
      {items.map((item) => {
        const active = activeSpecialFilter === item.filter;
        return (
          <button
            key={item.filter}
            type="button"
            aria-pressed={active}
            onClick={() => onSpecialFilterClick(active ? null : item.filter)}
            className={cn(
              "flex min-h-8 max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[0.8125rem] leading-[1.125rem] transition-colors",
              active
                ? "border-primary bg-primary-soft text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
            <span className={cn("font-numeric font-semibold", item.filter === "overdue" && item.count > 0 && "text-destructive")}>{item.count}</span>
          </button>
        );
      })}
    </div>
  );
};