-- Disposable PostgreSQL only. Minimal schema for migration regression tests.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA app_private;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE organizations(id uuid PRIMARY KEY);
CREATE TABLE user_organizations(user_id uuid,organization_id uuid,is_active boolean,role text);
CREATE FUNCTION public.user_has_org_access(u uuid,o uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_organizations WHERE user_id=u AND organization_id=o AND is_active) $$;
CREATE FUNCTION public.user_is_org_admin(u uuid,o uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_organizations WHERE user_id=u AND organization_id=o AND is_active AND role IN ('admin','owner')) $$;
CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text);
CREATE TABLE requests(id uuid PRIMARY KEY,organization_id uuid,description text,object_id uuid,archived boolean DEFAULT false,
 status text,payment_status text,payment_percentage numeric,payment_percent numeric,shipment_date date,
 planned_delivery_date date,delivery_date date,actual_arrival_date date,waybill_number text,executor text);
CREATE TABLE request_objects(id uuid PRIMARY KEY,organization_id uuid,name text);
CREATE TABLE request_shipments(id uuid PRIMARY KEY,organization_id uuid,request_id uuid,load_date date,status text, origin_city text,destination_city text,transport_company text,
 planned_arrival_date date,actual_arrival_date date,waybill_number text);
CREATE TABLE warehouse_receipt_batches(id uuid PRIMARY KEY,organization_id uuid,request_id uuid);
CREATE TABLE notifications(id uuid DEFAULT gen_random_uuid(),user_id uuid,organization_id uuid,type text,title text,message text,link text);
CREATE TABLE telegram_settings(organization_id uuid,deadline_chat_id text);
CREATE TABLE notification_queue(organization_id uuid,event_type text,entity_type text,entity_id text,platform text,group_id text,
 payload jsonb,dedup_key text,status text DEFAULT 'queued',next_attempt_at timestamptz DEFAULT now());
CREATE TABLE app_private.config(key text PRIMARY KEY,value text);
