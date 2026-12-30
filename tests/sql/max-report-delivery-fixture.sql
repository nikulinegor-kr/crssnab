CREATE TABLE public.max_groups(id uuid PRIMARY KEY, organization_id uuid, group_id text, group_name text, is_active boolean);
ALTER TABLE public.notification_queue ADD COLUMN group_name text, ADD COLUMN last_error text;
