/** Manual percentages are whole numbers in the inclusive 0–100 range. */
export function parseManualPaymentPercent(value: string): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null;
  const percent = Number(value);
  return percent >= 0 && percent <= 100 ? percent : null;
}