create or replace function private.course_has_enrollments(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.enrollments e where e.course_id = p_course_id);
$$;
revoke all on function private.course_has_enrollments(uuid) from public, anon;
grant execute on function private.course_has_enrollments(uuid) to authenticated;

drop policy if exists "instructors delete own courses with no enrollments" on public.courses;
create policy "instructors delete own courses with no enrollments" on public.courses
  for delete using (
    instructor_id = auth.uid()
    and not private.course_has_enrollments(courses.id)
  );
