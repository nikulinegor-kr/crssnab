-- Extend restricted request attachment buckets while retaining existing formats.
UPDATE storage.buckets AS bucket
SET allowed_mime_types = ARRAY(
  SELECT DISTINCT mime
  FROM unnest(bucket.allowed_mime_types || CASE
    WHEN bucket.id = 'request-photos' THEN formats.images
    ELSE formats.images || formats.documents
  END) AS types(mime)
  ORDER BY mime
)
FROM (VALUES (
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp',
    'image/tiff', 'image/heic', 'image/heif', 'image/avif'
  ],
  ARRAY[
    'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text', 'application/rtf', 'text/rtf',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.spreadsheet', 'text/csv', 'text/plain'
  ]
)) AS formats(images, documents)
WHERE bucket.id IN ('request-documents', 'request-photos')
  AND cardinality(bucket.allowed_mime_types) > 0;
