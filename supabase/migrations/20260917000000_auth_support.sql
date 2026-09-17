-- SANAD auth support. Apply in Supabase -> SQL Editor. Idempotent.
--
-- Why this exists: the Supabase admin SDK has no "get user by email/phone".
-- Paginating admin.listUsers() is O(users) per sign-in, and matching on error
-- strings is undocumented and brittle. An indexed SECURITY DEFINER lookup is
-- the deterministic option, and is the foundation of account deduplication.

-- 1) Canonical contact -> user id -------------------------------------------
-- GoTrue stores auth.users.phone WITHOUT the leading '+', so match both forms.
create or replace function public.find_user_id_by_contact(
  p_email text default null,
  p_phone text default null
)
returns uuid
language sql
security definer
set search_path = ''
stable
as $$
  select u.id
  from auth.users u
  where u.deleted_at is null
    and (
      (p_email is not null and lower(u.email) = lower(p_email))
      or (
        p_phone is not null
        and u.phone in (p_phone, ltrim(p_phone, '+'))
      )
    )
  order by u.created_at asc
  limit 1;
$$;

-- Only the service role may resolve a contact to a user id. Exposing this to
-- anon/authenticated would be an account-enumeration oracle.
revoke all on function public.find_user_id_by_contact(text, text) from public;
revoke all on function public.find_user_id_by_contact(text, text) from anon;
revoke all on function public.find_user_id_by_contact(text, text) from authenticated;

-- 2) profiles.name must tolerate OTP signups --------------------------------
-- The on_auth_user_created trigger was written for OAuth metadata (name/photo).
-- OTP signup supplies neither. If name is NOT NULL with no default, every OTP
-- signup dies with "Database error saving new user".
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'name' and is_nullable = 'NO'
  ) then
    begin
      alter table public.profiles alter column name set default '';
    exception when others then null;
    end;
    alter table public.profiles alter column name drop not null;
  end if;
end $$;

-- 3) Index supporting the lookup above --------------------------------------
-- Best-effort: Supabase does not grant ownership of auth.users, so creating an
-- index there raises "must be owner of table users". Skipped rather than
-- failing the migration; auth.users is small at MVP scale and GoTrue already
-- indexes the columns it looks up itself.
do $$
begin
  execute 'create index if not exists users_phone_idx on auth.users (phone)';
exception when others then
  raise notice 'skipped auth.users phone index: %', sqlerrm;
end $$;
