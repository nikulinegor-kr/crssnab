-- Client messages can only be authored by the user. Server answers use service_role.
CREATE POLICY intelligence_user_messages_only ON public.ai_messages AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (role='user');
GRANT INSERT ON public.ai_messages TO service_role;
