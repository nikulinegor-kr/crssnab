import { differenceInCalendarDays, format, isValid } from "date-fns";
import type { Request } from "@/hooks/useRequests";
import { getStaleDays } from "@/lib/requestStaleness";
import { pluralRu } from "@/lib/pluralRu";

export function RequestAttentionReason({ request, filter }: { request: Request; filter?: string | null }) {
  if (filter === "stale") {
    const updated = new Date(request.updated_at || request.created_at);
    const days = getStaleDays(request);
    return <span className="block text-xs text-muted-foreground">
      Без обновлений: {days} {pluralRu(days, ["день", "дня", "дней"])}{isValid(updated) && ` · ${format(updated, "dd.MM.yy")}`}
    </span>;
  }
  if (filter === "unpaid") {
    return <span className="block text-xs text-muted-foreground">
      Оплата не отмечена{request.invoice_number ? ` · счёт ${request.invoice_number}` : ""}
    </span>;
  }
  if (filter === "overdue" && request.delivery_date) {
    const days = differenceInCalendarDays(new Date(), new Date(request.delivery_date));
    if (days > 0) return <span className="block text-xs font-medium text-destructive">
      Просрочен приход на {days} {pluralRu(days, ["день", "дня", "дней"])}
    </span>;
  }
  return null;
}
