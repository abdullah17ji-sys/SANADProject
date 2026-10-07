-- FR52 / FR75: course chatbot history.
-- The original chat_messages (no sessions, client-writable, no enrollment check) was never
-- used by the app; it is recreated with sessions and answer metadata.

do $$
begin
  if exists (select 1 from public.chat_messages limit 1) then
    raise exception 'chat_messages is not empty; refusing to recreate it';
  end if;
end $$;
drop table public.chat_messages;

create table public.chat_sessions (
  id         uuid        primary key default gen_random_uuid(),
  course_id  uuid        not null references public.courses(id) on delete cascade,
  student_id uuid        not null references public.profiles(id) on delete cascade,
  title      text        not null default '' check (char_length(title) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chat_sessions_student_course_idx on public.chat_sessions (student_id, course_id, updated_at desc);
create index chat_sessions_course_idx on public.chat_sessions (course_id);

create table public.chat_messages (
  id                uuid        primary key default gen_random_uuid(),
  session_id        uuid        not null references public.chat_sessions(id) on delete cascade,
  role              text        not null check (role in ('user', 'assistant')),
  content           text        not null,
  citations         jsonb       not null default '[]'::jsonb check (jsonb_typeof(citations) = 'array'),
  model             text,
  prompt_tokens     integer,
  completion_tokens integer,
  latency_ms        integer,
  created_at        timestamptz not null default now()
);
create index chat_messages_session_created_idx on public.chat_messages (session_id, created_at);
-- Daily cap: the student's sessions (chat_sessions_student_course_idx), then a range scan of
-- each session's user messages since midnight.
create index chat_messages_session_user_created_idx on public.chat_messages (session_id, created_at) where role = 'user';

alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
