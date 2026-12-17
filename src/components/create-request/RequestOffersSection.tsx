import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormSectionCard } from "./FormSectionCard";
import { recognizeRequestOffer, type RequestOffer } from "@/lib/requestOffers";
import { openStoredFile } from "@/lib/storageUrl";

export function RequestOffersSection({ offers, onChange, onBusyChange, disabled }: {
  offers: RequestOffer[];
  onChange: (offers: RequestOffer[]) => void;
  onBusyChange: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const rubTotal = (offer: RequestOffer) =>
    (offer.total ?? 0) * (offer.currency === "RUB" ? 1 : offer.rate ?? 0);
  const sameBasket = Boolean(offers[0]?.basket.trim()) &&
    offers.every(offer => offer.basket.trim() === offers[0].basket.trim());
  const sameCurrency = Boolean(offers[0]?.currency) && offers.every(offer => offer.currency === offers[0].currency);
  const price = (offer: RequestOffer) => sameCurrency ? offer.total ?? 0 : rubTotal(offer);
  const destination = (offer: RequestOffer) => offer.destination?.trim().toLowerCase();
  const sameDestination = Boolean(offers[0] && destination(offers[0])) && offers.every(offer => destination(offer) === destination(offers[0]));
  const comparable = offers.length > 1 && sameBasket && sameDestination && offers.every(offer => offer.currency && price(offer) > 0);
  const best = comparable ? Math.min(...offers.map(price)) : null;

  const append = async (files: File[]) => {
    const remaining = 5 - offers.length;
    if (!remaining) return;
    setBusy(true);
    onBusyChange(true);
    setMessage(files.length > remaining ? "В заявку можно добавить до пяти КП." : "");
    const next = [...offers];
    try {
      for (const file of files.slice(0, remaining)) {
        const offer: RequestOffer = { id: crypto.randomUUID(), supplier: "", total: null, currency: "", rate: null, basket: "", terms: "", file, filename: file.name };
        try {
          Object.assign(offer, await recognizeRequestOffer(file));
        } catch {
          setMessage("Часть КП не распознана. Заполните реквизиты вручную.");
        }
        next.push(offer);
      }
      if (!files.length) next.push({ id: crypto.randomUUID(), supplier: "", total: null, currency: "", rate: null, basket: "", terms: "" });
      onChange(next);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  };

  return (
    <FormSectionCard title="Коммерческие предложения" summary={`${offers.length} из 5`} sectionId="req-sec-invoice" collapsible>
      <div className="space-y-3">
        {offers.map((offer, index) => {
          const update = (patch: Partial<RequestOffer>) => onChange(offers.map(item => item.id === offer.id ? { ...item, ...patch } : item));
          return (
            <div key={offer.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
              <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                <strong>КП {index + 1}</strong>
                {best !== null && price(offer) === best && <span className="text-success">Лучшая цена</span>}
                {offer.filename && <span className="break-all text-sm">{offer.filename}</span>}
                {offer.url && <Button type="button" variant="outline" onClick={() => void openStoredFile(offer.url!)}>Открыть</Button>}
                <Button type="button" variant="ghost" disabled={disabled || busy} onClick={() => onChange(offers.filter(item => item.id !== offer.id))}>Убрать КП</Button>
              </div>
              <label>Поставщик<Input disabled={disabled || busy} value={offer.supplier} onChange={event => update({ supplier: event.target.value })} /></label>
              <label>Сумма<Input disabled={disabled || busy} type="number" min="0" step="any" value={offer.total ?? ""} onChange={event => update({ total: event.target.valueAsNumber || null })} /></label>
              <label>Валюта ISO<Input disabled={disabled || busy} value={offer.currency} maxLength={3} placeholder="RUB / CNY" onChange={event => update({ currency: event.target.value.toUpperCase().trim() })} /></label>
              {offer.currency && offer.currency !== "RUB" && <label>Рублей за единицу валюты<Input disabled={disabled || busy} type="number" min="0" step="any" value={offer.rate ?? ""} onChange={event => update({ rate: Math.max(0, event.target.valueAsNumber) || null })} /></label>}
              <label>Состав поставки<Input disabled={disabled || busy} value={offer.basket} onChange={event => update({ basket: event.target.value })} /></label>
              <label>Место доставки<Input disabled={disabled || busy} value={offer.destination ?? ""} onChange={event => update({ destination: event.target.value })} /></label>
              <label>Срок и условия<Input disabled={disabled || busy} value={offer.terms} onChange={event => update({ terms: event.target.value })} /></label>
            </div>
          );
        })}
        {offers.length < 5 && <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm">Распознать КП<Input disabled={disabled || busy} type="file" multiple accept=".pdf,image/*,.xlsx,.xls,.csv,.ods" onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) void append(files); }} /></label>
          <Button type="button" variant="outline" disabled={disabled || busy} onClick={() => void append([])}>Добавить вручную</Button>
        </div>}
      </div>
      <div role="status" className="mt-2 text-sm text-muted-foreground">
        {busy ? "Распознаём предложения…" : message || (offers.length > 1 && !comparable ? "Для сравнения укажите одинаковый состав и место поставки, суммы и валюты. Для разных валют добавьте курс к рублю." : "")}
      </div>
    </FormSectionCard>
  );
}
