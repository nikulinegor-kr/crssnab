import { dec, zero, type Decimal } from "./decimal.ts";

type Data = Record<string, any>;
type Line = { key: string; label: string; quantity: Decimal; net: Decimal };

function readLines(value: unknown, mode: string, rate: Decimal): Line[] {
  if (!Array.isArray(value) || !value.length || value.length > 2000) throw new Error("Нет строк для сравнения.");
  const keys = new Set<string>();
  return value.map((item: Data) => {
    if (!item || typeof item !== "object") throw new Error("Некорректная строка.");
    const identity = typeof item.article === "string" && item.article.trim()
      ? "article:" + item.article.trim().toUpperCase()
      : typeof item.name === "string" && item.name.trim()
        ? "name:" + item.name.trim().toLocaleLowerCase("ru").replace(/\s+/g, " ") : "";
    if (!identity || keys.has(identity)) throw new Error("Неоднозначные позиции.");
    keys.add(identity);
    const quantity = dec(item.quantity), price = dec(item.unit_price);
    const discount = item.discount == null ? zero() : dec(item.discount);
    if (quantity.compare(zero()) <= 0 || price.compare(zero()) < 0 || discount.compare(zero()) < 0)
      throw new Error("Некорректное количество, цена или скидка.");
    if (typeof item.price_includes_vat !== "boolean" && mode === "vat")
      throw new Error("Не указано, включает ли цена НДС.");
    let net = quantity.mul(price).sub(discount);
    if (net.compare(zero()) < 0) throw new Error("Скидка превышает сумму.");
    if (item.price_includes_vat && mode === "vat") net = net.div(dec(1).add(rate));
    return { key: identity, label: String(item.name || item.article).trim(), quantity, net: net.round() };
  });
}

// Compare only explicitly comparable baskets. Differences are signed invoice minus offer.
// Shipping must be represented as a line on both documents if included in the totals.
export function compareInvoiceToOffer(invoice: Data, offer: Data | null | undefined) {
  const unknown = (reason: string) => ({
    status: "undetermined" as const, reason, arithmetic_gross: null, commercial_gross: null,
    overall_gross: null, offer_gross: null, offer_net: null, offer_vat: null, commercial_net: null,
  });
  if (!offer) return unknown("Согласованное КП не указано.");
  try {
    if (!/^[A-Z]{3}$/.test(invoice.currency ?? "") || invoice.currency !== offer.currency)
      return unknown("Валюты отсутствуют или различаются.");
    const mode = invoice.tax?.mode;
    if (!["vat", "vat_zero", "no_vat"].includes(mode) || mode !== offer.tax?.mode)
      return unknown("Налоговые режимы не совпадают или неизвестны.");
    const rate = mode === "vat" ? dec(invoice.tax?.rate).div(dec(100)) : zero();
    if (rate.compare(zero()) < 0 || (mode === "vat" && rate.compare(dec(1)) > 0))
      return unknown("Некорректная ставка НДС.");
    if (mode === "vat" && rate.compare(dec(offer.tax?.rate).div(dec(100))) !== 0)
      return unknown("Ставки НДС различаются.");
    const current = readLines(invoice.items, mode, rate), agreed = readLines(offer.items, mode, rate);
    const byKey = new Map(agreed.map(line => [line.key, line]));
    if (current.length !== agreed.length || current.some(line => {
      const match = byKey.get(line.key);
      return !match || match.quantity.compare(line.quantity) !== 0;
    })) return unknown("Состав или количество позиций различается.");
    const gross = (lines: Line[]) => lines.reduce((total, line) =>
      total.add(line.net).add(line.net.mul(rate).round()), zero());
    const net = (lines: Line[]) => lines.reduce((total, line) => total.add(line.net), zero());
    const currentGross = gross(current), offerGross = gross(agreed);
    const lines = current.map(line => {
      const offered = byKey.get(line.key)!;
      const invoiceGross = line.net.add(line.net.mul(rate).round());
      const offerGross = offered.net.add(offered.net.mul(rate).round());
      return { name: line.label, quantity: line.quantity.fixed(), invoice_net: line.net.fixed(),
        offer_net: offered.net.fixed(), difference_net: line.net.sub(offered.net).fixed(),
        difference_gross: invoiceGross.sub(offerGross).fixed() };
    });
    const offerNet = net(agreed);
    if (invoice.source_totals?.gross == null) return unknown("Итог счёта не указан.");
    const declared = dec(invoice.source_totals.gross);
    return {
      status: "comparable" as const, reason: null,
      arithmetic_gross: declared.sub(currentGross).fixed(),
      commercial_gross: currentGross.sub(offerGross).fixed(),
      overall_gross: declared.sub(offerGross).fixed(),
      offer_gross: offerGross.fixed(),
      offer_net: offerNet.fixed(),
      offer_vat: offerGross.sub(offerNet).fixed(),
      commercial_net: net(current).sub(offerNet).fixed(),
      lines,
    };
  } catch (error) {
    return unknown(error instanceof Error ? error.message : "Недостаточно данных.");
  }
}

// Legacy CRM offers store a total and a basket description, not priced lines.
// A user must explicitly confirm comparable scope and tax treatment.
export function compareInvoiceTotalToOffer(
  invoice: { currency?: unknown; sourceGross?: unknown; calculatedGross?: unknown },
  offer: { currency?: unknown; total?: unknown } | null,
  comparableConfirmed: boolean,
) {
  const unknown = (reason: string) => ({ status: "undetermined" as const, reason });
  if (!comparableConfirmed || !offer) return unknown("Сопоставимость КП не подтверждена.");
  if (typeof invoice.currency !== "string" || !/^[A-Z]{3}$/.test(invoice.currency) ||
      invoice.currency !== offer.currency) return unknown("Валюты отсутствуют или различаются.");
  try {
    const declared = dec(invoice.sourceGross), calculated = dec(invoice.calculatedGross), agreed = dec(offer.total);
    if ([declared, calculated, agreed].some(n => n.compare(zero()) < 0)) return unknown("Суммы должны быть неотрицательными.");
    return { status: "comparable" as const, reason: null, arithmetic_gross: declared.sub(calculated).fixed(),
      commercial_gross: calculated.sub(agreed).fixed(), overall_gross: declared.sub(agreed).fixed() };
  } catch { return unknown("Недостаточно данных для сравнения итогов."); }
}

// Structured offers take precedence. Incompatible lines must not silently
// downgrade to a comparison of totals, even when the user confirmed the scope.
export function compareSavedOffer(invoice: Data, offer: Data | null, calculatedGross: unknown, confirmed: boolean) {
  if (offer && Object.prototype.hasOwnProperty.call(offer, "items")) {
    return compareInvoiceToOffer(invoice, confirmed ? offer : null);
  }
  return compareInvoiceTotalToOffer({
    currency: invoice.currency,
    sourceGross: invoice.source_totals?.gross,
    calculatedGross,
  }, offer as { currency?: unknown; total?: unknown } | null, confirmed);
}
