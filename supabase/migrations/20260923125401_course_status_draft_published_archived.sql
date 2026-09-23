-- Course lifecycle: draft -> published -> archived (archive replaces deleting courses that have students)
create type public.course_status as enum ('draft', 'published', 'archived');
alter table public.courses add column status public.course_status not null default 'draft';
create index courses_status_idx on public.courses(status);

-- D-6: basic data sanity
alter table public.courses add constraint courses_price_non_negative check (price >= 0);
alter table public.courses add constraint courses_title_not_blank check (length(btrim(title)) > 0);

-- Replace the single ALL policy with per-command policies
drop policy if exists "instructors manage their own courses" on public.courses;
drop policy if exists "public can view courses of visible academies" on public.courses;

create policy "courses readable by owner, enrolled students, or public if published" on public.courses
  for select using (
    instructor_id = auth.uid()
    or (status = 'published' and exists (
          select 1 from public.academies a where a.id = courses.academy_id and a.visibility = true))
    or exists (
          select 1 from public.enrollments e where e.course_id = courses.id and e.student_id = auth.uid())
  );

create policy "instructors create courses in their own academy" on public.courses
  for insert with check (
    instructor_id = auth.uid()
    and exists (select 1 from public.academies a where a.id = courses.academy_id and a.instructor_id = auth.uid())
  );

create policy "instructors update their own courses" on public.courses
  for update using (instructor_id = auth.uid())
  with check (
    instructor_id = auth.uid()
    and exists (select 1 from public.academies a where a.id = courses.academy_id and a.instructor_id = auth.uid())
  );

-- Hard delete only while nobody is enrolled; otherwise the course must be archived
create policy "instructors delete own courses with no enrollments" on public.courses
  for delete using (
    instructor_id = auth.uid()
    and not exists (select 1 from public.enrollments e where e.course_id = courses.id)
  );

-- D-4 + draft/archive: students can only enroll into published courses of visible academies
drop policy if exists "students enroll themselves" on public.enrollments;
create policy "students enroll themselves" on public.enrollments
  for insert with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.courses c join public.academies a on a.id = c.academy_id
      where c.id = enrollments.course_id and c.status = 'published' and a.visibility = true)
  );
