ALTER TABLE public.requests ADD COLUMN commercial_offers jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(commercial_offers) = 'array' AND jsonb_array_length(commercial_offers) <= 5);

CREATE POLICY "Organization members can read request offer attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'request-documents'
  AND EXISTS (
    SELECT 1 FROM public.requests AS request
    JOIN public.user_organizations AS membership ON membership.organization_id = request.organization_id
    WHERE membership.user_id = (SELECT auth.uid())
      AND request.id::text = (storage.foldername(objects.name))[1]
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(request.commercial_offers) AS offer
        WHERE right(offer->>'url', length(objects.name) + 1) = '/' || objects.name
      )
  )
);
