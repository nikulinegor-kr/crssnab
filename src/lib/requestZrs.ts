export interface RequestZrsValues {
  request_date?: string | null;
  description?: string | null;
  comments?: string | null;
  applicant_justification?: string | null;
  justification_not_required?: boolean;
  applicant?: string | null;
  priority?: string | null;
  availability_delivery_time?: string | null;
  order_days?: number | null;
  estimated_delivery_days?: number | null;
  payment_percentage?: number | null;
  executor?: string | null;
}

export function buildRequestZrsFields(values: RequestZrsValues, objectName?: string | null): Array<[string, string]> {
  const requestDate = values.request_date
    ? new Date(values.request_date).toLocaleDateString("ru-RU")
    : "-";

  const availability = values.availability_delivery_time?.trim();
  const availabilityLabel = availability === "Под заказ" && values.order_days != null
    ? `${availability} (${values.order_days} дн.)`
    : availability || "-";

  return [
    ["Дата заявки", requestDate],
    ["Объект", objectName || "-"],
    ["Заявка", values.description || "-"],
    ...(values.comments?.trim()
      ? [["Комментарий", values.comments.trim()] satisfies [string, string]] : []),
    ["Заявитель", values.applicant || "-"],
    ...(!values.justification_not_required && values.applicant_justification?.trim()
      ? [["Обоснование заявителя", values.applicant_justification.trim()] satisfies [string, string]] : []),
    ["Приоритет", values.priority || "-"],
    ["Наличие", availabilityLabel],
    ["Срок доставки", values.estimated_delivery_days != null ? `${values.estimated_delivery_days} дн.` : "-"],
    ["Оплата", values.payment_percentage != null ? `${values.payment_percentage}%` : "-"],
    ["Исполнил", values.executor || "-"],
  ];
}

/** Shared lines for the ZRS preview, clipboard text and generated PDF. */
export function buildRequestZrsLines(values: RequestZrsValues, objectName?: string | null): string[] {
  return buildRequestZrsFields(values, objectName).map(([label, value]) => `${label}: ${value}`);
}
