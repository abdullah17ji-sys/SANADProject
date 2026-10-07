-- Course survey (FR37 create, FR38 manage questions, FR39 required/optional, FR40 aggregated
-- results, FR58 submit once per enrollment, FR79 anonymous, NFR11 results only from 5 responses).
--
-- Before:
--   * survey_questions had no options, so multiple-choice questions couldn't be stored;
--   * "students manage their own survey response" was FOR ALL, so a student could edit or delete
--     their answers after submitting ("once per enrollment" was not enforced);
--   * nothing kept results hidden below 5 responses.
-- Now:
--   * surveys have draft/published status; students only see published surveys;
--   * questions are locked once the survey has a response (answers must keep matching them);
--   * students only READ their own response; submit_course_survey() checks the enrollment, full
--     material completion, the answers, and "once";
--   * instructors never read responses; get_survey_results() returns counts / averages /
--     distributions only, and nothing but the count until there are 5 responses.

alter table public.surveys
  add column if not exists status text not null default 'draft';
alter table public.surveys drop constraint if exists surveys_status_check;
alter table public.surveys
  add constraint surveys_status_check check (status in ('draft', 'published'));

alter table public.survey_questions
  add column if not exists options jsonb not null default '[]'::jsonb;
alter table public.survey_questions drop constraint if exists survey_questions_text_length_check;
alter table public.survey_questions
  add constraint survey_questions_text_length_check check (char_length(text) between 1 and 1000);
alter table public.survey_questions drop constraint if exists survey_questions_options_check;
alter table public.survey_questions
  add constraint survey_questions_options_check check (
    jsonb_typeof(options) = 'array'
    and (type <> 'multiple_choice' or jsonb_array_length(options) between 2 and 8)
  );

-- Students see PUBLISHED surveys (and their questions) of courses they're enrolled in.
drop policy if exists "enrolled students and owner can view surveys" on public.surveys;
create policy "enrolled students and owner can view surveys" on public.surveys
  for select using (
    exists (select 1 from public.courses c where c.id = surveys.course_id and c.instructor_id = auth.uid())
    or (
      surveys.status = 'published'
      and exists (
        select 1 from public.enrollments e
        where e.course_id = surveys.course_id and e.student_id = auth.uid()
      )
    )
  );

drop policy if exists "enrolled students and owner can view survey questions" on public.survey_questions;
create policy "enrolled students and owner can view survey questions" on public.survey_questions
  for select using (
    exists (
      select 1
      from public.surveys s
      join public.courses c on c.id = s.course_id
      where s.id = survey_questions.survey_id
        and (
          c.instructor_id = auth.uid()
          or (
            s.status = 'published'
            and exists (
              select 1 from public.enrollments e
              where e.course_id = c.id and e.student_id = auth.uid()
            )
          )
        )
    )
  );

drop policy if exists "students manage their own survey response" on public.survey_responses;
drop policy if exists "students view their own survey response" on public.survey_responses;
create policy "students view their own survey response" on public.survey_responses
  for select using (
    exists (
      select 1 from public.enrollments e
      where e.id = survey_responses.enrollment_id and e.student_id = auth.uid()
    )
  );

-- Questions can't change once someone answered: the stored answers point at them.
-- (Deleting the whole survey or course still works: then the survey row is already gone.)
create or replace function private.lock_answered_survey_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_survey uuid := coalesce(new.survey_id, old.survey_id);
begin
  if tg_op = 'UPDATE' and new.survey_id <> old.survey_id then
    raise exception 'questions cannot move between surveys' using errcode = 'SV001';
  end if;
  if exists (select 1 from public.surveys s where s.id = v_survey)
     and exists (select 1 from public.survey_responses r where r.survey_id = v_survey) then
    raise exception 'survey already has responses' using errcode = 'SV001';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.lock_answered_survey_questions() from public, anon, authenticated;

drop trigger if exists survey_questions_locked_after_responses on public.survey_questions;
create trigger survey_questions_locked_after_responses
  before insert or update or delete on public.survey_questions
  for each row execute function private.lock_answered_survey_questions();

-- True when the caller finished every material of the course (a course without materials counts
-- as finished). Same numbers the progress bar shows.
create or replace function private.has_completed_course(p_student_id uuid, p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.course_materials m where m.course_id = p_course_id)
    or coalesce((
      select p.progress_percent >= 100
      from public.progress p
      where p.student_id = p_student_id and p.course_id = p_course_id
    ), false);
$$;
revoke all on function private.has_completed_course(uuid, uuid) from public, anon, authenticated;

