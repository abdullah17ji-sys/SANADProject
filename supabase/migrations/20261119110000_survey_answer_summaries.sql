-- FR88: AI summaries of open-text survey answers, stored per question and language so the
-- owner doesn't pay for the same summary twice. A summary is reused until response_count
-- changes (a new response arrived).
--
-- question_id is either a survey_questions id or a platform_survey_questions id, so it has
-- no foreign key; deleting the survey removes its summaries.

create table if not exists public.survey_answer_summaries (
  survey_id uuid not null references public.surveys (id) on delete cascade,
  question_id uuid not null,
  language text not null check (language in ('en', 'ar')),
  response_count integer not null check (response_count >= 0),
  summary text not null check (char_length(summary) between 1 and 1500),
  themes jsonb not null default '[]'::jsonb check (jsonb_typeof(themes) = 'array'),
  created_at timestamptz not null default now(),
  primary key (survey_id, question_id, language)
);

alter table public.survey_answer_summaries enable row level security;

-- Only the owner of the survey's course reads or writes its summaries.
drop policy if exists "course owners manage survey answer summaries" on public.survey_answer_summaries;
create policy "course owners manage survey answer summaries" on public.survey_answer_summaries
  for all to authenticated
  using (
    exists (
      select 1
      from public.surveys s
      join public.courses c on c.id = s.course_id
      where s.id = survey_answer_summaries.survey_id
        and c.instructor_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.surveys s
      join public.courses c on c.id = s.course_id
      where s.id = survey_answer_summaries.survey_id
        and c.instructor_id = (select auth.uid())
    )
  );

revoke all on public.survey_answer_summaries from anon;
