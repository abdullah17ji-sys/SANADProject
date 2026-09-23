create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Checks the CALLER's own enrollment only; security definer so it doesn't re-enter RLS on enrollments
create or replace function private.is_enrolled(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments e
    where e.course_id = p_course_id and e.student_id = auth.uid()
  );
$$;
revoke all on function private.is_enrolled(uuid) from public, anon;
grant execute on function private.is_enrolled(uuid) to authenticated;

drop policy if exists "courses readable by owner, enrolled students, or public if published" on public.courses;
create policy "courses readable by owner, enrolled students, or public if published" on public.courses
  for select using (
    instructor_id = auth.uid()
    or (status = 'published' and exists (
          select 1 from public.academies a where a.id = courses.academy_id and a.visibility = true))
    or private.is_enrolled(courses.id)
  );
