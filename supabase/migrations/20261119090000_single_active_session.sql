-- NFR04: one active session per account on each site.
--
-- SANAD ('platform') and every academy subdomain ('academy:<slug>') keep their own auth
-- cookie, so the limit is per site: a new sign-in on the same site replaces the previous
-- session there. Sign-in code (service role) calls claim_active_session(); the proxy reads
-- the caller's own row and signs a replaced browser out.

create table if not exists public.active_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  site text not null,
  session_id uuid not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, site),
  constraint active_sessions_site_check
    check (site = 'platform' or site ~ '^academy:[a-z0-9-]{1,63}$')
);

alter table public.active_sessions enable row level security;

-- Users may only read their own rows (the proxy's check). Writes go through the function.
drop policy if exists "users read their own active sessions" on public.active_sessions;
create policy "users read their own active sessions" on public.active_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.active_sessions from anon, authenticated;
grant select on public.active_sessions to authenticated;

-- Records p_session_id as the active session for (p_user_id, p_site) and deletes the one it
-- replaces, which also revokes that session's refresh tokens. Returns the replaced session id,
-- or null when there was none (or it was the same session).
create or replace function public.claim_active_session(
  p_user_id uuid,
  p_site text,
  p_session_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
begin
  if p_user_id is null or p_site is null or p_session_id is null then
    raise exception 'user, site and session are required' using errcode = '22004';
  end if;

  -- Serialises concurrent sign-ins of one user on one site.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|' || p_site, 0));

  select a.session_id into v_old
  from public.active_sessions a
  where a.user_id = p_user_id and a.site = p_site;

  insert into public.active_sessions (user_id, site, session_id)
  values (p_user_id, p_site, p_session_id)
  on conflict (user_id, site)
  do update set session_id = excluded.session_id, claimed_at = now();

  if v_old is null or v_old = p_session_id then
    return null;
  end if;

  -- The proxy already turns the old session away; deleting it also stops its refresh token.
  -- Never let a missing privilege on the auth schema fail the sign-in itself.
  begin
    delete from auth.sessions s where s.id = v_old and s.user_id = p_user_id;
  exception when insufficient_privilege or undefined_table then
    raise warning 'claim_active_session: could not delete session %: %', v_old, sqlerrm;
  end;

  return v_old;
end;
$$;

revoke all on function public.claim_active_session(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_active_session(uuid, text, uuid) to service_role;
