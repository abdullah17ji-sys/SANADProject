-- NFR05: RLS for every RAG table. No existing policy is changed.
--
-- Rules:
--   course_chunks, material_ingestion_jobs
--     SELECT: the course owner, or a student enrolled in that course.
--     Writes: nobody but the server (service role, which bypasses RLS). Client roles also
--     lose the table privileges, so a missing policy can never turn into a write path.
--   chat_sessions
--     A student sees and creates only their own sessions, and only while enrolled.
--   chat_messages
--     A student reads only messages of their own sessions, while enrolled.
--     Messages are written by the server only: the daily message cap counts them, so a
--     student must not be able to delete their way around it.
--   The instructor has no access to student chats.

-- Owner of the course, or enrolled in it while it is not archived (FR07: an archived course's
-- knowledge base is closed to students; the owner keeps read access). SECURITY DEFINER so
-- policies on course_chunks do not re-enter RLS on courses/enrollments (same pattern as
-- private.is_enrolled).
create or replace function private.can_read_course_content(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = p_course_id
      and (c.instructor_id = auth.uid()
           or (c.status <> 'archived' and private.is_enrolled(p_course_id))));
$$;
revoke all on function private.can_read_course_content(uuid) from public, anon;
grant execute on function private.can_read_course_content(uuid) to authenticated;

-- The server (ingestion worker, chat route) writes through the service role. New tables are
-- not granted to it automatically, so grant explicitly (it bypasses RLS, not privileges).
grant select, insert, update, delete on table
  public.course_chunks, public.material_ingestion_jobs, public.chat_sessions, public.chat_messages
  to service_role;

-- course_chunks -------------------------------------------------------------
revoke all on table public.course_chunks from anon, authenticated;
grant select on table public.course_chunks to authenticated;

create policy "owner and enrolled students read course chunks" on public.course_chunks
  for select to authenticated
  using (private.can_read_course_content(course_id));

-- material_ingestion_jobs ----------------------------------------------------
revoke all on table public.material_ingestion_jobs from anon, authenticated;
grant select on table public.material_ingestion_jobs to authenticated;

create policy "owner and enrolled students read ingestion jobs" on public.material_ingestion_jobs
  for select to authenticated
  using (private.can_read_course_content(course_id));

-- chat_sessions ---------------------------------------------------------------
revoke all on table public.chat_sessions from anon, authenticated;
grant select, insert on table public.chat_sessions to authenticated;

create policy "students read their own chat sessions while enrolled" on public.chat_sessions
  for select to authenticated
  using (student_id = auth.uid() and private.is_enrolled(course_id));

create policy "students start chat sessions in courses they are enrolled in" on public.chat_sessions
  for insert to authenticated
  with check (student_id = auth.uid() and private.is_enrolled(course_id));

-- chat_messages ---------------------------------------------------------------
revoke all on table public.chat_messages from anon, authenticated;
grant select on table public.chat_messages to authenticated;

create policy "students read messages of their own sessions while enrolled" on public.chat_messages
  for select to authenticated
  using (exists (
    select 1 from public.chat_sessions s
    where s.id = chat_messages.session_id
      and s.student_id = auth.uid()
      and private.is_enrolled(s.course_id)));
