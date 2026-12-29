import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Package, Sparkles, Loader2 } from "lucide-react";
import {
  SHIPMENT_STATUSES,
  CARRIER_SHIPMENT_STATUSES,
  carrierShipmentStatus,
  TRANSPORT_TYPES,
  type RequestShipment,
  type ShipmentMode,
  type ShipmentItem,
  type ShipmentStatus,
  type TransportType,
  useShipmentItems,
  useUpsertShipment,
  useUpsertShipmentItem,
  useDeleteShipmentItem,
} from "@/hooks/useRequestShipments";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { ProcurementVoiceInput } from "@/components/ProcurementVoiceInput";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  requestId: string;
  organizationId: string;
  shipment?: RequestShipment | null;
  mode?: ShipmentMode;
  transportCompanies?: string[];
  beforeCreate?: () => Promise<void>;
}

interface DraftItem {
  id?: string;
  material_name: string;
  quantity: string;
  unit: string;
}

export function ShipmentDialog({ open, onOpenChange, requestId, organizationId, shipment, mode, transportCompanies = [], beforeCreate }: Props) {
  // Legacy shipments (shipment_mode = null) keep the full form.
  const shipmentMode = shipment ? (shipment.shipment_mode ?? "dedicated") : mode;
  const carrierForm = shipmentMode === "carrier";
  const upsert = useUpsertShipment();
  const upsertItem = useUpsertShipmentItem();
  const deleteItem = useDeleteShipmentItem();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: existingItems = [] } = useShipmentItems(open && !carrierForm ? shipment?.id : null);

  const [transportType, setTransportType] = useState<TransportType>("auto");
  const [originCity, setOriginCity] = useState("");
  const [destinationCity, setDestinationCity] = useState("");
  const [transportCompany, setTransportCompany] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [trailerNumber, setTrailerNumber] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [waybillNumber, setWaybillNumber] = useState("");
  const [loadDate, setLoadDate] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [actualDate, setActualDate] = useState("");
  const [status, setStatus] = useState<ShipmentStatus>(carrierForm ? "В пути" : "Ожидает погрузки");
  const [comment, setComment] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [command,setCommand]=useState("");
  const [commandBusy,setCommandBusy]=useState(false);
  const [suggested,setSuggested]=useState<Record<string,string>>({});
  const [chosen,setChosen]=useState<string[]>([]);
  const values:Record<string,string>={transport_company:transportCompany,vehicle_number:vehicleNumber,trailer_number:trailerNumber,
    driver_name:driverName,driver_phone:driverPhone,waybill_number:waybillNumber,origin_city:originCity,destination_city:destinationCity,
    load_date:loadDate,planned_arrival_date:plannedDate,actual_arrival_date:actualDate,comment};
  const setters:Record<string,(v:string)=>void>={transport_company:setTransportCompany,vehicle_number:setVehicleNumber,
    trailer_number:setTrailerNumber,driver_name:setDriverName,driver_phone:setDriverPhone,waybill_number:setWaybillNumber,
    origin_city:setOriginCity,destination_city:setDestinationCity,load_date:setLoadDate,planned_arrival_date:setPlannedDate,
    actual_arrival_date:setActualDate,comment:setComment};
  const fieldLabels:Record<string,string>={transport_company:"ТК",vehicle_number:"Автомобиль",trailer_number:"Прицеп",
    driver_name:"Водитель",driver_phone:"Телефон",waybill_number:"ТТН",origin_city:"Откуда",destination_city:"Куда",
    load_date:"Дата отгрузки",planned_arrival_date:"Плановое прибытие",actual_arrival_date:"Фактическое прибытие",comment:"Комментарий"};
  const propose=async(text:string)=>{
    if(!text.trim()||commandBusy)return;
    setCommandBusy(true);setSuggested({});setChosen([]);
    try{
      const {data,error}=await supabase.functions.invoke("ai-logistics-fill",{body:{organizationId,requestId,text,current:values}});
      if(error||!data?.fields)throw new Error("Не удалось обработать команду. Поля можно заполнить вручную.");
      const next=Object.fromEntries(Object.entries(data.fields).filter(([k,v])=>k in setters&&typeof v==="string"&&v&&v!==values[k])) as Record<string,string>;
      setSuggested(next);setChosen(Object.keys(next));
      if(!Object.keys(next).length)toast({title:"Изменений не найдено"});
    }catch(e){toast({title:"Ошибка AI",description:e instanceof Error?e.message:"Попробуйте позже",variant:"destructive"});}
    finally{setCommandBusy(false);}
  };

  const handleRecognize = async (file: File) => {
    setRecognizing(true);
    try {
      const reader = new FileReader();
      const dataUrl: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const { data, error } = await supabase.functions.invoke("recognize-shipment", {
        body: { file: dataUrl, fileType: file.type, organizationId },
      });
      if (error) throw error;
      if (data?.transport_company) setTransportCompany(data.transport_company);
      if (data?.vehicle_number) setVehicleNumber(data.vehicle_number);
      if (data?.trailer_number) setTrailerNumber(data.trailer_number);
      if (data?.driver_name) setDriverName(data.driver_name);
      if (data?.driver_phone) setDriverPhone(data.driver_phone);
      if (data?.waybill_number) setWaybillNumber(data.waybill_number);
      if (data?.load_date) setLoadDate(data.load_date);
      if (data?.planned_arrival_date) setPlannedDate(data.planned_arrival_date);
      if (!carrierForm && Array.isArray(data?.items) && data.items.length) {
        const recognized: DraftItem[] = data.items
          .filter((i: any) => i?.material_name)
          .map((i: any) => ({
            material_name: String(i.material_name),
            quantity: i.quantity != null ? String(i.quantity) : "",
            unit: i.unit || "шт",
          }));
        setItems((prev) => [...prev, ...recognized]);
      }
      toast({ title: "Данные распознаны", description: "Проверьте и сохраните" });
    } catch (e: any) {
      toast({ title: "Ошибка распознавания", description: e.message, variant: "destructive" });
    } finally {
      setRecognizing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  useEffect(() => {
    if (!open) return;
    setCommand("");setSuggested({});setChosen([]);
    setTransportType((shipment?.transport_type ?? "auto") as TransportType);
    setTransportCompany(shipment?.transport_company ?? "");
    setOriginCity(shipment?.origin_city ?? "");
    setDestinationCity(shipment?.destination_city ?? "");
    setVehicleNumber(shipment?.vehicle_number ?? "");
    setTrailerNumber(shipment?.trailer_number ?? "");
    setDriverName(shipment?.driver_name ?? "");
    setDriverPhone(shipment?.driver_phone ?? "");
    setWaybillNumber(shipment?.waybill_number ?? "");
    setLoadDate(shipment?.load_date ?? "");
    setPlannedDate(shipment?.planned_arrival_date ?? "");
    setActualDate(shipment?.actual_arrival_date ?? "");
    setStatus(carrierForm ? (shipment ? carrierShipmentStatus(shipment) : "В пути") : shipment?.status ?? "Ожидает погрузки");
    setComment(shipment?.comment ?? "");
    setDeletedIds([]);
  }, [open, shipment, carrierForm]);

  useEffect(() => {
    if (!open) return;
    if (shipment?.id) {
      setItems(
        existingItems.map((i) => ({
          id: i.id,
          material_name: i.material_name,
          quantity: i.quantity != null ? String(i.quantity) : "",
          unit: i.unit ?? "шт",
        }))
      );
    } else {
      setItems([]);
    }
  }, [open, shipment?.id, existingItems.length]);

  const addRow = () => setItems((p) => [...p, { material_name: "", quantity: "", unit: "шт" }]);
  const updateRow = (idx: number, patch: Partial<DraftItem>) =>
    setItems((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const removeRow = (idx: number) => {
    setItems((p) => {
      const row = p[idx];
      if (row.id) setDeletedIds((d) => [...d, row.id!]);
      return p.filter((_, i) => i !== idx);
    });
  };

  const saveItems = async (shipmentId: string) => {
    for (const id of deletedIds) {
      await (supabase as any).from("shipment_items").delete().eq("id", id);
    }
    for (const row of items) {
      const name = row.material_name.trim();
      if (!name) continue;
      const payload: any = {
        shipment_id: shipmentId,
        organization_id: organizationId,
        material_name: name,
        quantity: row.quantity ? Number(row.quantity) : null,
        unit: row.unit || null,
      };
      if (row.id) {
        await (supabase as any).from("shipment_items").update(payload).eq("id", row.id);
      } else {
        await (supabase as any).from("shipment_items").insert(payload);
      }
    }
    qc.invalidateQueries({ queryKey: ["shipment-items", shipmentId] });
  };

  const handleSave = async () => {
    if (saving) return;
    const inTransit = status === "В пути" || status === "Загружена";
    const arrived = ["Доставлено", "Прибыла", "Разгружена", "Завершена"].includes(status);
    const error = inTransit && (!loadDate || !plannedDate)
      ? "Укажите дату отгрузки и плановую дату доставки перевозки."
      : arrived && (!actualDate || (!carrierForm && !loadDate))
        ? (carrierForm ? "Укажите фактическую дату доставки." : "Укажите дату отгрузки и фактическую дату доставки перевозки.")
        : loadDate && ((plannedDate && plannedDate < loadDate) || (actualDate && actualDate < loadDate))
          ? "Дата доставки не может быть раньше даты отгрузки."
          : null;
    if (error || (carrierForm && actualDate > format(new Date(), "yyyy-MM-dd"))) {
      toast({ title: "Проверьте даты перевозки", description: error || "Фактическая дата доставки не может быть в будущем.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      if (!shipment) await beforeCreate?.();
      const saved = await upsert.mutateAsync({
        id: shipment?.id,
        request_id: requestId,
        organization_id: organizationId,
        transport_type: transportType,
        shipment_mode: shipment && !shipment.shipment_mode ? null : (shipmentMode ?? null),
        transport_company: transportCompany.trim() || null,
        origin_city: originCity.trim() || null,
        destination_city: destinationCity.trim() || null,
        vehicle_number: vehicleNumber || null,
        trailer_number: trailerNumber || null,
        driver_name: driverName || null,
        driver_phone: driverPhone || null,
        waybill_number: waybillNumber || null,
        load_date: loadDate || null,
        planned_arrival_date: plannedDate || null,
        actual_arrival_date: carrierForm && !arrived ? null : actualDate || null,
        status,
        comment: comment || null,
      } as any);
      if (!carrierForm) await saveItems((saved as any).id);
      toast({ title: shipment ? "Перевозка обновлена" : "Перевозка добавлена" });
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Ошибка", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`max-h-[90dvh] overflow-y-auto ${carrierForm ? "max-w-xl" : "max-w-2xl"}`}>
        <DialogHeader>
          <DialogTitle>
            {shipment ? `Перевозка №${shipment.sequence_number}` : shipmentMode === "carrier" ? "Отгрузка через ТК" : "Новая перевозка"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 px-3 py-2">
          <div className="text-xs text-muted-foreground">
            {carrierForm ? "Загрузите фото или PDF накладной, чтобы заполнить ТК, ТТН и даты." : "Загрузите ТТН или накладную, чтобы заполнить данные транспорта и материалов."}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleRecognize(f);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={recognizing}
            onClick={() => fileInputRef.current?.click()}
          >
            {recognizing ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 mr-1" />
            )}
            Распознать ТТН
          </Button>
        </div>


        <section className="space-y-2 rounded-md border p-3">
          <Label htmlFor="logistics-command">Помощник логистики</Label>
          <Textarea id="logistics-command" value={command} maxLength={4000} onChange={e=>setCommand(e.target.value)}
            placeholder="Например, измени дату прибытия на завтра"/>
          <ProcurementVoiceInput organizationId={organizationId} domain="logistics" compact disabled={commandBusy} onText={v=>{setCommand(v);void propose(v);}}/>
          <Button type="button" size="sm" variant="outline" disabled={!command.trim()||commandBusy} onClick={()=>void propose(command)}>
            <Sparkles className="mr-1 size-4"/>Предложить изменения</Button>
          {Object.entries(suggested).map(([key,value])=><label key={key} className="flex gap-2 text-sm">
            <input type="checkbox" checked={chosen.includes(key)} onChange={e=>setChosen(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>
            {fieldLabels[key]} · {values[key]||"—"} → {value}</label>)}
          {!!chosen.length&&<Button type="button" size="sm" onClick={()=>{chosen.forEach(k=>setters[k]?.(suggested[k]));setSuggested({});setChosen([]);}}>
            Применить выбранное</Button>}
        </section>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
          {carrierForm && shipment && (
            <div className="space-y-1">
              <Label htmlFor="carrier-shipment-status">Статус</Label>
              <Select value={status} onValueChange={value => {
                setStatus(value as ShipmentStatus);
                setActualDate(previous => value === "Доставлено" ? previous || format(new Date(), "yyyy-MM-dd") : "");
              }}>
                <SelectTrigger id="carrier-shipment-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CARRIER_SHIPMENT_STATUSES.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {carrierForm && status === "Доставлено" && (
            <div className="space-y-1">
              <Label htmlFor="carrier-actual-date">Фактическая дата доставки</Label>
              <Input id="carrier-actual-date" type="date" value={actualDate} min={loadDate || undefined}
                max={format(new Date(), "yyyy-MM-dd")} onChange={event => setActualDate(event.target.value)} />
            </div>
          )}
          {!carrierForm && <>
          <div className="space-y-1">
            <Label>Статус</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ShipmentStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SHIPMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shipment-origin-city">Город отправления</Label>
            <Input id="shipment-origin-city" value={originCity} maxLength={120} onChange={e => setOriginCity(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="shipment-destination-city">Город назначения</Label>
            <Input id="shipment-destination-city" value={destinationCity} maxLength={120} onChange={e => setDestinationCity(e.target.value)} />
          </div>

          </>}

          <div className="space-y-1">
            <Label>Транспортная компания</Label>
            <ComboboxInput value={transportCompany} onChange={setTransportCompany}
              options={transportCompanies.map(company => ({ value: company, label: company }))}
              placeholder="Введите или выберите..." searchPlaceholder="Поиск ТК..."
              emptyMessage="Введите название вручную" allowCustomValue />
          </div>
          <div className="space-y-1">
            <Label htmlFor="shipment-waybill">Номер ТТН</Label>
            <Input id="shipment-waybill" placeholder="Трек-номер" value={waybillNumber} onChange={e => setWaybillNumber(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label>Дата отгрузки</Label>
            <Input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>{carrierForm ? "Дата прихода" : "Плановая дата доставки"}</Label>
            <Input type="date" value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} />
          </div>
          {!carrierForm && <>
          <div className="space-y-1">
            <Label>Фактическая дата доставки</Label>
            <Input type="date" value={actualDate} onChange={(e) => setActualDate(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label>Тип перевозки</Label>
            <Select value={transportType} onValueChange={(v) => setTransportType(v as TransportType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TRANSPORT_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.emoji} {t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{transportType === "container" ? "Номер контейнера" : transportType === "rail" ? "Номер вагона" : "Госномер автомобиля"}</Label>
            <Input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder={transportType === "auto" ? "А123БВ77" : undefined} />
          </div>
          <div className="space-y-1">
            <Label>Прицеп</Label>
            <Input value={trailerNumber} onChange={(e) => setTrailerNumber(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label>ФИО водителя</Label>
            <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Телефон водителя</Label>
            <Input value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} />
          </div>

          </>}

          {!carrierForm && <details open className="sm:col-span-2 rounded-md border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">Комментарий и материалы{items.length > 0 ? ` (${items.length})` : ""}</summary>
            <div className="mt-3 space-y-3">
          <div className="space-y-1 sm:col-span-2">
            <Label>Комментарий</Label>
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
          </div>

          {/* Materials */}
          <div className="sm:col-span-2 space-y-2 border-t pt-3 mt-1">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-2">
                <Package className="h-4 w-4" /> Материалы в перевозке
              </Label>
              <Button type="button" size="sm" variant="outline" onClick={addRow}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Добавить
              </Button>
            </div>
            {items.length === 0 ? (
              <div className="text-xs text-muted-foreground py-2">Нет материалов</div>
            ) : (
              <div className="space-y-2">
                {items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input
                      className="col-span-7 h-9"
                      placeholder="Наименование"
                      value={row.material_name}
                      onChange={(e) => updateRow(idx, { material_name: e.target.value })}
                    />
                    <Input
                      className="col-span-2 h-9"
                      type="number"
                      placeholder="Кол-во"
                      value={row.quantity}
                      onChange={(e) => updateRow(idx, { quantity: e.target.value })}
                    />
                    <Input
                      className="col-span-2 h-9"
                      placeholder="ед."
                      value={row.unit}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="col-span-1 h-9 w-9"
                      onClick={() => removeRow(idx)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
            </div>
          </details>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button type="button" onClick={handleSave} disabled={saving || upsert.isPending}>
            {shipment ? "Сохранить" : "Добавить"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
