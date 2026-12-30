ALTER TABLE public.requests ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN is_project boolean DEFAULT false,
 ADD COLUMN priority text, ADD COLUMN amount numeric, ADD COLUMN amount_2 numeric, ADD COLUMN amount_3 numeric,
 ADD COLUMN contractor text, ADD COLUMN invoice_number text, ADD COLUMN invoice_number_2 text, ADD COLUMN invoice_number_3 text;
ALTER TABLE public.request_objects ADD COLUMN contract_number text;
CREATE TABLE public.planner_tasks(id uuid PRIMARY KEY,organization_id uuid,title text,assignee_name text,due_date date,
 archived_at timestamptz,hidden_auto boolean,is_private boolean,status text);
CREATE TABLE public.agent_report_data(id uuid PRIMARY KEY,organization_id uuid,period_start date,period_end date);
CREATE TABLE public.agent_report_rows(id uuid DEFAULT gen_random_uuid(),report_id uuid REFERENCES public.agent_report_data(id),
 row_number integer,tmc text,contractor text,invoice_number text,amount numeric);
CREATE FUNCTION public.crss_report_access(o uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT public.user_is_org_admin(auth.uid(),o) $$;
CREATE FUNCTION public.user_can_read_org_requests(_org_id uuid,_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT public.user_has_org_access(_user_id,_org_id) $$;
