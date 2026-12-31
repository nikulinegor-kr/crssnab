-- Persist only reply observations; no Gmail message bodies or credentials in CRM.
ALTER TABLE public.procurement_mail_messages
 ADD COLUMN reply_count integer CHECK (reply_count>=0),
 ADD COLUMN reply_checked_at timestamptz,
 ADD COLUMN reply_check_attempted_at timestamptz,
 ADD COLUMN reply_check_error boolean NOT NULL DEFAULT false;
CREATE INDEX procurement_mail_checks_due ON public.procurement_mail_messages
 (organization_id,reply_check_attempted_at NULLS FIRST,sent_at)
 WHERE state='sent' AND gmail_thread_id IS NOT NULL;
-- Service-only, bounded, atomic lease. Skip old correspondence and closed requests.
CREATE FUNCTION public.claim_procurement_mail_checks(p_org uuid)
RETURNS TABLE(id uuid,recipient text,gmail_message_id text,gmail_thread_id text,sent_at timestamptz,reply_check_attempted_at timestamptz)
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 WITH due AS (
  SELECT m.id FROM public.procurement_mail_messages m
  WHERE m.organization_id=p_org AND m.state='sent' AND m.gmail_thread_id IS NOT NULL AND m.gmail_message_id IS NOT NULL
    AND m.sent_at>=now()-interval '30 days'
    AND (m.reply_check_attempted_at IS NULL OR m.reply_check_attempted_at<=now()-interval '30 minutes')
    AND EXISTS (SELECT 1 FROM public.requests r WHERE r.organization_id=p_org AND r.id=ANY(m.request_ids)
      AND NOT coalesce(r.archived,false) AND NOT coalesce(r.is_project,false)
      AND r.status NOT IN ('Выполнено','Доставлено','Закрыто','Отменено','Отмена','Исключить','Отклонено'))
  ORDER BY m.reply_check_attempted_at NULLS FIRST, m.sent_at DESC,m.id
  LIMIT 10 FOR UPDATE OF m SKIP LOCKED
 )
 UPDATE public.procurement_mail_messages m SET reply_check_attempted_at=clock_timestamp()
 FROM due WHERE m.id=due.id AND m.organization_id=p_org
 RETURNING m.id,m.recipient,m.gmail_message_id,m.gmail_thread_id,m.sent_at,m.reply_check_attempted_at
$$;
REVOKE ALL ON FUNCTION public.claim_procurement_mail_checks(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_procurement_mail_checks(uuid) TO service_role;
-- Existing verified private scheduler secret; no key is exposed in migration or client.
CREATE FUNCTION public.tick_procurement_mail() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE hook text; base text;
BEGIN
 SELECT value INTO hook FROM app_private.config WHERE key='apns_hook_secret';
 SELECT value INTO base FROM app_private.config WHERE key='functions_base_url';
 IF hook IS NOT NULL AND nullif(base,'') IS NOT NULL THEN
  PERFORM net.http_post(url:=base||'/procurement-mail-sync',
    headers:=jsonb_build_object('Content-Type','application/json','x-cron-hook',hook),body:='{}'::jsonb);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.tick_procurement_mail() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tick_procurement_mail() TO service_role;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') OR NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') THEN
  RAISE EXCEPTION 'pg_cron and pg_net are required for mail tracking';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.config WHERE key='apns_hook_secret' AND nullif(value,'') IS NOT NULL) THEN
  RAISE EXCEPTION 'Existing verified scheduler hook is not configured';
 END IF;
 PERFORM cron.schedule('crm-procurement-mail-sync','*/5 * * * *','SELECT public.tick_procurement_mail()');
END $$;

-- Employee-specific optional signature; organization default remains unchanged.
CREATE TABLE public.procurement_mail_user_signatures (
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 signature text NOT NULL CHECK(length(signature)<=1000 AND length(btrim(signature))>0),
 PRIMARY KEY(organization_id,user_id)
);
ALTER TABLE public.procurement_mail_user_signatures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.procurement_mail_user_signatures FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.procurement_mail_user_signatures TO authenticated;
GRANT ALL ON public.procurement_mail_user_signatures TO service_role;
CREATE POLICY procurement_mail_user_signature_self ON public.procurement_mail_user_signatures FOR ALL TO authenticated
 USING(user_id=auth.uid() AND public.user_has_org_access(auth.uid(),organization_id))
 WITH CHECK(user_id=auth.uid() AND public.user_has_org_access(auth.uid(),organization_id));
