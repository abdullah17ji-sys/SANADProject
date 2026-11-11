-- Student AI features:
--   FR73 / FR76  key concepts per material -> flashcards, with each student's review state
--   FR79 – FR82  AI quiz feedback (analysis, weak areas, feedback shown after a quiz)
--   FR56 / FR83  personalised study plan per student and course
--   FR52 / FR75  course chatbot: reuses chat_sessions / chat_messages (20261007100400); only
--                the server writes messages, through the service role (unchanged here).
--
-- No existing policy is changed. Existing tables only GAIN columns:
--   quiz_attempts  (ai_feedback / weak_areas already existed and were unused)
--   study_plans, study_plan_tasks (existed, unused by the app)
-- The legacy per-student `flashcards` table is left untouched and unused: flashcards are
-- now generated once per material and shared by the course (material_concepts).

-- ---------------------------------------------------------------------------------------
-- Key concepts (FR73) — one generated set per material version (source_hash = the
-- material's ai_active_hash when it was generated). Written only by the server.
-- ---------------------------------------------------------------------------------------
create table public.material_concept_sets (
  material_id uuid        primary key references public.course_materials(id) on delete cascade,
  course_id   uuid        not null references public.courses(id) on delete cascade,
  source_hash text        not null,
  status      text        not null check (status in ('generating', 'ready', 'failed')),
  error       text        check (char_length(error) <= 100),
  attempts    integer     not null default 0,
  updated_at  timestamptz not null default now()
);
create index material_concept_sets_course_idx on public.material_concept_sets (course_id);

create table public.material_concepts (
  id          uuid        primary key default gen_random_uuid(),
  material_id uuid        not null references public.course_materials(id) on delete cascade,
  course_id   uuid        not null references public.courses(id) on delete cascade,
  source_hash text        not null,
  position    integer     not null,
  term        text        not null check (char_length(term) between 1 and 200),
  explanation text        not null check (char_length(explanation) between 1 and 2000),
  question    text        not null check (char_length(question) between 1 and 500),
  page_start  integer,
  page_end    integer,
  created_at  timestamptz not null default now()
);
create index material_concepts_material_idx on public.material_concepts (material_id, source_hash, position);
create index material_concepts_course_idx on public.material_concepts (course_id);

-- A student's own flashcard progress ("got it" / "review again").
create table public.flashcard_reviews (
  student_id   uuid        not null references public.profiles(id) on delete cascade,
  concept_id   uuid        not null references public.material_concepts(id) on delete cascade,
  course_id    uuid        not null references public.courses(id) on delete cascade,
  status       text        not null check (status in ('known', 'review')),
  review_count integer     not null default 1,
  updated_at   timestamptz not null default now(),
  primary key (student_id, concept_id)
);
create index flashcard_reviews_student_course_idx on public.flashcard_reviews (student_id, course_id);

alter table public.material_concept_sets enable row level security;
alter table public.material_concepts enable row level security;
alter table public.flashcard_reviews enable row level security;

grant select, insert, update, delete on table
  public.material_concept_sets, public.material_concepts, public.flashcard_reviews
  to service_role;

revoke all on table public.material_concept_sets, public.material_concepts from anon, authenticated;
grant select on table public.material_concept_sets, public.material_concepts to authenticated;

create policy "owner and enrolled students read concept sets" on public.material_concept_sets
  for select to authenticated
  using (private.can_read_course_content(course_id));

create policy "owner and enrolled students read concepts" on public.material_concepts
  for select to authenticated
  using (private.can_read_course_content(course_id));

revoke all on table public.flashcard_reviews from anon, authenticated;
grant select, insert, update, delete on table public.flashcard_reviews to authenticated;

create policy "students read their own flashcard reviews" on public.flashcard_reviews
  for select to authenticated
  using (student_id = auth.uid());

create policy "students save reviews of cards they can read" on public.flashcard_reviews
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and private.can_read_course_content(course_id)
    and exists (
      select 1 from public.material_concepts mc
      where mc.id = flashcard_reviews.concept_id and mc.course_id = flashcard_reviews.course_id));

create policy "students update their own flashcard reviews" on public.flashcard_reviews
  for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid() and private.can_read_course_content(course_id));

create policy "students reset their own flashcard reviews" on public.flashcard_reviews
  for delete to authenticated
  using (student_id = auth.uid());

-- ---------------------------------------------------------------------------------------
-- AI quiz feedback (FR79 – FR82). Students still only READ their attempts; the server
-- writes the feedback with the service role after grading.
--   ai_feedback        short summary (existing column)
--   weak_areas         [{ topic, advice, questionIds[] }] (existing column)
--   ai_feedback_json   the full feedback shown on the results page
-- ---------------------------------------------------------------------------------------
alter table public.quiz_attempts
  add column if not exists ai_feedback_status text
    check (ai_feedback_status in ('pending', 'ready', 'failed')),
  add column if not exists ai_feedback_json jsonb,
  add column if not exists ai_feedback_at timestamptz;

-- ---------------------------------------------------------------------------------------
-- Study plan (FR56 / FR83). One plan per student and course; the existing policies let a
-- student manage only their own plan and its tasks. The server action checks enrollment.
-- ---------------------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from public.study_plans
    group by student_id, course_id having count(*) > 1
  ) then
    raise exception 'study_plans has duplicate (student_id, course_id) rows; refusing to add the unique key';
  end if;
end $$;

alter table public.study_plans
  add column if not exists hours_per_week integer check (hours_per_week between 1 and 60),
  add column if not exists target_date    date,
  add column if not exists study_days     smallint[] not null default '{0,1,2,3,4}',
  add column if not exists summary        text check (char_length(summary) <= 2000),
  add column if not exists updated_at     timestamptz not null default now();

alter table public.study_plans
  add constraint study_plans_student_course_key unique (student_id, course_id);

alter table public.study_plan_tasks
  add column if not exists kind         text not null default 'material'
    check (kind in ('material', 'quiz', 'flashcards', 'review')),
  add column if not exists ref_id       uuid,
  add column if not exists scheduled_on date,
  add column if not exists minutes      integer check (minutes between 1 and 600),
  add column if not exists tip          text check (char_length(tip) <= 500),
  add column if not exists done_at      timestamptz;

create index if not exists study_plan_tasks_plan_day_idx
  on public.study_plan_tasks (study_plan_id, scheduled_on, "order");