-- Submits the caller's answers, once per enrollment.
-- p_answers = { "<question id>": 1..5 | "<option>" | "<text>" }.
-- Rating and multiple-choice questions must be answered; open text is optional (max 2000 chars).
-- Errors: 42501 = not signed in / not enrolled, P0002 = no published survey,
-- SV002 = course not finished yet, SV003 = already submitted, SV004 = answers invalid.
create or replace function public.submit_course_survey(p_course_id uuid, p_answers jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_enrollment uuid;
  v_survey uuid;
  v_answers jsonb := case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end;
  v_stored jsonb := '[]'::jsonb;
  v_question record;
  v_raw jsonb;
  v_text text;
  v_rating integer;
  v_submitted timestamptz;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select e.id into v_enrollment
  from public.enrollments e
  where e.course_id = p_course_id and e.student_id = v_student;
  if v_enrollment is null then
    raise exception 'not enrolled in this course' using errcode = '42501';
  end if;

  select s.id into v_survey
  from public.surveys s
  where s.course_id = p_course_id and s.status = 'published';
  if v_survey is null or not exists (select 1 from public.survey_questions q where q.survey_id = v_survey) then
    raise exception 'no survey for this course' using errcode = 'P0002';
  end if;

  if not private.has_completed_course(v_student, p_course_id) then
    raise exception 'finish the course first' using errcode = 'SV002';
  end if;

  if exists (
    select 1 from public.survey_responses r
    where r.survey_id = v_survey and r.enrollment_id = v_enrollment
  ) then
    raise exception 'survey already submitted' using errcode = 'SV003';
  end if;

  for v_question in
    select q.id, q.type, q.options
    from public.survey_questions q
    where q.survey_id = v_survey
    order by q."order", q.id
  loop
    v_raw := v_answers -> v_question.id::text;

    if v_question.type = 'rating' then
      v_text := btrim(v_raw #>> '{}');
      if v_text is null or v_text !~ '^[1-5]$' then
        raise exception 'rating must be 1 to 5' using errcode = 'SV004';
      end if;
      v_rating := v_text::integer;
      v_stored := v_stored || jsonb_build_array(jsonb_build_object('question_id', v_question.id, 'value', v_rating));

    elsif v_question.type = 'multiple_choice' then
      v_text := btrim(v_raw #>> '{}');
      if v_text is null or not (v_question.options ? v_text) then
        raise exception 'choose one of the options' using errcode = 'SV004';
      end if;
      v_stored := v_stored || jsonb_build_array(jsonb_build_object('question_id', v_question.id, 'value', v_text));

    else -- open_text: optional
      v_text := nullif(btrim(v_raw #>> '{}'), '');
      if v_text is not null then
        if char_length(v_text) > 2000 then
          raise exception 'answer too long' using errcode = 'SV004';
        end if;
        v_stored := v_stored || jsonb_build_array(jsonb_build_object('question_id', v_question.id, 'value', v_text));
      end if;
    end if;
  end loop;

  begin
    insert into public.survey_responses (survey_id, enrollment_id, answers)
    values (v_survey, v_enrollment, v_stored)
    returning submitted_at into v_submitted;
  exception when unique_violation then
    raise exception 'survey already submitted' using errcode = 'SV003';
  end;

  return v_submitted;
end;
$$;
revoke all on function public.submit_course_survey(uuid, jsonb) from public, anon;
grant execute on function public.submit_course_survey(uuid, jsonb) to authenticated;

-- Aggregated results for the course OWNER. Never who answered what.
-- Below 5 responses only the count comes back (NFR11). Open-text answers come back as a list in a
-- fixed order that has nothing to do with when they were submitted.
-- Errors: 42501 = not signed in, P0002 = not your course / no survey.
create or replace function public.get_survey_results(p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_survey uuid;
  v_count integer;
  v_min integer := 5;
begin
  if v_owner is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select s.id into v_survey
  from public.surveys s
  join public.courses c on c.id = s.course_id
  where s.course_id = p_course_id and c.instructor_id = v_owner;
  if v_survey is null then
    raise exception 'survey not found' using errcode = 'P0002';
  end if;

  select count(*) into v_count from public.survey_responses r where r.survey_id = v_survey;

  if v_count < v_min then
    return jsonb_build_object('response_count', v_count, 'min_responses', v_min, 'questions', null);
  end if;

  return jsonb_build_object(
    'response_count', v_count,
    'min_responses', v_min,
    'questions', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'options', q.options)
        || case q.type
          when 'rating' then (
            select jsonb_build_object(
              'answered', count(*),
              'average', round(avg((a ->> 'value')::numeric), 2),
              'distribution', jsonb_build_array(
                count(*) filter (where (a ->> 'value') = '1'),
                count(*) filter (where (a ->> 'value') = '2'),
                count(*) filter (where (a ->> 'value') = '3'),
                count(*) filter (where (a ->> 'value') = '4'),
                count(*) filter (where (a ->> 'value') = '5')))
            from public.survey_responses r
            cross join lateral jsonb_array_elements(r.answers) a
            where r.survey_id = v_survey and a ->> 'question_id' = q.id::text)
          when 'multiple_choice' then (
            select jsonb_build_object(
              'answered', (
                select count(*)
                from public.survey_responses r
                cross join lateral jsonb_array_elements(r.answers) a
                where r.survey_id = v_survey and a ->> 'question_id' = q.id::text),
              'counts', coalesce(jsonb_agg((
                select count(*)
                from public.survey_responses r
                cross join lateral jsonb_array_elements(r.answers) a
                where r.survey_id = v_survey and a ->> 'question_id' = q.id::text and a ->> 'value' = o.value
              ) order by o.ordinality), '[]'::jsonb))
            from jsonb_array_elements_text(q.options) with ordinality o(value, ordinality))
          else (
            select jsonb_build_object(
              'answered', count(*),
              'texts', coalesce(jsonb_agg(a ->> 'value' order by md5(r.id::text || q.id::text)), '[]'::jsonb))
            from public.survey_responses r
            cross join lateral jsonb_array_elements(r.answers) a
            where r.survey_id = v_survey and a ->> 'question_id' = q.id::text)
        end
        order by q."order", q.id)
      from public.survey_questions q
      where q.survey_id = v_survey
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_survey_results(uuid) from public, anon;
grant execute on function public.get_survey_results(uuid) to authenticated;
