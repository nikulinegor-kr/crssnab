-- Stored public-format URLs are identifiers only. Clients use signed URLs or JWT downloads.
UPDATE storage.buckets SET public = false WHERE id = 'material-statements' AND public;

CREATE POLICY material_storage_active_permission ON storage.objects
AS RESTRICTIVE FOR ALL TO authenticated
USING (
  bucket_id <> 'material-statements' OR EXISTS (
    SELECT 1 FROM public.user_organizations AS membership
    WHERE membership.user_id = auth.uid() AND membership.is_active
      AND membership.organization_id::text = (storage.foldername(objects.name))[1]
      AND public.user_has_permission(auth.uid(), membership.organization_id, 'project.material_statements')
      AND (public.user_is_org_admin(auth.uid(), membership.organization_id) OR NOT EXISTS (
        SELECT 1 FROM public.user_permissions AS permission
        WHERE permission.organization_id = membership.organization_id
          AND permission.user_id = auth.uid() AND permission.permission_key = 'project'
          AND NOT permission.allowed
      ))
  )
);
