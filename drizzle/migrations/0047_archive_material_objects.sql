alter table public.material_objects
  add column if not exists archived_at timestamptz;
