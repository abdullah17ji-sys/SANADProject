-- D-5: students can LEAVE a course (delete their own enrollment) but can no longer edit it (e.g. mark it 'done').
-- Leaving removes access everywhere, because every "enrolled student can view" policy checks that the row exists.
-- Progress, quiz attempts and certificates are keyed by student + course, so they survive and resume on re-join.
drop policy if exists "students update their own enrollment status" on public.enrollments;
create policy "students leave their own enrollment" on public.enrollments
  for delete using (student_id = auth.uid());

-- Maintenance mode (decided 2026-09-23): the academy stays visible, enrolled students keep access,
-- but NEW enrollments are blocked while it is on. The UI shows a banner.
drop policy if exists "students enroll themselves" on public.enrollments;
create policy "students enroll themselves" on public.enrollments
  for insert with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.courses c join public.academies a on a.id = c.academy_id
      where c.id = enrollments.course_id
        and c.status = 'published'
        and a.visibility = true
        and a.maintenance_mode = false)
  );

-- All material types allowed (decided 2026-09-23)
alter type public.material_type add value if not exists 'presentation';
alter type public.material_type add value if not exists 'document';
alter type public.material_type add value if not exists 'other';

-- D-2: course owner can replace and delete files in their course's storage folder
create policy "instructors update materials in their own courses" on storage.objects
  for update using (
    bucket_id = 'course-materials' and exists (
      select 1 from public.courses c
      where c.id::text = (storage.foldername(objects.name))[1] and c.instructor_id = auth.uid()))
  with check (
    bucket_id = 'course-materials' and exists (
      select 1 from public.courses c
      where c.id::text = (storage.foldername(objects.name))[1] and c.instructor_id = auth.uid()));

create policy "instructors delete materials in their own courses" on storage.objects
  for delete using (
    bucket_id = 'course-materials' and exists (
      select 1 from public.courses c
      where c.id::text = (storage.foldername(objects.name))[1] and c.instructor_id = auth.uid()));
