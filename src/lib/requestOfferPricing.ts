const decimal = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,16}(\.\d{1,8})?$/.test(value);

export interface RequestOfferPricing {
  tax?: { mode: "vat" | "vat_zero" | "no_vat"; rate: string };
  items?: Array<{ article: string; name: string; quantity: string; unit_price: string; discount: string; price_includes_vat: boolean }>;
}

export function extractOfferPricing(data: Record<string, unknown>): RequestOfferPricing {
  const tax = data.tax as { mode?: unknown; rate?: unknown } | null | undefined;
  const mode = tax?.mode;
  if (mode !== "vat" && mode !== "vat_zero" && mode !== "no_vat") return {};
  const rate = mode === "vat" ? tax?.rate : "0";
  if (!decimal(rate) || Number(rate) > 100 || (mode === "vat" && Number(rate) === 0)) return {};
  if (!Array.isArray(data.items) || !data.items.length || data.items.length > 1000) return {};
  const items = [];
  for (const line of data.items) {
    if (!line || typeof line !== "object") return {};
    const article = typeof line.article === "string" ? line.article.trim() : "";
    const name = typeof line.name === "string" ? line.name.trim() : "";
    if ((!article && !name) || article.length > 200 || name.length > 500 ||
        !decimal(line.quantity) || Number(line.quantity) <= 0 || !decimal(line.unit_price) ||
        (line.discount != null && !decimal(line.discount)) ||
        (mode === "vat" && typeof line.price_includes_vat !== "boolean")) return {};
    items.push({
      article, name, quantity: line.quantity as string, unit_price: line.unit_price as string,
      discount: (line.discount ?? "0") as string, price_includes_vat: line.price_includes_vat === true,
    });
  }
  return { tax: { mode, rate }, items };
}
