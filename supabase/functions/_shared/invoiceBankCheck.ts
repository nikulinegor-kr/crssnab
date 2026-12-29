// Compare only well-formed identifiers. Never return bank details or update suppliers.
const digits = (value: unknown, length: number) => {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s/g, "");
  return new RegExp("^\\d{" + length + "}$").test(normalized) ? normalized : null;
};
export function compareInvoiceBankDetails(
  invoice: { bik?: unknown; bank_account?: unknown },
  supplier: { bik?: unknown; bank_account?: unknown } | null,
) {
  if (!supplier) return { status: "undetermined" as const, changed: [] as string[] };
  const changed: string[] = [], missing: string[] = [];
  for (const [field, length] of [["bik",9],["bank_account",20]] as const) {
    const a = digits(invoice[field], length), b = digits(supplier[field], length);
    if (!a || !b) missing.push(field);
    else if (a !== b) changed.push(field);
  }
  return { status: changed.length ? "review" as const : missing.length ? "undetermined" as const : "matched" as const, changed };
}
