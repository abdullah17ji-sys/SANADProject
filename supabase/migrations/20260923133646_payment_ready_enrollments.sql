-- Payment-ready (decided 2026-09-23): the payment METHOD is not chosen yet (gateway or purchasable access code).
-- The database is prepared so either can be plugged in later without schema changes to enrollments:
--   * free courses (price = 0): students self-enroll, as before
--   * paid courses (price > 0): students can NOT self-enroll; the server creates the enrollment
--     (service role) after a payment succeeds or a code is redeemed
--   * access_source records how each enrollment was granted
create type public.enrollment_access_source as enum ('free', 'payment', 'code', 'manual');
alter table public.enrollments
  add column access_source public.enrollment_access_source not null default 'free';

drop policy if exists "students enroll themselves" on public.enrollments;
create policy "students enroll themselves" on public.enrollments
  for insert with check (
    student_id = auth.uid()
    and access_source = 'free'
    and exists (
      select 1 from public.courses c join public.academies a on a.id = c.academy_id
      where c.id = enrollments.course_id
        and c.price = 0
        and c.status = 'published'
        and a.visibility = true
        and a.maintenance_mode = false)
  );
