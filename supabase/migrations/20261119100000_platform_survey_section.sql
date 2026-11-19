-- UC23: every course survey ends with a fixed platform-level section about Sanad itself.
--
-- * platform_survey_questions holds the fixed questions in English and Arabic. Instructors
--   can't change them; only a migration can.
-- * submit_course_survey() now validates and stores those answers too, in the same anonymous
--   answers list of the same once-per-enrollment response (same rules: ratings required,
--   open text optional).
-- * get_survey_results() also returns the platform section for the course owner, under the
--   same 5-response minimum (NFR11). The per-question aggregation moves into one helper so
--   both sections are counted the same way.

create table if not exists public.platform_survey_questions (
  id uuid primary key,
  key text not null unique,
  -- Same enum as survey_questions.type, so both sections can be read as one list.
  type public.survey_question_type not null,
  text_en text not null check (char_length(text_en) between 1 and 1000),
  text_ar text not null check (char_length(text_ar) between 1 and 1000),
  options jsonb not null default '[]'::jsonb check (
    jsonb_typeof(options) = 'array'
    and (type <> 'multiple_choice' or jsonb_array_length(options) between 2 and 8)
  ),
  "order" integer not null default 0,
  active boolean not null default true
);

alter table public.platform_survey_questions enable row level security;

drop policy if exists "signed-in users read active platform survey questions"
  on public.platform_survey_questions;
create policy "signed-in users read active platform survey questions"
  on public.platform_survey_questions
  for select to authenticated
  using (active);

revoke all on public.platform_survey_questions from anon, authenticated;
grant select on public.platform_survey_questions to authenticated;

-- Fixed ids so answers point at the same question in every environment.
insert into public.platform_survey_questions (id, key, type, text_en, text_ar, "order") values
  ('5a5d0000-0000-4000-8000-000000000001', 'ease_of_use', 'rating',
   'How easy was Sanad to use?', 'ما مدى سهولة استخدام سند؟', 1),
  ('5a5d0000-0000-4000-8000-000000000002', 'ai_assistant', 'rating',
   'How helpful was the AI assistant?', 'ما مدى فائدة المساعد الذكي؟', 2),
  ('5a5d0000-0000-4000-8000-000000000003', 'flashcards_feedback', 'rating',
   'How helpful were the AI flashcards and quiz feedback?',
   'ما مدى فائدة البطاقات التعليمية وملاحظات الاختبارات المولّدة بالذكاء الاصطناعي؟', 3),
  ('5a5d0000-0000-4000-8000-000000000004', 'study_plan', 'rating',
   'How helpful was your study plan?', 'ما مدى فائدة خطتك الدراسية؟', 4),
  ('5a5d0000-0000-4000-8000-000000000005', 'improvements', 'open_text',
   'What should we improve in Sanad?', 'ما الذي يجب أن نحسّنه في سند؟', 5)
on conflict (id) do nothing;

-- Totals for one question of one survey: never who answered what.
create or replace function private.survey_question_stats(
  p_survey uuid,
  p_question uuid,
  p_type public.survey_question_type,
  p_options jsonb
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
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
      where r.survey_id = p_survey and a ->> 'question_id' = p_question::text)
    when 'multiple_choice' then (
      select jsonb_build_object(
        'answered', (
          select count(*)
          from public.survey_responses r
          cross join lateral jsonb_array_elements(r.answers) a
          where r.survey_id = p_survey and a ->> 'question_id' = p_question::text),
        'counts', coalesce(jsonb_agg((
          select count(*)
          from public.survey_responses r
          cross join lateral jsonb_array_elements(r.answers) a
          where r.survey_id = p_survey and a ->> 'question_id' = p_question::text
            and a ->> 'value' = o.value
        ) order by o.ordinality), '[]'::jsonb))
      from jsonb_array_elements_text(p_options) with ordinality o(value, ordinality))
    else (
      -- A fixed order that has nothing to do with when answers were submitted.
      select jsonb_build_object(
        'answered', count(*),
        'texts', coalesce(jsonb_agg(a ->> 'value' order by md5(r.id::text || p_question::text)), '[]'::jsonb))
      from public.survey_responses r
      cross join lateral jsonb_array_elements(r.answers) a
      where r.survey_id = p_survey and a ->> 'question_id' = p_question::text)
  end;
$$;
revoke all on function private.survey_question_stats(uuid, uuid, public.survey_question_type, jsonb) from public, anon, authenticated;

-- Same contract as before (see 20261008100000_course_surveys.sql); the platform questions are
-- answered in the same p_answers object, keyed by their ids.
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
    select q.id, q.type, q.options, 0 as section, q."order" as position
    from public.survey_questions q
    where q.survey_id = v_survey
    union all
    select p.id, p.type, p.options, 1, p."order"
    from public.platform_survey_questions p
    where p.active
    order by 4, 5, 1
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

-- Aggregated results for the course OWNER, now with the platform section.
-- Below 5 responses only the count comes back (NFR11).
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
    return jsonb_build_object(
      'response_count', v_count, 'min_responses', v_min,
      'questions', null, 'platform_questions', null);
  end if;

  return jsonb_build_object(
    'response_count', v_count,
    'min_responses', v_min,
    'questions', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', q.id, 'type', q.type, 'text', q.text, 'options', q.options)
        || private.survey_question_stats(v_survey, q.id, q.type, q.options)
        order by q."order", q.id)
      from public.survey_questions q
      where q.survey_id = v_survey
    ), '[]'::jsonb),
    'platform_questions', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', p.id, 'type', p.type, 'text_en', p.text_en,
                           'text_ar', p.text_ar, 'options', p.options)
        || private.survey_question_stats(v_survey, p.id, p.type, p.options)
        order by p."order", p.id)
      from public.platform_survey_questions p
      where p.active
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_survey_results(uuid) from public, anon;
grant execute on function public.get_survey_results(uuid) to authenticated;
