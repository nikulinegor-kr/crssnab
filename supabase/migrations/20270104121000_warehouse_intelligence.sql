-- Read-only analysis of the same movement ledger used by the warehouse screen.
create function public.request_warehouse_insight(_request uuid)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 with req as (
  select * from public.requests where id=_request
   and public.user_has_permission(auth.uid(),organization_id,'erp.warehouse')
   and public.user_has_permission(auth.uid(),organization_id,'crm.requests')
 ), items as (
  select i.id,i.name,i.article,i.quantity,i.unit from public.request_items i join req r on r.id=i.request_id and r.organization_id=i.organization_id
  union all
  select r.id,r.description,null::text,r.quantity,r.unit from req r
  where not exists(select 1 from public.request_items i where i.request_id=r.id and i.organization_id=r.organization_id)
 ), matches as (
  select i.*, p.product_id, p.match_count
  from items i cross join req r cross join lateral (
   select (array_agg(w.id order by w.id))[1] product_id, count(*) match_count
   from public.warehouse_products w where w.organization_id=r.organization_id
   and ((nullif(btrim(i.article),'') is not null and lower(btrim(w.article))=lower(btrim(i.article)))
     or (nullif(btrim(i.article),'') is null and lower(btrim(w.name))=lower(btrim(i.name))))
  ) p
 ), stock as (
  select m.product_id,m.warehouse_id,
   sum(case when m.type in ('IN','MOVE_IN','INVENTORY') then m.quantity when m.type in ('OUT','MOVE_OUT') then -m.quantity else 0 end) actual,
   sum(case when m.type='RESERVE' then m.quantity when m.type='UNRESERVE' then -m.quantity else 0 end) reserved,
   max(m.created_at) last_movement
  from public.stock_movements m join req r on r.organization_id=m.organization_id
  where m.product_id in(select product_id from matches where match_count=1)
  group by m.product_id,m.warehouse_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('name',m.name,'quantity',m.quantity,'unit',m.unit,
  'product_id',m.product_id,'min_stock',(select min_stock from public.warehouse_products where id=m.product_id),'match_count',m.match_count,'object_id',(select object_id from req),
  'product_unit',(select unit from public.warehouse_products where id=m.product_id),
  'warehouses',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'object_id',w.object_id,
    'actual',coalesce(s.actual,0),'reserved',coalesce(s.reserved,0),'available',greatest(0,coalesce(s.actual,0)-coalesce(s.reserved,0)),'last_movement',s.last_movement))
   from public.warehouses w left join stock s on s.warehouse_id=w.id and s.product_id=m.product_id
   where m.match_count=1 and w.organization_id=(select organization_id from req) and w.archived_at is null),'[]'::jsonb)
 )),'[]'::jsonb) from matches m
$$;
revoke all on function public.request_warehouse_insight(uuid) from public,anon;
grant execute on function public.request_warehouse_insight(uuid) to authenticated;
