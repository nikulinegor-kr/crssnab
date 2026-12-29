-- Импорт читает Google-таблицы общим служебным аккаунтом, поэтому источник нельзя брать из запроса:
-- допустимы только таблицы, заранее закреплённые за организацией на сервере.
CREATE TABLE public.organization_import_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  spreadsheet_id text NOT NULL CHECK (spreadsheet_id ~ '^[A-Za-z0-9_-]{20,120}$'),
  title text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, spreadsheet_id)
);

GRANT SELECT ON public.organization_import_sheets TO authenticated;
GRANT ALL ON public.organization_import_sheets TO service_role;

ALTER TABLE public.organization_import_sheets ENABLE ROW LEVEL SECURITY;

-- Только чтение для администраторов своей организации; записи из приложения нет ни у кого.
CREATE POLICY "Org admins can view approved import sheets"
  ON public.organization_import_sheets
  FOR SELECT TO authenticated
  USING (public.user_is_org_admin(auth.uid(), organization_id));