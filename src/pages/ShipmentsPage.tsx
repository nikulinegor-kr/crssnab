import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { useNavigate } from "react-router-dom";
import { useRequests } from "@/hooks/useRequests";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Package } from "lucide-react";
import { format } from "date-fns";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileRequestRow } from "@/components/requests/MobileRequestList";

const attentionLabels:Record<string,string>={
  paid_unshipped:"Оплачено, отгрузка не подтверждена",shipment_overdue:"Просрочена отгрузка",
  delivery_overdue:"Просрочена доставка",arrival_today:"Прибытие сегодня",missing_waybill:"Нет ТТН",
  receipt_needed:"Проверьте приёмку",
};
const ShipmentsPage = () => {
  const navigate = useNavigate();
  const { data: requests, isLoading } = useRequests();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [contractorFilter, setContractorFilter] = useState<string>("all");
  const [hideDelivered, setHideDelivered] = useState(true);
  const isMobile = useIsMobile();
  const {currentOrgId}=useCurrentOrganization();
  const [attentionOnly,setAttentionOnly]=useState(false);
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yakutsk",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const attention=useQuery({queryKey:["logistics-attention",currentOrgId,day],enabled:!!currentOrgId,queryFn:async()=>{
    const rows:Array<{request_id:string;reason:string}>=[];
    for(let start=0;;start+=1000){
      const {data,error}=await (supabase as any).rpc("logistics_attention",{p_org:currentOrgId,p_day:day}).range(start,start+999);
      if(error)throw error;
      rows.push(...(data??[])); if(!data||data.length<1000)break;
    }
    return rows;
  }});
  const reasons=useMemo(()=>{
    const result=new Map<string,string[]>();
    for(const row of attention.data??[])result.set(row.request_id,[...(result.get(row.request_id)??[]),attentionLabels[row.reason]??row.reason]);
    return result;
  },[attention.data]);

  const allShipments = useMemo(() => {
    if (!requests) return [];
    return requests.filter(r => r.shipment_date || r.delivery_date || r.transport_company || r.waybill_number || reasons.has(r.id));
  }, [requests,reasons]);

  const deliveredCount = useMemo(() => {
    return allShipments.filter(r => r.status === "Доставлено").length;
  }, [allShipments]);

  const shipments = useMemo(() => {
    return allShipments
      .filter(r => {
        if (hideDelivered && r.status === "Доставлено") return false;
        if (attentionOnly && !reasons.has(r.id)) return false;
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (contractorFilter !== "all" && r.contractor !== contractorFilter) return false;
        if (search) {
          const q = search.toLowerCase();
          return (
            r.description?.toLowerCase().includes(q) ||
            r.contractor?.toLowerCase().includes(q) ||
            r.transport_company?.toLowerCase().includes(q) ||
            r.waybill_number?.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const dateA = a.shipment_date || a.delivery_date || "";
        const dateB = b.shipment_date || b.delivery_date || "";
        return dateB.localeCompare(dateA);
      });
  }, [allShipments, search, statusFilter, contractorFilter, hideDelivered, attentionOnly, reasons]);

  const uniqueStatuses = useMemo(() => {
    if (!requests) return [];
    return [...new Set(requests.filter(r => r.status).map(r => r.status))];
  }, [requests]);

  const uniqueContractors = useMemo(() => {
    if (!requests) return [];
    return [...new Set(requests.filter(r => r.contractor).map(r => r.contractor!))];
  }, [requests]);

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case "В пути": return "bg-info/10 text-info dark:bg-info dark:text-info";
      case "Доставлено": return "bg-success/10 text-success dark:bg-success dark:text-success";
      case "Доставлено в ТК": return "bg-success/10 text-success dark:bg-success dark:text-success";
      default: return "bg-muted text-muted-foreground";
    }
  };

  return (
    <div className="w-full p-2 sm:p-4 md:p-6 space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-bold tracking-tight">Поставки</h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          {shipments.length} поставок
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Switch id="logistics-attention" checked={attentionOnly} onCheckedChange={setAttentionOnly} disabled={attention.isLoading||attention.isError}/>
        <Label htmlFor="logistics-attention">Требуют внимания {attention.data ? `(${reasons.size})` : ""}</Label>
      </div>
      {attention.isError&&<p role="alert" className="text-sm text-destructive">Не удалось загрузить контроль логистики.</p>}
      {attentionOnly&&<div className="space-y-1 rounded-md border p-3 text-sm">
        {shipments.map(r=><div key={r.id}><button className="text-left text-primary underline" onClick={()=>navigate(`/requests?request=${r.id}`)}>{r.description}</button>
          <p className="text-muted-foreground">{(r as any).object_name||"Объект не указан"} · {reasons.get(r.id)?.join(" · ")}</p></div>)}
      </div>}
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск по контрагенту, ТК, ТТН..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={contractorFilter} onValueChange={setContractorFilter}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <SelectValue placeholder="Контрагент" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все контрагенты</SelectItem>
            {uniqueContractors.map(c => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="Статус" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все статусы</SelectItem>
            {uniqueStatuses.map(s => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 shrink-0">
          <Switch
            id="hide-delivered"
            checked={hideDelivered}
            onCheckedChange={setHideDelivered}
          />
          <Label htmlFor="hide-delivered" className="text-xs sm:text-sm cursor-pointer whitespace-nowrap">
            Скрыть доставленные{deliveredCount > 0 ? ` (${deliveredCount})` : ""}
          </Label>
        </div>
      </div>

      {isMobile ? (
        <Card className="mobile-brand overflow-hidden px-4 max-[340px]:px-3">
          {isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Загрузка…</p>
            : shipments.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Поставки не найдены</p>
            : <ul>{shipments.map((r) => <MobileRequestRow key={r.id} request={r} onOpen={(x) => navigate(`/requests?request=${x.id}`)} />)}</ul>}
        </Card>
      ) : (
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Название заявки</TableHead>
                <TableHead>Дата отгрузки</TableHead>
                <TableHead>Дата доставки</TableHead>
                <TableHead>Контрагент</TableHead>
                <TableHead>Транспортная компания</TableHead>
                <TableHead>ТТН</TableHead>
                <TableHead>Статус</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <TableRow key={i}>
                    {[...Array(7)].map((_, j) => (
                      <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : shipments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                    <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
                    Поставки не найдены
                  </TableCell>
                </TableRow>
              ) : (
                shipments.map((r) => (
                  <TableRow
                    key={r.id}
                    className="cursor-pointer hover:bg-accent/40 transition-colors"
                    onClick={() => navigate(`/requests/${r.id}`)}
                  >
                    <TableCell className="text-sm font-medium max-w-[260px]">
                      <span
                        className="text-primary hover:underline cursor-pointer truncate block"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/requests/${r.id}`);
                        }}
                        title={r.description}
                      >
                        {r.description || "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.shipment_date ? (() => {
                        const d = new Date(r.shipment_date);
                        const y = d.getFullYear();
                        return y >= 2000 && y <= 2100 ? format(d, "dd.MM.yyyy") : "—";
                      })() : "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.delivery_date ? (() => {
                        const d = new Date(r.delivery_date);
                        const y = d.getFullYear();
                        return y >= 2000 && y <= 2100 ? format(d, "dd.MM.yyyy") : "—";
                      })() : "—"}
                    </TableCell>
                    <TableCell className="text-sm">{r.contractor || "—"}</TableCell>
                    <TableCell className="text-sm">{r.transport_company || "—"}</TableCell>
                    <TableCell className="text-sm font-mono">{r.waybill_number || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={getStatusBadgeColor(r.status)}>
                        {r.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
      )}
    </div>
  );
};

export default ShipmentsPage;
