-- Student dashboard (home page for students): one read-only call that returns everything the page
-- shows, for the CALLER only.
--
-- student_dashboard(p_academy_slug) returns
--   {
--     academy:      { name, slug } | null          -- set when scoped to one academy
--     stats:        { enrolled, completed, in_progress, certificates, avg_quiz_score }
--     courses:      [ { id, title, category, status, academy_name, academy_slug, enrolled_at,
--                       progress_percent, materials_total, materials_done, completed } ]
--     todo:         [ { kind, course_id, course_title, quiz_id?, quiz_title?, best_score?, min_score? } ]
--     certificates: [ { code, course_title, academy_name, issue_date, status } ]  -- newest 3
--   }
--
-- p_academy_slug: on an academy's own subdomain the page only shows that academy (the same rule
-- the team uses for Explore). null = every course the student is enrolled in. It only narrows the
-- caller's own data, so it is not a security input.
--
-- Definitions (kept in line with the rest of the schema):
--   * completed course   = it has materials and the student's progress is 100%
--   * avg_quiz_score     = average of the student's BEST submitted score per quiz they attempted
--   * todo kinds, most urgent first:
--       certificate_ready  every certificate criterion is met but it isn't issued yet (opening the
--                          course issues it, see course_certificate_for_student)
--       quiz_retry         best score is below the course's certificate minimum
--       quiz_new           published quiz with no submitted attempt
--       survey             published survey, course finished (same rule as submit_course_survey),
--                          not answered yet
--
-- Read-only: no certificate is issued here. Errors: 42501 = not signed in.

create or replace function public.student_dashboard(p_academy_slug text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_slug text := nullif(btrim(lower(p_academy_slug)), '');
  v_academy jsonb;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if v_slug is not null then
    select jsonb_build_object('name', a.name, 'slug', a.url_slug)
    into v_academy
    from public.academies a
    where a.url_slug = v_slug;
  end if;

  return (
    with my_courses as (
      select
        e.id as enrollment_id,
        e.enrolled_at,
        c.id,
        c.title,
        c.category,
        c.status,
        c.created_at,
        a.name as academy_name,
        a.url_slug as academy_slug,
        (select count(*) from public.course_materials m where m.course_id = c.id) as materials_total,
        coalesce(jsonb_array_length(p.completed_materials), 0) as materials_done,
        round(coalesce(p.progress_percent, 0))::int as progress_percent
      from public.enrollments e
      join public.courses c on c.id = e.course_id
      join public.academies a on a.id = c.academy_id
      left join public.progress p on p.student_id = v_student and p.course_id = c.id
      where e.student_id = v_student
        and (v_slug is null or a.url_slug = v_slug)
    ),
    courses as (
      select mc.*, (mc.materials_total > 0 and mc.progress_percent >= 100) as completed
      from my_courses mc
    ),
    quizzes as (
      select
        q.id as quiz_id,
        q.title as quiz_title,
        q.created_at as quiz_created_at,
        c.id as course_id,
        c.title as course_title,
        c.enrolled_at,
        t.min_quiz_score,
        b.best_score
      from courses c
      join public.quizzes q on q.course_id = c.id and q.status = 'published'
      left join public.certificate_templates t on t.course_id = c.id
      cross join lateral (
        select max(a.score) as best_score
        from public.quiz_attempts a
        where a.quiz_id = q.id and a.student_id = v_student and a.submitted_at is not null
      ) b
      where c.status <> 'archived'
    ),
    certs as (
      select ce.course_id, ce.unique_identifier, ce.course_title, ce.academy_name, ce.issue_date, ce.status
      from public.certificates ce
      join courses c on c.id = ce.course_id
      where ce.student_id = v_student
    ),
    todo as (
      -- certificate_ready
      select
        1 as priority, c.enrolled_at,
        jsonb_build_object('kind', 'certificate_ready', 'course_id', c.id, 'course_title', c.title) as item
      from courses c
      where exists (select 1 from public.certificate_templates t where t.course_id = c.id)
        and not exists (select 1 from certs ce where ce.course_id = c.id)
        and coalesce((private.certificate_criteria(v_student, c.id) ->> 'eligible')::boolean, false)
      union all
      -- quiz_retry
      select
        2, q.enrolled_at,
        jsonb_build_object(
          'kind', 'quiz_retry', 'course_id', q.course_id, 'course_title', q.course_title,
          'quiz_id', q.quiz_id, 'quiz_title', q.quiz_title,
          'best_score', round(q.best_score)::int, 'min_score', round(q.min_quiz_score)::int)
      from quizzes q
      where q.best_score is not null and q.min_quiz_score is not null and q.best_score < q.min_quiz_score
      union all
      -- quiz_new
      select
        3, q.enrolled_at,
        jsonb_build_object(
          'kind', 'quiz_new', 'course_id', q.course_id, 'course_title', q.course_title,
          'quiz_id', q.quiz_id, 'quiz_title', q.quiz_title)
      from quizzes q
      where q.best_score is null
      union all
      -- survey
      select
        4, c.enrolled_at,
        jsonb_build_object('kind', 'survey', 'course_id', c.id, 'course_title', c.title)
      from courses c
      join public.surveys s on s.course_id = c.id and s.status = 'published'
      where c.status <> 'archived'
        and exists (select 1 from public.survey_questions sq where sq.survey_id = s.id)
        and private.has_completed_course(v_student, c.id)
        and not exists (
          select 1 from public.survey_responses r
          where r.survey_id = s.id and r.enrollment_id = c.enrollment_id
        )
    )
    select jsonb_build_object(
      'academy', v_academy,
      'stats', jsonb_build_object(
        'enrolled', (select count(*) from courses),
        'completed', (select count(*) from courses where completed),
        'in_progress', (select count(*) from courses where not completed),
        'certificates', (select count(*) from certs where status = 'valid'),
        'avg_quiz_score', (
          select round(avg(best_score))::int from quizzes where best_score is not null)
      ),
      'courses', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', c.id,
            'title', c.title,
            'category', c.category,
            'status', c.status,
            'academy_name', c.academy_name,
            'academy_slug', c.academy_slug,
            'enrolled_at', c.enrolled_at,
            'progress_percent', c.progress_percent,
            'materials_total', c.materials_total,
            'materials_done', c.materials_done,
            'completed', c.completed
          ) order by c.completed, (c.status = 'archived'), c.enrolled_at desc, c.id)
        from courses c
      ), '[]'::jsonb),
      'todo', coalesce((
        select jsonb_agg(td.item order by td.priority, td.enrolled_at desc, td.item ->> 'quiz_title')
        from todo td
      ), '[]'::jsonb),
      'certificates', coalesce((
        select jsonb_agg(x.item order by x.issue_date desc)
        from (
          select ce.issue_date, jsonb_build_object(
              'code', ce.unique_identifier,
              'course_title', ce.course_title,
              'academy_name', ce.academy_name,
              'issue_date', ce.issue_date,
              'status', ce.status) as item
          from certs ce
          order by ce.issue_date desc
          limit 3
        ) x
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.student_dashboard(text) from public, anon;
grant execute on function public.student_dashboard(text) to authenticated;
