DROP POLICY "instructors manage their own courses" ON "public"."courses";

ALTER TABLE "public"."live_sessions"
  DROP CONSTRAINT "live_sessions_published_material_id_fkey";

ALTER TABLE "public"."studio_projects"
  DROP CONSTRAINT "studio_projects_published_material_id_fkey";

ALTER TABLE "public"."live_sessions"
  ADD CONSTRAINT "live_sessions_published_material_id_fkey" FOREIGN KEY (published_material_id) REFERENCES public.course_materials(id) ON DELETE SET NULL;

ALTER TABLE "public"."studio_projects"
  ADD CONSTRAINT "studio_projects_published_material_id_fkey" FOREIGN KEY (published_material_id) REFERENCES public.course_materials(id) ON DELETE SET NULL;

CREATE POLICY "instructors manage their own courses" ON "public"."courses"
  FOR ALL
  TO PUBLIC
  USING ((instructor_id = auth.uid()))
  WITH CHECK (((instructor_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.academies a
  WHERE ((a.id = courses.academy_id) AND (a.instructor_id = auth.uid()))))));

