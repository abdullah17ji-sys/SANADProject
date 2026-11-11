-- Live sessions on LiveKit Cloud (FR29 – FR34, FR36, FR44, FR45, FR57, FR64, FR65, FR84;
-- NFR08 – NFR10, NFR13, NFR14). Sessions are not recorded: no storage bucket is used, and
-- the existing recording_url / published_material_id columns stay unused.
--
-- The tables live_sessions and session_attendance already existed (empty, unused by the app).
-- They only GAIN columns here. No existing policy is changed. Notes for review:
--   * "participants record/update their own attendance" lets a student write their own
--     attendance rows. The app never relies on that: attendance is written by the server
--     (service role) from LiveKit events, and the report reads it from there. Tightening
--     the policy is left to the team (it is an existing policy).
--   * "instructors manage their own live sessions" checks instructor_id only; the app checks
--     that the course belongs to the instructor before every write.

alter table public.live_sessions
  add column if not exists status text not null default 'scheduled'
    check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  add column if not exists room_name text,
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  -- What students may publish in the room; the host switches these during the session.
  add column if not exists students_can_talk boolean not null default true,
  add column if not exists students_can_video boolean not null default true,
  add column if not exists students_can_share boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

alter table public.live_sessions
  add constraint live_sessions_title_length check (char_length(title) between 1 and 200),
  add constraint live_sessions_description_length check (char_length(description) <= 2000),
  add constraint live_sessions_duration_range check (duration_minutes between 10 and 480);

-- One LiveKit room per session. Unguessable on its own, but access is by token anyway (NFR10).
update public.live_sessions set room_name = 'sanad-' || id::text where room_name is null;
alter table public.live_sessions alter column room_name set not null;
create unique index if not exists live_sessions_room_name_key on public.live_sessions (room_name);
create index if not exists live_sessions_course_start_idx
  on public.live_sessions (course_id, scheduled_date);
create index if not exists live_sessions_status_idx on public.live_sessions (status)
  where status = 'live';

-- Attendance: one row per join; leave_time closes it. Written by the server.
alter table public.session_attendance
  add column if not exists role text not null default 'student'
    check (role in ('host', 'student'));
create index if not exists session_attendance_session_idx
  on public.session_attendance (session_id, participant_id);
create index if not exists session_attendance_open_idx
  on public.session_attendance (session_id) where leave_time is null;

-- NFR13: concurrent live sessions per academy, to keep LiveKit usage within budget.
alter table public.academies
  add column if not exists max_live_sessions integer not null default 2
    check (max_live_sessions between 0 and 50);

-- FR65: notify enrolled students. Rows are inserted by the server (service role).
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('enrollment', 'completion', 'certificate',
                  'live_scheduled', 'live_rescheduled', 'live_cancelled', 'live_started'));

-- FR84: live sessions appear in the study plan as dated events.
alter table public.study_plan_tasks drop constraint study_plan_tasks_kind_check;
alter table public.study_plan_tasks add constraint study_plan_tasks_kind_check
  check (kind in ('material', 'quiz', 'flashcards', 'review', 'live'));

grant select, insert, update, delete on table
  public.live_sessions, public.session_attendance, public.notifications
  to service_role;
