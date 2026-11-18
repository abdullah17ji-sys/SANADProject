-- AI Studio: instructors build a course from an idea with Mastra agents (DeepSeek v4.1 /
-- gpt-oss-120b on OpenRouter) and narrate it with ElevenLabs into Remotion videos.
--
-- Everything here is private to the instructor who owns the project (instructor_id =
-- auth.uid()). Nothing is visible to students until the project is published, which copies it
-- into the normal course tables (courses, course_materials, quizzes) — those keep their own RLS.
--
-- Shape of the jsonb columns is defined by the zod schemas in src/lib/studio/schemas.js.
--
-- public.studio_projects and public.slides already existed (empty, unused by the app) from the
-- original cloud schema. studio_projects only GAINS columns here; its existing columns
-- (raw_input, template_id, outline, export_url, published_material_id, status studio_status),
-- grants and its policy "instructors manage their own studio projects" are left untouched.
-- The app tracks its own lifecycle in the new `stage` column. public.slides stays unused.

alter table public.studio_projects
  add column if not exists academy_id   uuid references public.academies(id) on delete set null,
  add column if not exists title        text not null default '' check (char_length(title) <= 200),
  add column if not exists idea         text not null default '' check (char_length(idea) <= 4000),
  add column if not exists language     text not null default 'ar' check (language in ('ar', 'en')),
  add column if not exists audience     text not null default '' check (char_length(audience) <= 500),
  add column if not exists level        text not null default 'beginner'
    check (level in ('beginner', 'intermediate', 'advanced')),
  -- BriefSchema
  add column if not exists brief        jsonb,
  -- SyllabusSchema
  add column if not exists syllabus     jsonb,
  -- QuizSchema: final exam over the whole course
  add column if not exists final_exam   jsonb,
  -- ProjectSettingsSchema: voice, brand, video options
  add column if not exists settings     jsonb not null default '{}'::jsonb,
  add column if not exists stage        text not null default 'idea'
    check (stage in ('idea', 'brief', 'syllabus', 'content', 'media', 'ready', 'published', 'archived')),
  add column if not exists course_id    uuid references public.courses(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists updated_at   timestamptz not null default now();
create index if not exists studio_projects_instructor_updated_idx
  on public.studio_projects (instructor_id, updated_at desc);

-- One row per syllabus lesson. module_key / lesson_key are the stable ids from the syllabus.
create table public.studio_lessons (
  id                uuid        primary key default gen_random_uuid(),
  project_id        uuid        not null references public.studio_projects(id) on delete cascade,
  module_key        text        not null check (char_length(module_key) between 1 and 64),
  lesson_key        text        not null check (char_length(lesson_key) between 1 and 64),
  position          integer     not null default 0,
  title             text        not null default '' check (char_length(title) <= 300),
  -- LessonContentSchema
  content           jsonb,
  content_status    text        not null default 'empty'
                      check (content_status in ('empty', 'generating', 'ready', 'failed')),
  -- QuizSchema
  quiz              jsonb,
  quiz_status       text        not null default 'empty'
                      check (quiz_status in ('empty', 'generating', 'ready', 'failed')),
  -- StoryboardSchema
  storyboard        jsonb,
  storyboard_status text        not null default 'empty'
                      check (storyboard_status in ('empty', 'generating', 'ready', 'failed')),
  error             text        check (char_length(error) <= 500),
  updated_at        timestamptz not null default now(),
  unique (project_id, lesson_key)
);
create index studio_lessons_project_idx on public.studio_lessons (project_id, position);

-- Generated files: narration audio per scene, rendered videos, thumbnails. Files live in the
-- private "studio-media" bucket under <project_id>/...
create table public.studio_media (
  id           uuid        primary key default gen_random_uuid(),
  project_id   uuid        not null references public.studio_projects(id) on delete cascade,
  lesson_id    uuid        references public.studio_lessons(id) on delete cascade,
  kind         text        not null check (kind in ('narration', 'video', 'thumbnail', 'music')),
  scene_id     text        check (char_length(scene_id) <= 64),
  storage_path text,
  mime_type    text,
  duration_ms  integer     check (duration_ms >= 0),
  -- narration: NarrationAlignmentSchema (word timings for captions); video: render info
  meta         jsonb       not null default '{}'::jsonb,
  -- hash of the inputs (text + voice + settings) so unchanged scenes are not re-generated
  source_hash  text,
  status       text        not null default 'pending'
                 check (status in ('pending', 'generating', 'ready', 'failed')),
  error        text        check (char_length(error) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index studio_media_project_idx on public.studio_media (project_id, kind);
create index studio_media_lesson_idx on public.studio_media (lesson_id, kind, scene_id);

-- Long-running steps (full-course generation, video render, publish) and their progress.
create table public.studio_jobs (
  id          uuid        primary key default gen_random_uuid(),
  project_id  uuid        not null references public.studio_projects(id) on delete cascade,
  lesson_id   uuid        references public.studio_lessons(id) on delete cascade,
  kind        text        not null check (char_length(kind) between 1 and 64),
  status      text        not null default 'queued'
                check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  progress    integer     not null default 0 check (progress between 0 and 100),
  message     text        check (char_length(message) <= 500),
  result      jsonb,
  error       text        check (char_length(error) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index studio_jobs_project_idx on public.studio_jobs (project_id, created_at desc);

-- Copilot conversation per project.
create table public.studio_messages (
  id          uuid        primary key default gen_random_uuid(),
  project_id  uuid        not null references public.studio_projects(id) on delete cascade,
  role        text        not null check (role in ('user', 'assistant')),
  content     text        not null check (char_length(content) between 1 and 20000),
  meta        jsonb       not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index studio_messages_project_idx on public.studio_messages (project_id, created_at);

-- Ownership --------------------------------------------------------------------------------

create or replace function private.owns_studio_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.studio_projects p
    where p.id = p_project_id and p.instructor_id = auth.uid()
  );
$$;
revoke all on function private.owns_studio_project(uuid) from public, anon;
grant execute on function private.owns_studio_project(uuid) to authenticated;

alter table public.studio_lessons  enable row level security;
alter table public.studio_media    enable row level security;
alter table public.studio_jobs     enable row level security;
alter table public.studio_messages enable row level security;

revoke all on table public.studio_lessons, public.studio_media,
  public.studio_jobs, public.studio_messages from anon, authenticated;
grant select, insert, update, delete on table public.studio_lessons,
  public.studio_media, public.studio_jobs, public.studio_messages to authenticated, service_role;

create policy "owners manage studio lessons" on public.studio_lessons
  for all to authenticated
  using (private.owns_studio_project(project_id))
  with check (private.owns_studio_project(project_id));

create policy "owners manage studio media" on public.studio_media
  for all to authenticated
  using (private.owns_studio_project(project_id))
  with check (private.owns_studio_project(project_id));

create policy "owners manage studio jobs" on public.studio_jobs
  for all to authenticated
  using (private.owns_studio_project(project_id))
  with check (private.owns_studio_project(project_id));

create policy "owners manage studio messages" on public.studio_messages
  for all to authenticated
  using (private.owns_studio_project(project_id))
  with check (private.owns_studio_project(project_id));

-- Storage: private bucket, first path segment is the project id -----------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('studio-media', 'studio-media', false, 524288000)
on conflict (id) do nothing;

create policy "studio owners read their media" on storage.objects
  for select to authenticated
  using (bucket_id = 'studio-media'
         and private.owns_studio_project(((storage.foldername(name))[1])::uuid));

create policy "studio owners upload their media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'studio-media'
              and private.owns_studio_project(((storage.foldername(name))[1])::uuid));

create policy "studio owners update their media" on storage.objects
  for update to authenticated
  using (bucket_id = 'studio-media'
         and private.owns_studio_project(((storage.foldername(name))[1])::uuid));

create policy "studio owners delete their media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'studio-media'
         and private.owns_studio_project(((storage.foldername(name))[1])::uuid));
