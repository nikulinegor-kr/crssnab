import { dec, zero } from "./decimal.ts";
const incoterms = new Set(["EXW","FCA","CPT","CIP","DAP","DPU","DDP","FAS","FOB","CFR","CIF"]);
type Offer = { supplier: string; currency: string; amount: string | number; rate?: string | number; extra_cost?: string | number; days?: number; incoterm?: string };
// Rates express units of the target currency per one unit of the offer currency.
export function compareOffers(offers: unknown, target: unknown) {
  if (typeof target !== "string" || !/^[A-Z]{3}$/.test(target) || !Array.isArray(offers) || !offers.length || offers.length > 50)
    throw new Error("Укажите валюту сравнения и от 1 до 50 предложений.");
  const rows = (offers as Offer[]).map((o, index) => {
    if (!o || typeof o.supplier !== "string" || !o.supplier.trim() || !/^[A-Z]{3}$/.test(o.currency))
      throw new Error("Некорректное предложение.");
    const amount = dec(o.amount);
    if (amount.compare(zero()) < 0) throw new Error("Сумма не может быть отрицательной.");
    const rate = o.currency === target ? dec(1) : o.rate == null ? null : dec(o.rate);
    if (rate && rate.compare(zero()) <= 0) throw new Error("Курс должен быть положительным.");
    const extra = o.extra_cost == null ? null : dec(o.extra_cost);
    if (extra && extra.compare(zero()) < 0) throw new Error("Расходы не могут быть отрицательными.");
    const term = o.incoterm?.toUpperCase();
    return { index, supplier: o.supplier.slice(0,200), currency: o.currency, amount: amount.fixed(),
      converted: rate ? amount.mul(rate).fixed() : null,
      known_total: rate ? amount.mul(rate).add(extra ?? zero()).fixed() : null,
      extra_cost: extra?.fixed() ?? null, days: Number.isFinite(o.days) && o.days! >= 0 ? o.days : null,
      incoterm: term && incoterms.has(term) ? term : null,
      warnings: [...(!rate ? ["Не указан курс"] : []), ...(!extra ? ["Дополнительные расходы не указаны"] : []),
        ...(term && !incoterms.has(term) ? ["Неизвестный Incoterm"] : [])] };
  });
  return { target_currency: target, offers: rows, note: "Сравнивайте суммы с учётом одинакового состава расходов и условий поставки." };
}

// Compare the recorded totals without assuming that taxes or delivery are included.
export function compareRequestOffers(value: unknown) {
  if (!Array.isArray(value)) return { offers: [], comparable: false, warnings: ["КП отсутствуют."] };
  const offers = value.slice(0,50).filter(o=>o && typeof o === "object").map(o=>{
    let total: string | null = null;
    try { if(o.total != null && dec(o.total).compare(zero()) >= 0) total = dec(o.total).fixed(); } catch { /* unknown */ }
    return { supplier: typeof o.supplier==="string"?o.supplier.slice(0,200):null,
      currency: typeof o.currency==="string"?o.currency:null, total,
      basket: typeof o.basket==="string"?o.basket.slice(0,2000):null,
      terms: typeof o.terms==="string"?o.terms.slice(0,1000):null,
      destination: typeof o.destination==="string"?o.destination.slice(0,200):null };
  });
  const first=offers[0];
  const comparable=offers.length>1 && !!first?.currency && /^[A-Z]{3}$/.test(first.currency) &&
    !!first.basket && !!first.terms && !!first.destination && offers.every(o=>o.total!==null &&
      o.currency===first.currency && o.basket===first.basket && o.terms===first.terms && o.destination===first.destination);
  return { offers, comparable, warnings: [
    ...(comparable?[]:["Состав, условия, валюта или пункт поставки требуют сверки."]),
    "НДС и включённые расходы проверьте по исходным КП. Выбор поставщика требует подтверждения.",
  ] };
}
