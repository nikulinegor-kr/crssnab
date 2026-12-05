import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RecognizeWaybillButton } from "@/components/requests/RecognizeWaybillButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { logisticsStatuses, subscribeToRequestLogistics, type LogisticsIntent } from "@/lib/requestDeliveryReceipt";
import { useToast } from "@/hooks/use-toast";

export function RequestLogisticsPrompt() {
  const nextIntentId = useRef(0);
  const [intents, setIntents] = useState<(LogisticsIntent & { key: number })[]>([]);
  const intent = intents[0];
  const close = () => setIntents(previous => previous.slice(1));
  useEffect(() => subscribeToRequestLogistics(intent => {
    const entry = { ...intent, key: nextIntentId.current++ };
    setIntents(previous => [...previous, entry]);
  }), []);
  const { data, error } = useQuery({
    queryKey: ["logistics-prompt", intent?.requestId, intent?.key],
    enabled: !!intent,
    queryFn: async () => {
      const { data, error } = await supabase.from("requests")
        .select("id,description,shipment_date,delivery_date,transport_company,waybill_number")
        .eq("id", intent!.requestId).single();
      if (error) throw error;
      return data;
    },
  });
  if (!intent) return null;
  if (data) return <LogisticsFields key={intent.key} request={data} intent={intent} onClose={close} />;
  if (!error) return null;
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Не удалось загрузить заявку</DialogTitle></DialogHeader>
      <p role="alert">{error.message}</p>
    </DialogContent>
  </Dialog>;
}

function LogisticsFields({ request, intent, onClose }: {
  request: { id: string; description: string; shipment_date: string | null; delivery_date: string | null; transport_company: string | null; waybill_number: string | null };
  intent: LogisticsIntent;
  onClose: () => void;
}) {
  const [status, setStatus] = useState(intent.status);
  const [shipment, setShipment] = useState(intent.draft?.shipment ?? request.shipment_date ?? "");
  const [arrival, setArrival] = useState(intent.draft?.arrival ?? request.delivery_date ?? "");
  const [carrier, setCarrier] = useState(intent.draft?.carrier ?? request.transport_company ?? "");
  const initialWaybill = intent.draft?.waybill ?? request.waybill_number ?? "";
  const [waybill, setWaybill] = useState(initialWaybill);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const qc = useQueryClient();
  const { toast } = useToast();
  const inTransit = status === "В пути";
  const completeTransit = inTransit && !!shipment && !!arrival && arrival >= shipment && !!carrier.trim();
  const [silent, setSilent] = useState(!intent.draft && intent.status === "В пути" && completeTransit);
  const autoSaveStarted = useRef(false);
  useEffect(() => {
    if (silent && !autoSaveStarted.current) {
      autoSaveStarted.current = true;
      void save();
    }
  });

  async function save() {
    if (!status || !shipment || (inTransit && (!arrival || !carrier.trim() || arrival < shipment))) return;
    setSaving(true);
    setError("");
    try {
      const fields = {
        status, shipment_date: shipment,
        ...(inTransit ? { delivery_date: arrival, transport_company: carrier.trim() } : {}),
        ...(inTransit && waybill.trim() !== initialWaybill ? { waybill_number: waybill.trim() } : {}),
      };
      if (intent.draft) {
        await intent.draft.apply(fields);
        onClose();
        return;
      }
      const { data, error } = await supabase.from("requests").update(fields)
        .eq("id", request.id).select("id,status,updated_at,shipment_date,delivery_date,transport_company,waybill_number").single();
      if (error) throw error;
      qc.setQueriesData({ queryKey: ["requests"] }, (previous: unknown) =>
        Array.isArray(previous) ? previous.map(row => row.id === data.id ? { ...row, ...data } : row) : previous);
      void qc.invalidateQueries({ queryKey: ["requests"] });
      void qc.invalidateQueries({ queryKey: ["request", request.id] });
      intent.onSaved?.(data);
      toast({ title: "Статус обновлён", description: status });
      onClose();
    } catch (error) {
      setSilent(false);
      setError((error as { message?: string })?.message || "Не удалось сохранить статус");
    } finally { setSaving(false); }
  }
  const arrivalBeforeShipment = !!shipment && !!arrival && arrival < shipment;
  if (silent) return null;
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] overflow-y-auto sm:max-w-md" onInteractOutside={event => { if (saving) event.preventDefault(); }}
      onEscapeKeyDown={event => { if (saving) event.preventDefault(); }} hideCloseButton={saving}>
      <DialogHeader>
        <DialogTitle>{status || "Что сделать дальше с заявкой?"}</DialogTitle>
        <DialogDescription>{intent.percent ? `Оплата ${intent.percent}% сохранена. ` : ""}{request.description}</DialogDescription>
      </DialogHeader>
      {!status ? <div className="grid gap-2">{logisticsStatuses.map(option =>
        <Button key={option} variant="outline" onClick={() => {
          setStatus(option);
          if (option === "В пути" && completeTransit) setSilent(true);
        }}>{option}</Button>
      )}<Button variant="ghost" onClick={onClose}>Оставить текущий статус</Button></div> : <>
        <div className="grid gap-2">
          <Label htmlFor="request-transition-shipment">Дата отгрузки *</Label>
          <Input id="request-transition-shipment" type="date" required value={shipment} onChange={event => setShipment(event.target.value)} />
          {inTransit && <>
            <Label htmlFor="request-transition-arrival">Плановая дата прихода *</Label>
            <Input id="request-transition-arrival" type="date" required
              aria-invalid={arrivalBeforeShipment || undefined}
              aria-describedby={arrivalBeforeShipment ? "request-transition-arrival-error" : undefined} min={shipment || undefined} value={arrival} onChange={event => setArrival(event.target.value)} />
            {arrivalBeforeShipment && <p id="request-transition-arrival-error" role="alert" className="text-sm text-destructive">Плановая дата прихода должна быть в день отгрузки или позже. Измените одну из дат.</p>}
            <Label htmlFor="request-transition-carrier">Транспортная компания *</Label>
            <Input id="request-transition-carrier" required value={carrier} onChange={event => setCarrier(event.target.value)} />
            <Label htmlFor="request-transition-waybill">Номер для отслеживания</Label>
            <Input id="request-transition-waybill" aria-describedby={/слтк/i.test(carrier) ? "request-transition-waybill-hint" : undefined} value={waybill} onChange={event => setWaybill(event.target.value)} />
            {/слтк/i.test(carrier) && <p id="request-transition-waybill-hint" className="text-sm text-muted-foreground">Возьмите значение из поля «Код отслеживания».</p>}
            <RecognizeWaybillButton className="justify-self-start" disabled={saving} onRecognized={result => {
              setShipment(current => current || result.shipment_date || "");
              setArrival(current => current || result.delivery_date || "");
              setCarrier(current => current.trim() ? current : result.transport_company || "");
              setWaybill(current => current.trim() ? current : result.waybill_number || "");
            }} />
          </>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {inTransit && <p className="text-sm text-muted-foreground">Заполненные данные логистики сохранятся в заявке.</p>}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>Отмена</Button>
          <Button disabled={saving || !shipment || (inTransit && (!arrival || arrival < shipment || !carrier.trim()))} onClick={() => void save()}>
            {saving ? "Сохраняем…" : inTransit ? "Перевести в статус «В пути»" : "Сохранить статус"}
          </Button>
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}
