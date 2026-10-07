-- Certificates (FR41 criteria, FR42 customize, FR43 revoke, FR59 view, FR60 download, FR83 evaluate,
-- FR84 issue, FR85 verify, NFR12 non-sequential id + public verification with minimal data).
--
-- Before:
--   * "certificates are publicly viewable for verification" was USING (true): anyone, even signed
--     out, could LIST every certificate (student ids, names);
--   * instructors could INSERT certificates for anyone, eligible or not, and UPDATE any column
--     (name, identifier, date) instead of only revoking;
--   * a certificate had no student name or course title, and its identifier could contain + and /.
-- Now:
--   * students read their own certificates, instructors those of their own courses; nobody else;
--   * verify_certificate(code) is the public endpoint and returns only name, course, academy,
--     instructor, issue date and status (plus the logo/signature images to draw it);
--   * course_certificate_for_student() evaluates the criteria and issues the certificate itself;
--   * set_certificate_status() is the only way to revoke / restore.
-- Quiz criterion: the student's BEST attempt on EVERY published quiz must reach min_quiz_score.

alter table public.certificates
  add column if not exists student_name text not null default '',
  add column if not exists course_title text not null default '';

-- URL-safe, non-sequential, 72 random bits: 12 characters of [A-Za-z0-9_-].
alter table public.certificates
  alter column unique_identifier
  set default translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_');

alter table public.certificate_templates drop constraint if exists certificate_templates_min_quiz_score_check;
alter table public.certificate_templates
  add constraint certificate_templates_min_quiz_score_check
  check (min_quiz_score is null or (min_quiz_score >= 0 and min_quiz_score <= 100));
alter table public.certificate_templates drop constraint if exists certificate_templates_instructor_name_check;
alter table public.certificate_templates
  add constraint certificate_templates_instructor_name_check
  check (instructor_name is null or char_length(instructor_name) <= 120);

drop policy if exists "certificates are publicly viewable for verification" on public.certificates;
drop policy if exists "instructors issue certificates for their own courses" on public.certificates;
drop policy if exists "instructors revoke certificates for their own courses" on public.certificates;
drop policy if exists "students view their own certificates" on public.certificates;
drop policy if exists "instructors view certificates of their own courses" on public.certificates;
create policy "students view their own certificates" on public.certificates
  for select using (student_id = auth.uid());
create policy "instructors view certificates of their own courses" on public.certificates
  for select using (
    exists (select 1 from public.courses c where c.id = certificates.course_id and c.instructor_id = auth.uid())
  );

