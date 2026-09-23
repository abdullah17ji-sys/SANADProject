-- The materials list needs a human-readable name; file_url holds the private storage path, not a display name.
alter table public.course_materials
  add column title text not null default '',
  add column size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  add column mime_type text;
create index if not exists course_materials_course_order_idx on public.course_materials(course_id, "order");
