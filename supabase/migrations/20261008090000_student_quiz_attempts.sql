-- Students taking quizzes (FR54 Access Quizzes, FR55 Submit Quiz).
--
-- Before:
--   * an enrolled student could SELECT quiz_questions, including correct_answer, so the answers
--     leaked before the quiz;
--   * "students manage their own attempts" was FOR ALL, so a student could insert an attempt with
--     any score.
-- Now:
--   * only the course owner reads quiz_questions directly (their existing "manage" policy);
--   * students get the questions WITHOUT answers from get_quiz_for_student();
--   * students only READ their own attempts. submit_quiz_attempt() grades on the server and
--     stores a snapshot (question, your answer, correct answer) for the results page.
--   * a quiz with a duration is timed on the server from started_at (+2 minutes of grace).
--
-- Retakes are allowed; every submitted attempt is kept. An unfinished attempt whose time ran out
-- is discarded when the student starts again.

alter table public.quiz_attempts
  add column if not exists started_at timestamptz not null default now();
create index if not exists quiz_attempts_student_quiz_idx
  on public.quiz_attempts (student_id, quiz_id);

drop policy if exists "enrolled students and owner can view quiz questions" on public.quiz_questions;

drop policy if exists "students manage their own attempts" on public.quiz_attempts;
drop policy if exists "students view their own attempts" on public.quiz_attempts;
create policy "students view their own attempts" on public.quiz_attempts
  for select using (student_id = auth.uid());

-- Short answers are compared after this: trimmed, lower case, single spaces, Arabic diacritics
-- and tatweel removed, and alef / yaa / taa marbuta variants unified.
create or replace function private.normalize_answer(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(
    regexp_replace(
      regexp_replace(lower(btrim(coalesce(p_text, ''))), '[ً-ْـ]', '', 'g'),
      '\s+', ' ', 'g'),
    'أإآىة', 'ااايه');
$$;
revoke all on function private.normalize_answer(text) from public, anon, authenticated;

-- When an attempt on this quiz stops accepting answers (null = untimed).
create or replace function private.attempt_deadline(p_started_at timestamptz, p_duration_minutes integer)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when p_duration_minutes is null then null
    else p_started_at + make_interval(mins => p_duration_minutes)
  end;
$$;
revoke all on function private.attempt_deadline(timestamptz, integer) from public, anon, authenticated;

-- Grace after the deadline, so a submit sent at 00:00 on a slow connection still counts.
create or replace function private.attempt_grace()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '2 minutes' $$;
revoke all on function private.attempt_grace() from public, anon, authenticated;

-- A quiz's questions for a student: no correct answer, no difficulty.
create or replace function private.student_questions(p_quiz_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', qq.id,
      'text', qq.question_text,
      'type', qq.type,
      'options', case when qq.type = 'mcq' then coalesce(qq.options, '[]'::jsonb) else '[]'::jsonb end
    ) order by qq."order", qq.id), '[]'::jsonb)
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id;
$$;
revoke all on function private.student_questions(uuid) from public, anon, authenticated;

-- Published quizzes of a course the caller is enrolled in, with their own results.
create or replace function public.list_course_quizzes_for_student(p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.enrollments e
    where e.course_id = p_course_id and e.student_id = v_student
  ) then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'title', q.title,
        'duration_minutes', q.duration_minutes,
        'question_count', (select count(*) from public.quiz_questions qq where qq.quiz_id = q.id),
        'attempt_count', r.attempt_count,
        'best_score', r.best_score,
        'last_score', r.last_score,
        'last_submitted_at', r.last_submitted_at
      ) order by q.created_at, q.id)
    from public.quizzes q
    cross join lateral (
      select
        count(*) as attempt_count,
        max(a.score) as best_score,
        (array_agg(a.score order by a.submitted_at desc))[1] as last_score,
        max(a.submitted_at) as last_submitted_at
      from public.quiz_attempts a
      where a.quiz_id = q.id and a.student_id = v_student and a.submitted_at is not null
    ) r
    where q.course_id = p_course_id and q.status = 'published'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.list_course_quizzes_for_student(uuid) from public, anon;
grant execute on function public.list_course_quizzes_for_student(uuid) to authenticated;

-- One quiz for the quiz page: its details and, when the student has an attempt in progress,
-- that attempt with the questions (no answers). Read-only.
-- Errors: 42501 = not signed in, P0002 = not found / not published / not enrolled.
create or replace function public.get_quiz_for_student(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_quiz record;
  v_attempt record;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select q.id, q.course_id, q.title, q.duration_minutes into v_quiz
  from public.quizzes q
  where q.id = p_quiz_id
    and q.status = 'published'
    and exists (
      select 1 from public.enrollments e
      where e.course_id = q.course_id and e.student_id = v_student
    );
  if not found then
    raise exception 'quiz not found' using errcode = 'P0002';
  end if;

  select a.id, a.started_at into v_attempt
  from public.quiz_attempts a
  where a.quiz_id = p_quiz_id
    and a.student_id = v_student
    and a.submitted_at is null
    and (v_quiz.duration_minutes is null
         or private.attempt_deadline(a.started_at, v_quiz.duration_minutes) + private.attempt_grace() > now())
  order by a.started_at desc
  limit 1;

  return jsonb_build_object(
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'course_id', v_quiz.course_id,
      'title', v_quiz.title,
      'duration_minutes', v_quiz.duration_minutes,
      'question_count', (select count(*) from public.quiz_questions qq where qq.quiz_id = v_quiz.id)
    ),
    'open_attempt', case when v_attempt.id is null then null else jsonb_build_object(
      'id', v_attempt.id,
      'started_at', v_attempt.started_at,
      'deadline', private.attempt_deadline(v_attempt.started_at, v_quiz.duration_minutes),
      'questions', private.student_questions(v_quiz.id)
    ) end,
    'now', now()
  );
