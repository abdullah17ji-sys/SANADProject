-- FR72 / FR08: per-material "AI content extraction" switch and pipeline state.
--
-- ai_status is for DISPLAY (badge in the materials list). Retrieval never reads it:
-- it only returns chunks whose file_hash = ai_active_hash, so replacing a file (FR10)
-- keeps the old knowledge base searchable until the new one is fully written.
create type public.material_ai_status as enum (
  'disabled',     -- instructor switched AI extraction off
  'queued',
  'processing',
  'ready',
  'failed',       -- see ai_error; the instructor can retry
  'needs_ocr',    -- scanned / image-only PDF, no extractable text
  'unsupported'   -- file type has no extractor yet (video, image, ...)
);

alter table public.course_materials
  add column ai_enabled     boolean                   not null default true,
  add column ai_status      public.material_ai_status not null default 'queued',
  add column ai_error       text,
  add column ai_updated_at  timestamptz               not null default now(),
  add column ai_active_hash text;
