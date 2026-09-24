-- FR03 / FR04: create + update an academy (name, description, URL slug, branding, visibility).
-- The app validates the same rules; these constraints make them hold for any client.

-- One academy per instructor (decided 2026-09-24).
alter table public.academies
  add constraint academies_instructor_id_key unique (instructor_id);

alter table public.academies
  add constraint academies_name_length
    check (char_length(btrim(name)) between 2 and 80),
  add constraint academies_description_length
    check (description is null or char_length(description) <= 1000),
  -- 3-40 chars, lower-case letters/digits/hyphens, no leading/trailing/double hyphen
  add constraint academies_url_slug_format
    check (url_slug is null or (url_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and url_slug !~ '--')),
  -- branding = { "logo_path": "<academyId>/<file>", "primary_color": "#rrggbb" }
  add constraint academies_branding_shape
    check (
      branding is null or (
        jsonb_typeof(branding) = 'object'
        and (branding->>'primary_color' is null or branding->>'primary_color' ~ '^#[0-9a-f]{6}$')
        and (branding->>'logo_path' is null or branding->>'logo_path' like id::text || '/%')
      )
    );

-- The original insert policy compared the academy NAME (storage.foldername(a.name)) instead of the
-- object's path, so no upload could ever pass. Key it off the object's first folder = academy id.
drop policy if exists "instructors upload their own academy branding" on storage.objects;
create policy "instructors upload their own academy branding" on storage.objects
  for insert with check (
    bucket_id = 'academy-branding' and exists (
      select 1 from public.academies a
      where a.id::text = (storage.foldername(objects.name))[1] and a.instructor_id = auth.uid()));

create policy "instructors update their own academy branding" on storage.objects
  for update using (
    bucket_id = 'academy-branding' and exists (
      select 1 from public.academies a
      where a.id::text = (storage.foldername(objects.name))[1] and a.instructor_id = auth.uid()))
  with check (
    bucket_id = 'academy-branding' and exists (
      select 1 from public.academies a
      where a.id::text = (storage.foldername(objects.name))[1] and a.instructor_id = auth.uid()));

create policy "instructors delete their own academy branding" on storage.objects
  for delete using (
    bucket_id = 'academy-branding' and exists (
      select 1 from public.academies a
      where a.id::text = (storage.foldername(objects.name))[1] and a.instructor_id = auth.uid()));

-- Logos only: raster images up to 2 MB. SVG is excluded because it can carry script and this bucket is public.
update storage.buckets
  set file_size_limit = 2097152,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
  where id = 'academy-branding';
