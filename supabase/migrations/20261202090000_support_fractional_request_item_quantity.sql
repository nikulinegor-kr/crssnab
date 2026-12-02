BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.request_items
  ALTER COLUMN quantity TYPE numeric USING quantity::numeric;

COMMIT;
