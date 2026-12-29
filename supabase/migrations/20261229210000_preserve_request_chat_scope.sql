-- ON DELETE SET NULL must never reclassify a request chat as a general chat.
ALTER TABLE public.ai_conversations ADD COLUMN request_scoped boolean NOT NULL DEFAULT false;
UPDATE public.ai_conversations c SET request_scoped=true
WHERE c.request_id IS NOT NULL
  OR c.title ~ '^Заявка[[:space:]]+[^[:space:]]*[0-9][^[:space:]]*$'
  OR EXISTS (SELECT FROM public.requests r WHERE r.organization_id=c.organization_id
    AND c.title='Заявка ' || r.request_number);

CREATE FUNCTION public.preserve_request_chat_scope() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.request_scoped := NEW.request_id IS NOT NULL;
  ELSE
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR (NEW.request_id IS NOT NULL AND NEW.request_id IS DISTINCT FROM OLD.request_id)
    THEN RAISE EXCEPTION 'Conversation scope is immutable' USING ERRCODE='42501'; END IF;
    NEW.request_scoped := OLD.request_scoped;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.preserve_request_chat_scope() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER preserve_request_chat_scope BEFORE INSERT OR UPDATE ON public.ai_conversations
FOR EACH ROW EXECUTE FUNCTION public.preserve_request_chat_scope();

CREATE POLICY intelligence_preserve_request_scope ON public.ai_conversations
AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT request_scoped OR request_id IS NOT NULL)
WITH CHECK (NOT request_scoped OR request_id IS NOT NULL);
