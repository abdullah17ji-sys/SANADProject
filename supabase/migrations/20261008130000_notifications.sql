-- In-app notifications (header bell). Rows are created only by the triggers below, which run as
-- the table owner; users can read, mark as read and delete their OWN rows, nothing else.
-- Instructors can switch kinds off in Settings > Notifications (stored in their auth metadata
-- as notification_prefs); a missing preference means "on".

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('enrollment', 'completion', 'certificate')),
  data       jsonb not null default '{}'::jsonb,
  action_url text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, update (read_at), delete on public.notifications to authenticated;

drop policy if exists "users read their notifications" on public.notifications;
create policy "users read their notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "users update their notifications" on public.notifications;
create policy "users update their notifications" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "users delete their notifications" on public.notifications;
create policy "users delete their notifications" on public.notifications
  for delete to authenticated using (user_id = auth.uid());

-- True unless the user turned this kind off in Settings > Notifications.
create or replace function private.wants_notification(p_user uuid, p_pref text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (u.raw_user_meta_data -> 'notification_prefs' ->> p_pref)::boolean
       from auth.users u where u.id = p_user),
    true);
$$;
revoke all on function private.wants_notification(uuid, text) from public, anon, authenticated;

create or replace function private.notify_new_enrollment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course record;
  v_student text;
begin
  select c.id, c.title, c.instructor_id into v_course from public.courses c where c.id = new.course_id;
  if v_course.id is null or not private.wants_notification(v_course.instructor_id, 'newEnrollments') then
    return new;
  end if;
  select p.name into v_student from public.profiles p where p.id = new.student_id;
  insert into public.notifications (user_id, kind, data, action_url)
  values (
    v_course.instructor_id,
    'enrollment',
    jsonb_build_object('student', coalesce(v_student, ''), 'course', v_course.title),
    '/dashboard/courses/' || v_course.id || '/students'
  );
  return new;
end;
$$;
revoke all on function private.notify_new_enrollment() from public, anon, authenticated;
drop trigger if exists notify_new_enrollment on public.enrollments;
create trigger notify_new_enrollment after insert on public.enrollments
  for each row execute function private.notify_new_enrollment();

create or replace function private.notify_course_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course record;
  v_student text;
begin
  if new.progress_percent < 100 or (tg_op = 'UPDATE' and old.progress_percent >= 100) then
    return new;
  end if;
  select c.id, c.title, c.instructor_id into v_course from public.courses c where c.id = new.course_id;
  if v_course.id is null or not private.wants_notification(v_course.instructor_id, 'courseCompletions') then
    return new;
  end if;
  select p.name into v_student from public.profiles p where p.id = new.student_id;
  insert into public.notifications (user_id, kind, data, action_url)
  values (
    v_course.instructor_id,
    'completion',
    jsonb_build_object('student', coalesce(v_student, ''), 'course', v_course.title),
    '/dashboard/courses/' || v_course.id || '/students'
  );
  return new;
end;
$$;
revoke all on function private.notify_course_completion() from public, anon, authenticated;
drop trigger if exists notify_course_completion on public.progress;
create trigger notify_course_completion after insert or update of progress_percent on public.progress
  for each row execute function private.notify_course_completion();

create or replace function private.notify_certificate_issued()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  select c.title into v_title from public.courses c where c.id = new.course_id;
  insert into public.notifications (user_id, kind, data, action_url)
  values (new.student_id, 'certificate', jsonb_build_object('course', coalesce(v_title, '')), '/dashboard/certificates');
  return new;
end;
$$;
revoke all on function private.notify_certificate_issued() from public, anon, authenticated;
drop trigger if exists notify_certificate_issued on public.certificates;
create trigger notify_certificate_issued after insert on public.certificates
  for each row execute function private.notify_certificate_issued();
