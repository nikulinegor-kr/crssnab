-- Physical receiver is independent of the authenticated posting user.
create table public.warehouse_receivers (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 full_name text not null check (length(btrim(full_name)) between 3 and 200),
 name_key text generated always as (lower(regexp_replace(btrim(full_name), '[[:space:]]+', ' ', 'g'))) stored,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique (organization_id, name_key)
);
alter table public.warehouse_receivers enable row level security;
create policy receiver_read on public.warehouse_receivers for select to authenticated
 using (public.user_has_org_access(auth.uid(), organization_id));
grant select on public.warehouse_receivers to authenticated;
alter table public.warehouse_receipt_batches add column physical_receiver_id uuid references public.warehouse_receivers(id);
alter table public.warehouse_receipt_batches add column physical_receiver_name text;
create table public.warehouse_receiver_changes (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 batch_id uuid not null references public.warehouse_receipt_batches(id),
 old_name text, new_name text not null,
 changed_by uuid not null references auth.users(id),
 changed_at timestamptz not null default now()
);
alter table public.warehouse_receiver_changes enable row level security;
create policy receiver_changes_read on public.warehouse_receiver_changes for select to authenticated
 using (public.user_has_org_access(auth.uid(), organization_id));
grant select on public.warehouse_receiver_changes to authenticated;
-- The original posting function retains its validation and stock transaction.
create function public.stamp_physical_receiver() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare ctx jsonb;
begin
 if nullif(current_setting('crss.receipt_receiver', true),'') is not null then
  ctx := current_setting('crss.receipt_receiver', true)::jsonb;
  if new.request_id = (ctx->>'request')::uuid and new.organization_id = (ctx->>'org')::uuid then
   new.physical_receiver_id := (ctx->>'id')::uuid;
   new.physical_receiver_name := ctx->>'name';
   new.receiver_name := ctx->>'name';
  end if;
 end if;
 return new;
end $$;
create trigger stamp_physical_receiver before insert on public.warehouse_receipt_batches
 for each row execute function public.stamp_physical_receiver();

create function public.receive_request_with_receiver(
 _operation_key uuid, _request_id uuid, _warehouse_id uuid, _receiver_name text,
 _lines jsonb, _confirm_discrepancy boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare org uuid; rid uuid; nm text; result jsonb;
begin
 select organization_id into org from public.requests where id=_request_id;
 if auth.uid() is null or org is null or not public.user_has_org_access(auth.uid(),org) then
  raise exception 'Нет доступа' using errcode='42501';
 end if;
 nm := regexp_replace(btrim(_receiver_name), '[[:space:]]+', ' ', 'g');
 if nm is null or length(nm) not between 3 and 200 then raise exception 'Укажите ФИО принимающего'; end if;
 insert into public.warehouse_receivers(organization_id,full_name,created_by) values(org,nm,auth.uid())
 on conflict (organization_id,name_key) do nothing;
 select id,full_name into rid,nm from public.warehouse_receivers
 where organization_id=org and name_key=lower(nm);
 perform set_config('crss.receipt_receiver',jsonb_build_object('request',_request_id,'org',org,'id',rid,'name',nm)::text,true);
 result := public.receive_request_partial(_operation_key,_request_id,_warehouse_id,auth.uid(),_lines,_confirm_discrepancy);
 perform set_config('crss.receipt_receiver','',true);
 return result;
end $$;
revoke all on function public.receive_request_with_receiver(uuid,uuid,uuid,text,jsonb,boolean) from public, anon;
grant execute on function public.receive_request_with_receiver(uuid,uuid,uuid,text,jsonb,boolean) to authenticated;

create function public.correct_receipt_receiver(_batch uuid, _name text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.warehouse_receipt_batches; rid uuid; nm text;
begin
 select * into b from public.warehouse_receipt_batches where id=_batch for update;
 if not found or auth.uid() is null or not public.user_can_edit_requests(auth.uid(),b.organization_id) then
  raise exception 'Нет права корректировки' using errcode='42501';
 end if;
 nm:=regexp_replace(btrim(_name),'[[:space:]]+',' ','g');
 if nm is null or length(nm) not between 3 and 200 then raise exception 'Укажите ФИО'; end if;
 insert into public.warehouse_receivers(organization_id,full_name,created_by) values(b.organization_id,nm,auth.uid())
 on conflict (organization_id,name_key) do nothing;
 select id,full_name into rid,nm from public.warehouse_receivers where organization_id=b.organization_id and name_key=lower(nm);
 insert into public.warehouse_receiver_changes(organization_id,batch_id,old_name,new_name,changed_by)
 values(b.organization_id,b.id,coalesce(b.physical_receiver_name,b.receiver_name),nm,auth.uid());
 update public.warehouse_receipt_batches set physical_receiver_id=rid,physical_receiver_name=nm,receiver_name=nm where id=b.id;
end $$;
revoke all on function public.correct_receipt_receiver(uuid,text) from public,anon;
grant execute on function public.correct_receipt_receiver(uuid,text) to authenticated;
