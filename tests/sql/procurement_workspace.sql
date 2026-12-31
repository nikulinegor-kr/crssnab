-- Run against a disposable local Supabase database as an administrator.
-- All fixture rows and grants are rolled back.
BEGIN;
SET LOCAL session_replication_role=replica;
INSERT INTO public.organizations(id,name) VALUES
 ('26000000-0000-4000-8000-000000000001','Test A'),('26000000-0000-4000-8000-000000000002','Test B');
INSERT INTO public.user_organizations(user_id,organization_id,role,is_active) VALUES
 ('26000000-0000-4000-8000-000000000011','26000000-0000-4000-8000-000000000001','owner',true),
 ('26000000-0000-4000-8000-000000000012','26000000-0000-4000-8000-000000000001','editor',true);
INSERT INTO public.user_permissions(user_id,organization_id,permission_key,allowed)
 VALUES ('26000000-0000-4000-8000-000000000012','26000000-0000-4000-8000-000000000001','erp.warehouse',true);
INSERT INTO public.request_objects(id,organization_id,name) VALUES
 ('26000000-0000-4000-8000-000000000021','26000000-0000-4000-8000-000000000001','Object A'),
 ('26000000-0000-4000-8000-000000000022','26000000-0000-4000-8000-000000000002','Object B');
INSERT INTO public.warehouse_products(id,organization_id,name) VALUES
 ('26000000-0000-4000-8000-000000000031','26000000-0000-4000-8000-000000000001','Product A'),
 ('26000000-0000-4000-8000-000000000032','26000000-0000-4000-8000-000000000002','Product B');
INSERT INTO public.procurement_material_needs(organization_id,object_id,product_id,quantity,needed_by,created_by)
 VALUES('26000000-0000-4000-8000-000000000001','26000000-0000-4000-8000-000000000021',
 '26000000-0000-4000-8000-000000000031',2,'2027-02-01','26000000-0000-4000-8000-000000000011');
SET LOCAL session_replication_role=origin;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT ON public.request_objects,public.warehouse_products TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','26000000-0000-4000-8000-000000000011',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.procurement_material_needs)<>1 THEN RAISE EXCEPTION 'Owner visibility failed'; END IF;
 BEGIN
  INSERT INTO public.procurement_material_needs(organization_id,object_id,product_id,quantity,needed_by)
  VALUES('26000000-0000-4000-8000-000000000001','26000000-0000-4000-8000-000000000022','26000000-0000-4000-8000-000000000032',1,'2027-02-01');
  RAISE EXCEPTION 'Cross-organization references allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','26000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.procurement_material_needs)<>0 THEN RAISE EXCEPTION 'Missing permission exposed needs'; END IF;
 BEGIN
  INSERT INTO public.procurement_material_needs(organization_id,object_id,product_id,quantity,needed_by)
  VALUES('26000000-0000-4000-8000-000000000001','26000000-0000-4000-8000-000000000021','26000000-0000-4000-8000-000000000031',1,'2027-02-01');
  RAISE EXCEPTION 'Missing permission allowed write';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
