REVOKE EXECUTE ON FUNCTION public.check_delivery_arrived() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_delivery_arrived() TO service_role;