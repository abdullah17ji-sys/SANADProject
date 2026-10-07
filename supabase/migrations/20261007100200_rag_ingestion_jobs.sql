-- FR72: asynchronous ingestion. Uploads never wait for embedding.
-- One active (queued/processing) job per material; a worker claims jobs with
-- SKIP LOCKED so two workers never process the same material.
create table public.material_ingestion_jobs (
  id           uuid        primary key default gen_random_uuid(),
  material_id  uuid        not null references public.course_materials(id) on delete cascade,
  course_id    uuid        not null references public.courses(id) on delete cascade,
  status       text        not null default 'queued'
                           check (status in ('queued', 'processing', 'ready', 'failed', 'cancelled')),
  attempts     integer     not null default 0,
  last_error   text,
  file_hash    text,
  pages_total  integer,
  pages_done   integer     not null default 0,
  chunks_total integer,
  locked_at    timestamptz,
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now()
);

create unique index material_ingestion_jobs_one_active_idx
  on public.material_ingestion_jobs (material_id) where status in ('queued', 'processing');
create index material_ingestion_jobs_status_idx on public.material_ingestion_jobs (status, created_at);
create index material_ingestion_jobs_course_idx on public.material_ingestion_jobs (course_id);

alter table public.material_ingestion_jobs enable row level security;

-- Worker-only functions. They live in `public` so the service-role client can call them
-- through rpc() (the private schema is not exposed by the Data API); EXECUTE is granted
-- to service_role only.

-- Claims the oldest queued job, or a processing job whose lock went stale (worker died /
-- serverless timeout). Jobs that already used p_max_attempts are failed instead of being
-- retried forever. Returns no row when there is nothing to do.
-- The worker must refresh locked_at while it works (heartbeat), or a long PDF is reclaimed.
create or replace function public.claim_ingestion_job(
  p_stale_after  interval default interval '10 minutes',
  p_max_attempts integer  default 3
)
returns setof public.material_ingestion_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  with exhausted as (
    update public.material_ingestion_jobs
    set status = 'failed', last_error = coalesce(last_error, 'max_attempts'), finished_at = now(), locked_at = null
    where status = 'processing' and locked_at < now() - p_stale_after and attempts >= p_max_attempts
    returning material_id, last_error
  )
  update public.course_materials m
  set ai_status = 'failed', ai_error = e.last_error, ai_updated_at = now()
  from exhausted e
  where m.id = e.material_id;

  select j.id into v_id
  from public.material_ingestion_jobs j
  where (j.status = 'queued' and j.attempts < p_max_attempts)
     or (j.status = 'processing' and j.locked_at < now() - p_stale_after and j.attempts < p_max_attempts)
  order by j.created_at
  limit 1
  for update skip locked;

  if v_id is null then
    return;
  end if;

  return query
  update public.material_ingestion_jobs
  set status = 'processing',
      attempts = attempts + 1,
      locked_at = now(),
      started_at = coalesce(started_at, now())
  where id = v_id
  returning *;
end;
$$;
revoke all on function public.claim_ingestion_job(interval, integer) from public, anon, authenticated;
grant execute on function public.claim_ingestion_job(interval, integer) to service_role;

-- Makes a fully written chunk set live, removes every other version of the material and
-- finishes the job — in ONE transaction: students never see an empty knowledge base during
-- a replace (FR10). Refuses to activate:
--   * a version with no chunks (would empty the knowledge base),
--   * from a job that is no longer the active one (a slow worker whose job was reclaimed
--     must not roll the material back to an older file).
create or replace function public.activate_material_chunks(p_job_id uuid, p_file_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.material_ingestion_jobs;
begin
  select * into v_job from public.material_ingestion_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'processing' then
    raise exception 'job % is not processing', p_job_id;
  end if;

  perform 1 from public.course_materials where id = v_job.material_id for update;

  if not exists (
    select 1 from public.course_chunks
    where material_id = v_job.material_id and file_hash = p_file_hash
  ) then
    raise exception 'no chunks for material % and hash %', v_job.material_id, p_file_hash;
  end if;

  update public.course_materials
  set ai_active_hash = p_file_hash,
      ai_status = case when ai_enabled then 'ready'::public.material_ai_status else 'disabled' end,
      ai_error = null,
      ai_updated_at = now()
  where id = v_job.material_id;

  delete from public.course_chunks
  where material_id = v_job.material_id and file_hash <> p_file_hash;

  update public.material_ingestion_jobs
  set status = 'ready', file_hash = p_file_hash, last_error = null, finished_at = now(), locked_at = null
  where id = p_job_id;
end;
$$;
revoke all on function public.activate_material_chunks(uuid, text) from public, anon, authenticated;
grant execute on function public.activate_material_chunks(uuid, text) to service_role;

-- Backfill: materials that existed before this migration. PDFs get a job; types without
-- an extractor yet are marked unsupported so the badge is honest.
update public.course_materials
set ai_status = 'unsupported', ai_error = 'no_extractor'
where type <> 'pdf';

insert into public.material_ingestion_jobs (material_id, course_id)
select m.id, m.course_id from public.course_materials m where m.type = 'pdf' and m.ai_enabled;
