-- Only explicit confirmations. No backfill from draft procurements.
create table public.request_supply_links(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 request_id uuid not null,
 item_id uuid not null,
 order_line uuid,
 balance_id uuid,
 qty numeric not null check(qty>0 and qty<'Infinity'::numeric),
 evidence text not null, created_by uuid not null, created_at timestamptz not null default now(),
 released_at timestamptz, released_by uuid,
 check(num_nonnulls(order_line,balance_id)=1)
);
create unique index supply_order_once on public.request_supply_links(order_line) where released_at is null;
create index supply_active_balance on public.request_supply_links(balance_id) where released_at is null;
create index supply_request on public.request_supply_links(request_id);
alter table public.request_supply_links enable row level security;
revoke all on public.request_supply_links from public,anon,authenticated;
grant select on public.request_supply_links to authenticated;
create policy supply_read on public.request_supply_links for select to authenticated using(
 public.user_has_org_access(auth.uid(),organization_id) and public.user_has_permission(auth.uid(),organization_id,'crm.requests')
 and public.user_has_permission(auth.uid(),organization_id,'erp.warehouse'));

-- Balance row is also locked by warehouse_apply_delta. Release before issue.
create function public.check_supply_hold() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.quantity < coalesce((select sum(qty) from public.request_supply_links where balance_id=old.id and released_at is null),0)
 then raise exception 'Сначала снимите резерв в заявке'; end if;
 return new;
end $$;
revoke all on function public.check_supply_hold() from public,anon,authenticated;
create trigger check_supply_hold before update of quantity on public.warehouse_balances
 for each row when (new.quantity < old.quantity) execute function public.check_supply_hold();

create function public.supply_evidence(req uuid,it uuid,ord uuid) returns text language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_array(
 (select jsonb_build_array(status,actual_arrival_date,object_id) from public.requests where id=req),
 (select jsonb_build_array(name,article,quantity,unit) from public.request_items where id=it and request_id=req),
 (select jsonb_build_array(pi.name,pi.qty,p.status) from public.procurement_items pi join public.procurements p on p.id=pi.procurement_id where pi.id=ord and pi.request_id=req),
 (select count(*) from public.stock_movements where request_id=req and type='IN_TRANSIT'),
 (select sum(accepted_qty) from public.warehouse_receipt_batch_lines where request_item_id=it))::text
$$;
revoke all on function public.supply_evidence(uuid,uuid,uuid) from public,anon,authenticated;
create function public.release_closed_supply() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update public.request_supply_links set released_at=now(),released_by=auth.uid() where request_id=old.id and released_at is null;
 return null;
end $$;
revoke all on function public.release_closed_supply() from public,anon,authenticated;
create trigger supply_close after update of archived,status on public.requests for each row when (new.archived or new.status in ('Выполнено','Закрыто','Доставлено','Отмена','Отменено')) execute function public.release_closed_supply();
create trigger supply_delete after delete on public.requests for each row execute function public.release_closed_supply();

