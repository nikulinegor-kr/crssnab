export function accountingStatusError(error: unknown): string | undefined {
  const rejection = error as { code?: string; message?: string } | null;
  if (rejection?.code === "23514" && rejection.message?.startsWith("Для статуса «Счёт в бухгалтерии»")) {
    return "Укажите поставщика, номер счёта и сумму больше нуля в разделе «Счета».";
  }
}