-- Where a student stands against the course's criteria (no side effects).
create or replace function private.certificate_criteria(p_student_id uuid, p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_template record;
  v_materials_met boolean;
  v_quizzes jsonb;
  v_quizzes_met boolean;
  v_survey_exists boolean;
  v_survey_met boolean;
begin
  select t.require_material_completion, t.min_quiz_score, t.require_survey_submission
  into v_template
  from public.certificate_templates t
  where t.course_id = p_course_id;
  if not found then
    return null;
  end if;

  v_materials_met := private.has_completed_course(p_student_id, p_course_id);

  select
    coalesce(jsonb_agg(jsonb_build_object('title', q.title, 'best_score', b.best) order by q.created_at, q.id), '[]'::jsonb),
    coalesce(bool_and(b.best is not null and b.best >= coalesce(v_template.min_quiz_score, 0)), true)
  into v_quizzes, v_quizzes_met
  from public.quizzes q
  cross join lateral (
    select max(a.score) as best
    from public.quiz_attempts a
    where a.quiz_id = q.id and a.student_id = p_student_id and a.submitted_at is not null
  ) b
  where q.course_id = p_course_id and q.status = 'published';

  select exists (
    select 1 from public.surveys s
    where s.course_id = p_course_id and s.status = 'published'
      and exists (select 1 from public.survey_questions sq where sq.survey_id = s.id)
  ) into v_survey_exists;

  -- Nothing to submit when the course has no published survey.
  v_survey_met := not v_survey_exists or exists (
    select 1
    from public.survey_responses r
    join public.surveys s on s.id = r.survey_id
    join public.enrollments e on e.id = r.enrollment_id
    where s.course_id = p_course_id and e.student_id = p_student_id
  );

  return jsonb_build_object(
    'materials', jsonb_build_object(
      'required', v_template.require_material_completion,
      'met', v_materials_met),
    'quizzes', jsonb_build_object(
      'min_score', v_template.min_quiz_score,
      'met', v_template.min_quiz_score is null or v_quizzes_met,
      'items', v_quizzes),
    'survey', jsonb_build_object(
      'required', v_template.require_survey_submission,
      'exists', v_survey_exists,
      'met', v_survey_met),
    'eligible',
      (not v_template.require_material_completion or v_materials_met)
      and (v_template.min_quiz_score is null or v_quizzes_met)
      and (not v_template.require_survey_submission or v_survey_met)
  );
end;
$$;
revoke all on function private.certificate_criteria(uuid, uuid) from public, anon, authenticated;

-- The caller's certificate status for a course they're enrolled in. When the course has
-- certificates and the caller meets every criterion, the certificate is issued here (once).
-- Returns { enabled, criteria, certificate }.
-- Errors: 42501 = not signed in / not enrolled.
create or replace function public.course_certificate_for_student(p_course_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_criteria jsonb;
  v_cert record;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.enrollments e
    where e.course_id = p_course_id and e.student_id = v_student
  ) then
    raise exception 'not enrolled in this course' using errcode = '42501';
  end if;

  v_criteria := private.certificate_criteria(v_student, p_course_id);

  if v_criteria is not null and (v_criteria ->> 'eligible')::boolean then
    insert into public.certificates (student_id, course_id, student_name, course_title, academy_name, instructor_name)
    select
      v_student,
      c.id,
      coalesce(nullif(btrim(p.name), ''), ''),
      c.title,
      a.name,
      coalesce(nullif(btrim(t.instructor_name), ''), nullif(btrim(ip.name), ''), a.name)
    from public.courses c
    join public.academies a on a.id = c.academy_id
    join public.certificate_templates t on t.course_id = c.id
    left join public.profiles p on p.id = v_student
    left join public.profiles ip on ip.id = c.instructor_id
    where c.id = p_course_id
    on conflict (student_id, course_id) do nothing;
  end if;

  select ce.unique_identifier, ce.issue_date, ce.status into v_cert
  from public.certificates ce
  where ce.student_id = v_student and ce.course_id = p_course_id;

  return jsonb_build_object(
    'enabled', v_criteria is not null,
    'criteria', v_criteria,
    'certificate', case when v_cert.unique_identifier is null then null else jsonb_build_object(
      'code', v_cert.unique_identifier,
      'issue_date', v_cert.issue_date,
      'status', v_cert.status) end
  );
end;
$$;
revoke all on function public.course_certificate_for_student(uuid) from public, anon;
grant execute on function public.course_certificate_for_student(uuid) to authenticated;

-- Public verification (works signed out). Returns only what a certificate shows, never ids.
-- null = no certificate with this code.
create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'code', ce.unique_identifier,
    'student_name', ce.student_name,
    'course_title', ce.course_title,
    'academy_name', ce.academy_name,
    'instructor_name', ce.instructor_name,
    'issue_date', ce.issue_date,
    'status', ce.status,
    'academy_logo_path', a.branding ->> 'logo_path',
    'signature_path', t.signature_image
  )
  from public.certificates ce
  join public.courses c on c.id = ce.course_id
  join public.academies a on a.id = c.academy_id
  left join public.certificate_templates t on t.course_id = ce.course_id
  where p_code ~ '^[A-Za-z0-9_-]{8,64}$'
    and ce.unique_identifier = p_code;
$$;
revoke all on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- Revoke / restore, course owner only. Errors: 42501 = not signed in, P0002 = not your course's.
create or replace function public.set_certificate_status(p_certificate_id uuid, p_status public.certificate_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.certificates ce
  set status = p_status
  from public.courses c
  where ce.id = p_certificate_id and c.id = ce.course_id and c.instructor_id = auth.uid();
  if not found then
    raise exception 'certificate not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.set_certificate_status(uuid, public.certificate_status) from public, anon;
grant execute on function public.set_certificate_status(uuid, public.certificate_status) to authenticated;
