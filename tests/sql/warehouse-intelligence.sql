\set ON_ERROR_STOP on
-- Disposable database only. Minimal schema for migration and permission regression tests.
create role authenticated; create role anon;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table organizations(id uuid primary key);
create table user_organizations(user_id uuid, organization_id uuid, is_active boolean, role text);
create function user_has_org_access(u uuid,o uuid) returns boolean language sql stable security definer as $$select exists(select 1 from user_organizations where user_id=u and organization_id=o and is_active)$$;
create function user_can_edit_requests(u uuid,o uuid) returns boolean language sql stable security definer as $$select exists(select 1 from user_organizations where user_id=u and organization_id=o and is_active and role in ('owner','admin','editor'))$$;
create function user_has_permission(u uuid,o uuid,k text) returns boolean language sql stable as $$select public.user_has_org_access(u,o)$$;
create table requests(id uuid primary key,organization_id uuid,description text,quantity numeric,unit text,object_id uuid);
create table request_items(id uuid primary key,organization_id uuid,request_id uuid,name text,article text,quantity numeric,unit text);
create table warehouse_products(id uuid primary key,organization_id uuid,name text,article text,unit text,min_stock numeric);
create table warehouses(id uuid primary key,organization_id uuid,name text,object_id uuid,archived_at timestamptz);
create table stock_movements(product_id uuid,warehouse_id uuid,organization_id uuid,type text,quantity numeric,created_at timestamptz default now());
create table warehouse_receipt_batches(id uuid primary key default gen_random_uuid(),organization_id uuid,request_id uuid,receiver_name text);
create function receive_request_partial(uuid,uuid,uuid,uuid,jsonb,boolean) returns jsonb language plpgsql as $$
declare b uuid; o uuid; begin
 select organization_id into o from requests where id=$2;
 insert into warehouse_receipt_batches(organization_id,request_id,receiver_name) values(o,$2,'CRM') returning id into b;
 return jsonb_build_object('batch_id',b);
end $$;
\ir ../../supabase/migrations/20270104120000_receipt_receivers.sql
\ir ../../supabase/migrations/20270104121000_warehouse_intelligence.sql
insert into auth.users values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into organizations values('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into user_organizations values('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',true,'editor');
insert into requests values('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Болт',10,'шт','30000000-0000-0000-0000-000000000001');
insert into warehouse_products values('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Болт',null,'шт',2);
insert into warehouses values('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Склад','30000000-0000-0000-0000-000000000001',null);
insert into stock_movements(product_id,warehouse_id,organization_id,type,quantity) values
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','IN',12),
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','RESERVE',5);
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
select receive_request_with_receiver(gen_random_uuid(),'20000000-0000-0000-0000-000000000001',gen_random_uuid(),'Иванов  Иван', '[]',false);
select receive_request_with_receiver(gen_random_uuid(),'20000000-0000-0000-0000-000000000001',gen_random_uuid(),'иванов Иван', '[]',false);
do $$begin
 if (select count(*) from warehouse_receivers)<>1 then raise exception 'duplicate'; end if;
 if (request_warehouse_insight('20000000-0000-0000-0000-000000000001')->0->'warehouses'->0->>'available')::numeric<>7 then raise exception 'availability'; end if;
end $$;
select correct_receipt_receiver((select id from warehouse_receipt_batches limit 1),'Петров Петр');
do $$begin if (select count(*) from warehouse_receiver_changes)<>1 then raise exception 'audit'; end if; end $$;
select set_config('test.uid','00000000-0000-0000-0000-000000000002',false);
do $$begin
 begin
  perform receive_request_with_receiver(gen_random_uuid(),'20000000-0000-0000-0000-000000000001',gen_random_uuid(),'Чужой', '[]',false);
  raise exception 'access bypass';
 exception when insufficient_privilege then null; end;
end $$;
