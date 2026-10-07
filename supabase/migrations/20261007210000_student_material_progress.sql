-- Student progress through a course's materials (progress indicator).
--
-- Before: "students manage their own progress" was FOR ALL, so a student could write any
-- progress_percent (e.g. 100) for any course straight from the browser — and certificates can
-- require material completion. Now students can only READ their row; every write goes through
-- public.set_material_completion(), which checks the enrollment and computes the percentage on
-- the server from the course's real materials.
--
-- completed_materials holds material ids as text: ["<uuid>", ...].
-- progress_percent = completed materials that still exist / current number of materials.

drop policy if exists "students manage their own progress" on public.progress;
drop policy if exists "students view their own progress" on public.progress;
create policy "students view their own progress" on public.progress
  for select using (student_id = auth.uid());

-- Rebuilds one student's row from the course's CURRENT materials: ids of deleted materials are
-- dropped and the percentage is recomputed. Internal only (called by the function and trigger below).
create or replace function private.recompute_progress(p_student_id uuid, p_course_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_done jsonb;
  v_percent numeric(5,2);
begin
  select count(*) into v_total
  from public.course_materials m
  where m.course_id = p_course_id;

  select coalesce(jsonb_agg(m.id::text order by m.id), '[]'::jsonb) into v_done
  from public.course_materials m
  join public.progress p on p.student_id = p_student_id and p.course_id = p_course_id
  where m.course_id = p_course_id
    and p.completed_materials ? m.id::text;

  v_percent := case
    when v_total = 0 then 0
    else round(100.0 * jsonb_array_length(v_done) / v_total, 2)
  end;

  update public.progress
  set completed_materials = v_done,
      progress_percent = v_percent
  where student_id = p_student_id and course_id = p_course_id;

  return v_percent;
end;
$$;
revoke all on function private.recompute_progress(uuid, uuid) from public, anon, authenticated;

-- Marks one material as done (or not done) for the CALLER. Only students enrolled in the
-- material's course; the owner previews their own course and has no progress.
-- Errors: 42501 = not signed in / not enrolled, P0002 = material not found.
create or replace function public.set_material_completion(p_material_id uuid, p_completed boolean)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_course uuid;
begin
  if v_student is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select m.course_id into v_course
  from public.course_materials m
  where m.id = p_material_id;
  if v_course is null then
    raise exception 'material not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.enrollments e
    where e.course_id = v_course and e.student_id = v_student
  ) then
    raise exception 'not enrolled in this course' using errcode = '42501';
  end if;

  insert into public.progress (student_id, course_id)
  values (v_student, v_course)
  on conflict (student_id, course_id) do nothing;

  update public.progress p
  set completed_materials = case
    when not p_completed then p.completed_materials - p_material_id::text
    when p.completed_materials ? p_material_id::text then p.completed_materials
    else p.completed_materials || to_jsonb(p_material_id::text)
  end
  where p.student_id = v_student and p.course_id = v_course;

  return private.recompute_progress(v_student, v_course);
end;
$$;
revoke all on function public.set_material_completion(uuid, boolean) from public, anon;
grant execute on function public.set_material_completion(uuid, boolean) to authenticated;

-- When the instructor adds or deletes a material, every student's percentage in that course
-- changes (2 of 4 -> 2 of 5), so recompute them.
create or replace function private.recompute_course_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course uuid;
  r record;
begin
  if tg_op = 'DELETE' then
    v_course := old.course_id;
  else
    v_course := new.course_id;
  end if;

  for r in select p.student_id from public.progress p where p.course_id = v_course loop
    perform private.recompute_progress(r.student_id, v_course);
  end loop;
  return null;
end;
$$;
revoke all on function private.recompute_course_progress() from public, anon, authenticated;

drop trigger if exists course_materials_recompute_progress on public.course_materials;
create trigger course_materials_recompute_progress
  after insert or delete on public.course_materials
  for each row execute function private.recompute_course_progress();
