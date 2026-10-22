-- Live teacher dashboard: when a student joins or leaves a course, the course owner's open
-- dashboard refreshes right away instead of on the next page load.
--   * a trigger broadcasts { op, course_id } on the owner's PRIVATE Realtime topic
--     'instructor:<owner id>' (no student details on the wire; the page re-reads under RLS)
--   * only that owner may listen to the topic (policy on realtime.messages)
-- Rollback: drop the trigger, the function and the policy below.

create or replace function private.broadcast_enrollment_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course uuid := coalesce(new.course_id, old.course_id);
  v_instructor uuid;
begin
  -- On a course delete the enrollments cascade after the course is gone: nobody to tell.
  select c.instructor_id into v_instructor from public.courses c where c.id = v_course;
  if v_instructor is not null then
    -- Best effort: a live refresh must never block a student joining or leaving.
    begin
      perform realtime.send(
        jsonb_build_object('op', tg_op, 'course_id', v_course),
        'enrollment',
        'instructor:' || v_instructor,
        true
      );
    exception when others then
      raise warning 'enrollment broadcast failed: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;
revoke all on function private.broadcast_enrollment_change() from public, anon, authenticated;

drop trigger if exists broadcast_enrollment_change on public.enrollments;
create trigger broadcast_enrollment_change after insert or delete on public.enrollments
  for each row execute function private.broadcast_enrollment_change();

drop policy if exists "instructors receive their own live updates" on realtime.messages;
create policy "instructors receive their own live updates" on realtime.messages
  for select to authenticated using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'instructor:' || (select auth.uid())::text
  );