end;
$$;
revoke all on function public.get_quiz_for_student(uuid) from public, anon;
grant execute on function public.get_quiz_for_student(uuid) to authenticated;

-- Starts (or resumes) the caller's attempt. Refreshing the page never resets the timer: an
-- attempt still in time is returned as is. Returns the attempt id.
-- Errors: 42501 = not signed in, P0002 = not found / not published / not enrolled,
-- SQ003 = the quiz has no questions.
create or replace function public.start_quiz_attempt(p_quiz_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_duration integer;
  v_attempt_id uuid;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select q.duration_minutes into v_duration
  from public.quizzes q
  where q.id = p_quiz_id
    and q.status = 'published'
    and exists (
      select 1 from public.enrollments e
      where e.course_id = q.course_id and e.student_id = v_student
    );
  if not found then
    raise exception 'quiz not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.quiz_questions qq where qq.quiz_id = p_quiz_id) then
    raise exception 'quiz has no questions' using errcode = 'SQ003';
  end if;

  -- One start at a time per student + quiz (a double click must not open two attempts).
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_quiz_id::text, 0));

  -- Unfinished attempts whose time ran out are dropped.
  delete from public.quiz_attempts a
  where a.quiz_id = p_quiz_id
    and a.student_id = v_student
    and a.submitted_at is null
    and v_duration is not null
    and private.attempt_deadline(a.started_at, v_duration) + private.attempt_grace() <= now();

  select a.id into v_attempt_id
  from public.quiz_attempts a
  where a.quiz_id = p_quiz_id and a.student_id = v_student and a.submitted_at is null
  order by a.started_at desc
  limit 1;

  if v_attempt_id is null then
    insert into public.quiz_attempts (quiz_id, student_id, started_at)
    values (p_quiz_id, v_student, now())
    returning id into v_attempt_id;
  end if;

  return v_attempt_id;
end;
$$;
revoke all on function public.start_quiz_attempt(uuid) from public, anon;
grant execute on function public.start_quiz_attempt(uuid) to authenticated;

-- Grades the caller's open attempt. p_answers = { "<question id>": "<answer>" }; unknown ids are
-- ignored, missing ones count as unanswered. MCQ = exact option, short answer = normalized match.
-- Errors: 42501 = not signed in / no longer enrolled, P0002 = attempt not found,
-- SQ001 = time is up, SQ002 = already submitted, SQ003 = the quiz has no questions.
create or replace function public.submit_quiz_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_attempt record;
  v_answers jsonb := case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end;
  v_results jsonb;
  v_total integer;
  v_correct integer;
  v_score numeric(5,2);
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select a.id, a.quiz_id, a.started_at, a.submitted_at, q.course_id, q.duration_minutes
  into v_attempt
  from public.quiz_attempts a
  join public.quizzes q on q.id = a.quiz_id
  where a.id = p_attempt_id and a.student_id = v_student
  for update of a;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if v_attempt.submitted_at is not null then
    raise exception 'attempt already submitted' using errcode = 'SQ002';
  end if;
  if not exists (
    select 1 from public.enrollments e
    where e.course_id = v_attempt.course_id and e.student_id = v_student
  ) then
    raise exception 'not enrolled in this course' using errcode = '42501';
  end if;
  if v_attempt.duration_minutes is not null
     and private.attempt_deadline(v_attempt.started_at, v_attempt.duration_minutes) + private.attempt_grace() < now() then
    raise exception 'time is up' using errcode = 'SQ001';
  end if;

  select
    coalesce(jsonb_agg(jsonb_build_object(
        'question_id', qq.id,
        'question_text', qq.question_text,
        'type', qq.type,
        'options', case when qq.type = 'mcq' then coalesce(qq.options, '[]'::jsonb) else '[]'::jsonb end,
        'answer', g.given,
        'correct_answer', qq.correct_answer,
        'is_correct', g.ok
      ) order by qq."order", qq.id), '[]'::jsonb),
    count(*),
    count(*) filter (where g.ok)
  into v_results, v_total, v_correct
  from public.quiz_questions qq
  cross join lateral (
    select left(nullif(btrim(v_answers ->> qq.id::text), ''), 500) as given
  ) a
  cross join lateral (
    select a.given,
      case
        when a.given is null then false
        when qq.type = 'mcq' then a.given = btrim(qq.correct_answer)
        else private.normalize_answer(a.given) = private.normalize_answer(qq.correct_answer)
      end as ok
  ) g
  where qq.quiz_id = v_attempt.quiz_id;

  if v_total = 0 then
    raise exception 'quiz has no questions' using errcode = 'SQ003';
  end if;

  v_score := round(100.0 * v_correct / v_total, 2);

  update public.quiz_attempts
  set answers = v_results,
      score = v_score,
      submitted_at = now()
  where id = v_attempt.id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'score', v_score,
    'correct', v_correct,
    'total', v_total
  );
end;
$$;
revoke all on function public.submit_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;
