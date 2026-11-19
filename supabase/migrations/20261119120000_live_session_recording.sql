-- FR35 / FR66: the host can record a live session; the finished recording is added to the
-- course as a video material.
--
-- LiveKit uploads the MP4 into the course's folder of the course-materials bucket
-- (<course id>/recordings/...), so the existing storage policies and material viewer apply.
-- The server (service role) writes these columns, only after checking the caller is the host.
-- published_material_id already existed (unused until now); recording_url stays unused.

alter table public.live_sessions
  add column if not exists recording_status text not null default 'none',
  add column if not exists recording_egress_id text,
  add column if not exists recording_path text;

alter table public.live_sessions drop constraint if exists live_sessions_recording_status_check;
alter table public.live_sessions
  add constraint live_sessions_recording_status_check
  check (recording_status in ('none', 'recording', 'processing', 'ready', 'failed'));

-- Recordings must stay inside their own course's folder.
alter table public.live_sessions drop constraint if exists live_sessions_recording_path_check;
alter table public.live_sessions
  add constraint live_sessions_recording_path_check
  check (recording_path is null or recording_path like course_id::text || '/recordings/%');

-- The webhook finds a session by its recording id.
create unique index if not exists live_sessions_recording_egress_id_key
  on public.live_sessions (recording_egress_id)
  where recording_egress_id is not null;

-- Only the server (service role) moves a recording through its states. Instructors keep
-- editing their sessions under RLS, but not these columns.
create or replace function private.guard_live_recording_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and (
    new.recording_status is distinct from (case when tg_op = 'INSERT' then 'none' else old.recording_status end)
    or new.recording_egress_id is distinct from (case when tg_op = 'INSERT' then null else old.recording_egress_id end)
    or new.recording_path is distinct from (case when tg_op = 'INSERT' then null else old.recording_path end)
    or new.published_material_id is distinct from (case when tg_op = 'INSERT' then null else old.published_material_id end)
  ) then
    raise exception 'recording fields are managed by the server' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_live_recording_columns() from public, anon, authenticated;

drop trigger if exists live_sessions_guard_recording on public.live_sessions;
create trigger live_sessions_guard_recording
  before insert or update on public.live_sessions
  for each row execute function private.guard_live_recording_columns();

-- FR66: publish a finished recording in one transaction. Locks the session, adds the video
-- to the end of the course's materials and links it. Returns the new material id, or null
-- when there is nothing to publish (already published, failed, or never recorded).
create or replace function public.publish_live_recording(p_session_id uuid, p_size_bytes bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.live_sessions%rowtype;
  v_material uuid;
begin
  select * into v_session
  from public.live_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.recording_status not in ('recording', 'processing')
     or v_session.recording_path is null then
    return null;
  end if;

  -- Serialise with other material inserts of the course so "order" stays unique.
  perform 1 from public.courses c where c.id = v_session.course_id for update;

  insert into public.course_materials (course_id, type, file_url, title, size_bytes, mime_type, "order")
  values (
    v_session.course_id,
    'video',
    v_session.recording_path,
    v_session.title,
    p_size_bytes,
    'video/mp4',
    coalesce((select max(m."order") + 1 from public.course_materials m where m.course_id = v_session.course_id), 0)
  )
  returning id into v_material;

  update public.live_sessions
  set recording_status = 'ready', published_material_id = v_material
  where id = p_session_id;

  return v_material;
end;
$$;
revoke all on function public.publish_live_recording(uuid, bigint) from public, anon, authenticated;
grant execute on function public.publish_live_recording(uuid, bigint) to service_role;