create function public.change_supply_link(p_request uuid,p_item uuid,p_order uuid,p_balance uuid,p_qty numeric,p_release uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
 r public.requests%rowtype; i public.request_items%rowtype; b public.warehouse_balances%rowtype;
 uid uuid:=auth.uid(); result uuid; product uuid; held numeric; used numeric;
begin
 select * into strict r from public.requests where id=p_request for update;
 if uid is null or not coalesce(public.user_has_org_access(uid,r.organization_id)
 and public.user_has_permission(uid,r.organization_id,'crm.requests')
 and public.user_has_permission(uid,r.organization_id,'erp.warehouse')
 and public.user_can_edit_requests(uid,r.organization_id)
 and public.user_can_use_qr_warehouse(uid,r.organization_id),false) then raise exception 'Нет доступа'; end if;
 if p_release is not null then
  update public.request_supply_links set released_at=now(),released_by=uid where id=p_release and request_id=r.id and organization_id=r.organization_id and released_at is null returning id into strict result;
  return result;
 end if;
 if r.archived or r.status in ('Выполнено','Закрыто','Доставлено','Отмена','Отменено') or num_nonnulls(p_balance,p_order)<>1 or p_qty is null or p_qty<=0 then raise exception 'Проверьте заявку'; end if;
 select * into strict i from public.request_items where id=p_item and request_id=r.id and organization_id=r.organization_id for update;
 if i.quantity is null or nullif(trim(i.unit),'') is null then raise exception 'Проверьте позицию'; end if;
 select coalesce(sum(qty),0) into held from public.request_supply_links where item_id=i.id and released_at is null;
 select coalesce(sum(accepted_qty),0) into used from public.warehouse_receipt_batch_lines where request_item_id=i.id and organization_id=r.organization_id;
 if held+used+p_qty>i.quantity then raise exception 'Потребность изменилась'; end if;
 if p_order is not null then
  perform 1 from public.procurement_items pi join public.procurements p on p.id=pi.procurement_id
   where pi.id=p_order and pi.request_id=r.id and p.organization_id=r.organization_id and pi.qty>=p_qty
   and lower(p.status) not in ('cancelled','canceled','отменено','отмена') for update of pi,p;
  if not found then raise exception 'Проверьте закупку'; end if;
 else
  select * into strict b from public.warehouse_balances where id=p_balance and organization_id=r.organization_id for update;
  select wp.id into strict product from public.warehouse_units u join public.warehouses w on w.id=b.warehouse_id
   join public.warehouse_products wp on wp.id=coalesce(u.product_id,(select (array_agg(c.id))[1] from public.warehouse_products c where c.organization_id=u.organization_id and lower(trim(c.name))=lower(trim(u.name)) and lower(trim(c.unit))=lower(trim(u.unit)) having count(*)=1)) and wp.organization_id=r.organization_id
   where u.id=b.unit_id and u.organization_id=r.organization_id and w.organization_id=r.organization_id
   and w.object_id=r.object_id and w.archived_at is null and u.source_request_id is distinct from r.id
   and lower(trim(u.unit))=lower(trim(i.unit)) and lower(trim(wp.unit))=lower(trim(i.unit))
   and case when nullif(trim(i.article),'') is not null then lower(trim(i.article))=lower(trim(wp.article)) else lower(trim(i.name))=lower(trim(wp.name)) end;
  if exists(select 1 from public.stock_movements where request_id=r.id and product_id=product and type in ('RESERVE','IN_TRANSIT'))
   then raise exception 'Требуется сверка движений'; end if;
  if b.quantity < p_qty+coalesce((select sum(qty) from public.request_supply_links where balance_id=b.id and released_at is null),0)
   then raise exception 'Недостаточно остатка'; end if;
 end if;
 insert into public.request_supply_links(organization_id,request_id,item_id,order_line,balance_id,qty,evidence,created_by)
 values(r.organization_id,r.id,i.id,p_order,p_balance,p_qty,public.supply_evidence(r.id,i.id,p_order),uid) returning id into result;
 return result;
end $$;
revoke all on function public.change_supply_link(uuid,uuid,uuid,uuid,numeric,uuid) from public,anon;
grant execute on function public.change_supply_link(uuid,uuid,uuid,uuid,numeric,uuid) to authenticated;

create function public.request_supply_options(p_request uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare r public.requests%rowtype;
begin
 select * into strict r from public.requests where id=p_request;
 if not coalesce(public.user_has_org_access(auth.uid(),r.organization_id) and public.user_has_permission(auth.uid(),r.organization_id,'crm.requests') and public.user_has_permission(auth.uid(),r.organization_id,'erp.warehouse'),false) then raise exception 'Нет доступа'; end if;
 return jsonb_build_object(
 'links',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'item',item_id,'order',order_line,'qty',qty,'stale',evidence<>public.supply_evidence(r.id,item_id,order_line))) from public.request_supply_links l where l.request_id=r.id and released_at is null),'[]'),
 'orders',coalesce((select jsonb_agg(jsonb_build_object('id',pi.id,'name',pi.name,'qty',pi.qty,'status',p.status)) from public.procurement_items pi join public.procurements p on p.id=pi.procurement_id where pi.request_id=r.id and p.organization_id=r.organization_id and pi.qty>0),'[]'),
 'balances',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'product',coalesce(u.product_id,(select (array_agg(c.id))[1] from public.warehouse_products c where c.organization_id=u.organization_id and lower(trim(c.name))=lower(trim(u.name)) and lower(trim(c.unit))=lower(trim(u.unit)) having count(*)=1)),'name',w.name,'batch',concat_ws(' · ',u.name,u.serial_number,u.batch_number),'unit',u.unit,'qty',b.quantity-coalesce((select sum(qty) from public.request_supply_links where balance_id=b.id and released_at is null),0))) from public.warehouse_balances b join public.warehouse_units u on u.id=b.unit_id join public.warehouses w on w.id=b.warehouse_id
 where b.organization_id=r.organization_id and u.organization_id=r.organization_id and w.organization_id=r.organization_id and w.object_id=r.object_id and w.archived_at is null and b.quantity>0 and u.source_request_id is distinct from r.id and coalesce(u.product_id,(select (array_agg(c.id))[1] from public.warehouse_products c where c.organization_id=u.organization_id and lower(trim(c.name))=lower(trim(u.name)) and lower(trim(c.unit))=lower(trim(u.unit)) having count(*)=1)) in (select (j->>'product_id')::uuid from jsonb_array_elements(public.request_warehouse_insight(r.id)) j where j->>'match_count'='1')),'[]'));
end $$;
revoke all on function public.request_supply_options(uuid) from public,anon;
grant execute on function public.request_supply_options(uuid) to authenticated;
