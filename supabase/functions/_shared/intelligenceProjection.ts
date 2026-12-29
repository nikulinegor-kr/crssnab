// Explicit fields keep storage paths, driver contacts and internal metadata out of model context.
export const ITEM_FIELDS = "article,name,quantity,unit,price";
export const SHIPMENT_FIELDS = "id,status,load_date,planned_arrival_date,actual_arrival_date,origin_city,destination_city,transport_company,transport_type,shipment_mode,waybill_number,organization_id,shipment_items(material_name,quantity,unit,organization_id)";
export function safeOffers(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0,50).filter(v => v && typeof v === "object").map(v => {
    const result: Record<string, string | number> = {};
    for (const key of ["supplier","total","currency","rate","terms","destination","basket"]) {
      if (typeof v[key] === "string") result[key] = v[key].slice(0,2000);
      else if (typeof v[key] === "number" && Number.isFinite(v[key])) result[key] = v[key];
    }
    return result;
  });
}
export function safeShipments(rows: any[], organizationId: string) {
  return (rows ?? []).filter(row => row.organization_id === organizationId).map(row => {
    const { organization_id: _org, shipment_items: items, ...fields } = row;
    return { ...fields, shipment_items: (items ?? []).filter((item: any) => item.organization_id === organizationId)
      .map(({ organization_id: _itemOrg, ...item }: any) => item) };
  });
}
