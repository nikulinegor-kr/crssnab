type Identity = { supplier_inn?: unknown; invoice_number?: unknown; invoice_date?: unknown; total_amount?: unknown };
const numberKey = (value: unknown) => typeof value === "string"
  ? value.trim().replace(/^№\s*/, "").replace(/\s+/g, "").toLocaleUpperCase("ru") : "";
export function invoiceIdentity(value: Identity) {
  const inn = typeof value.supplier_inn === "string" && /^\d{10}(\d{2})?$/.test(value.supplier_inn)
    ? value.supplier_inn : null;
  const number = numberKey(value.invoice_number);
  const date = typeof value.invoice_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.invoice_date)
    ? value.invoice_date : null;
  return inn && number ? { inn, number, date } : null;
}
export function possibleInvoiceDuplicate(a: Identity, b: Identity) {
  const x = invoiceIdentity(a), y = invoiceIdentity(b);
  if (!x || !y || x.inn !== y.inn || x.number !== y.number) return null;
  if (x.date && y.date && x.date !== y.date) return null;
  return x.date && y.date ? "same_identity" : "date_unknown";
}
