-- Bug fix: deleting a course removed its DB rows first, so the Storage DELETE policy
-- (which looks up the course) could no longer find it and the files were left behind.
-- Let the uploader delete their own files too. Only the course owner can upload into a
-- course folder (INSERT policy), so the uploader is always that course's instructor.
drop policy if exists "instructors delete materials in their own courses" on storage.objects;
create policy "instructors delete materials in their own courses" on storage.objects
  for delete using (
    bucket_id = 'course-materials' and (
      owner_id = auth.uid()::text
      or exists (
        select 1 from public.courses c
        where c.id::text = (storage.foldername(objects.name))[1] and c.instructor_id = auth.uid())
    ));
