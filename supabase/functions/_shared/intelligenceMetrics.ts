// Calendar-date comparison; UTC is explicit until organization timezone is configured.
const closed = new Set(["Выполнено", "Доставлено", "Закрыто", "Отменено", "Отмена"]);
export function intelligenceDeliveryOverdue(request: {
  status: string; planned_delivery_date?: string | null; delivery_date?: string | null; actual_arrival_date?: string | null;
}, today: string): boolean {
  if (closed.has(request.status) || request.actual_arrival_date) return false;
  const planned = request.planned_delivery_date || request.delivery_date;
  if (!planned || !/^\d{4}-\d{2}-\d{2}/.test(planned)) return false;
  return planned.slice(0,10) < today;
}
