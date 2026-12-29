ALTER TABLE public.ai_conversations ADD COLUMN request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL;
CREATE INDEX ai_conversations_request_scope ON public.ai_conversations(organization_id,user_id,request_id) WHERE request_id IS NOT NULL;
-- Link only unambiguous legacy titles within the same organization.
WITH matches AS (
  SELECT c.id AS conversation_id, min(r.id::text)::uuid AS request_id
  FROM public.ai_conversations c JOIN public.requests r
    ON r.organization_id=c.organization_id AND c.title='Заявка ' || r.request_number::text
  WHERE c.request_id IS NULL GROUP BY c.id HAVING count(*)=1
)
UPDATE public.ai_conversations c SET request_id=m.request_id, title='Обсуждение заявки'
FROM matches m WHERE c.id=m.conversation_id;
-- Unmatched legacy request conversations remain stored but inaccessible.
-- Existing conversations remain intact. Request-scoped conversations require current request access.
CREATE POLICY intelligence_conversation_scope ON public.ai_conversations AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (user_id=auth.uid() AND public.user_has_org_access(auth.uid(),organization_id)
    AND public.user_has_permission(auth.uid(),organization_id,'ai.use')
    AND (title !~ '^Заявка[[:space:]]+[0-9]' OR request_id IS NOT NULL)
    AND (request_id IS NULL OR EXISTS (
      SELECT 1 FROM public.requests r WHERE r.id=ai_conversations.request_id AND r.organization_id=ai_conversations.organization_id
    )))
  WITH CHECK (user_id=auth.uid() AND public.user_has_org_access(auth.uid(),organization_id)
    AND public.user_has_permission(auth.uid(),organization_id,'ai.use')
    AND (title !~ '^Заявка[[:space:]]+[0-9]' OR request_id IS NOT NULL)
    AND (request_id IS NULL OR EXISTS (
      SELECT 1 FROM public.requests r WHERE r.id=ai_conversations.request_id AND r.organization_id=ai_conversations.organization_id
    )));
CREATE POLICY intelligence_message_scope ON public.ai_messages AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id=conversation_id AND c.user_id=auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id=conversation_id AND c.user_id=auth.uid()));
