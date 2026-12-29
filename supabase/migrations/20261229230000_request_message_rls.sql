-- Respect existing request and participant visibility. Trigger callers retain
-- their own execution context, including the notification service.
ALTER FUNCTION public.build_request_message_by_id(uuid) SECURITY INVOKER;
ALTER FUNCTION public.build_request_message(public.requests) SECURITY INVOKER;
REVOKE EXECUTE ON FUNCTION public.build_request_message_by_id(uuid),
  public.build_request_message(public.requests) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.build_request_message_by_id(uuid),
  public.build_request_message(public.requests) TO authenticated, service_role;

ALTER FUNCTION public.build_assigned_message_by_id(uuid) SECURITY INVOKER;
ALTER FUNCTION public.build_assigned_message(public.requests) SECURITY INVOKER;
ALTER FUNCTION public.build_assigned_message_v2(public.requests) SECURITY INVOKER;
ALTER FUNCTION public.build_incoming_message(public.requests) SECURITY INVOKER;
ALTER FUNCTION public.build_incoming_message_v2(public.requests) SECURITY INVOKER;
REVOKE EXECUTE ON FUNCTION public.build_assigned_message_by_id(uuid),
  public.build_assigned_message(public.requests), public.build_assigned_message_v2(public.requests),
  public.build_incoming_message(public.requests), public.build_incoming_message_v2(public.requests)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.build_assigned_message_by_id(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.build_assigned_message_by_id(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION
  public.build_assigned_message(public.requests), public.build_assigned_message_v2(public.requests),
  public.build_incoming_message(public.requests), public.build_incoming_message_v2(public.requests)
  TO authenticated, service_role;
