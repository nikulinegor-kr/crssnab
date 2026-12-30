CREATE TABLE public.request_items(id uuid PRIMARY KEY,organization_id uuid,request_id uuid,quantity numeric);
CREATE TABLE public.warehouse_receipt_batch_lines(id uuid PRIMARY KEY,batch_id uuid,organization_id uuid,request_item_id uuid,expected_qty numeric,accepted_qty numeric,defect_qty numeric);
CREATE TABLE public.warehouse_request_receipts(id uuid PRIMARY KEY,organization_id uuid,request_id uuid);
