-- FR48 (Manage Profile): every account can upload, replace or remove a profile photo.
--
-- Photos live in a public bucket at `<userId>/<random>.<png|jpg|webp>`. The first folder
-- MUST be the owner's id: the Storage policies below key off it, so nobody can write into
-- (or delete from) someone else's folder. profiles.profile_photo holds either that path or
-- the https URL Google gives at sign-in (copied by the on_auth_user_created trigger).

-- 1) The bucket. Created here (not only in config.toml) so `db push` makes it everywhere.
--    Raster images up to 2 MB. No SVG: the bucket is public and SVG can carry script.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2) Storage policies: only your own folder. Reading the images needs no policy (public
--    bucket URLs skip RLS); the select policy is what Storage needs for upsert/remove, and
--    it is scoped to your own folder so nobody can list other people's photos.
drop policy if exists "users read their own profile photos" on storage.objects;
create policy "users read their own profile photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "users upload their own profile photo" on storage.objects;
create policy "users upload their own profile photo" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "users update their own profile photo" on storage.objects;
create policy "users update their own profile photo" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "users delete their own profile photo" on storage.objects;
create policy "users delete their own profile photo" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 3) profiles.profile_photo shape. The "update their own profile" policy lets a user write
--    any value from the browser, so the database decides what is allowed:
--      - null (no photo),
--      - an http(s) URL (Google's avatar), or
--      - a file directly inside the user's OWN folder.
--    Blocks javascript:/data: URLs and pointing at someone else's photo.
--    NOT VALID: enforced for every new write, without failing on rows that already exist.
alter table public.profiles
  drop constraint if exists profiles_profile_photo_shape;
alter table public.profiles
  add constraint profiles_profile_photo_shape
    check (
      profile_photo is null
      or (
        char_length(profile_photo) <= 2048
        and (
          profile_photo ~* '^https?://[^[:space:]]+$'
          or profile_photo ~ ('^' || id::text || '/[A-Za-z0-9-]{1,64}\.(png|jpg|webp)$')
        )
      )
    ) not valid;
