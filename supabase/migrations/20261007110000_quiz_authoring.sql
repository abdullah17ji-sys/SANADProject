-- Quiz authoring: draft/published status and duration (question type/difficulty enums already exist).

ALTER TABLE "public"."quizzes"
  ADD COLUMN "status" text NOT NULL DEFAULT 'draft',
  ADD COLUMN "duration_minutes" integer,
  ADD CONSTRAINT "quizzes_status_check" CHECK ("status" IN ('draft', 'published')),
  ADD CONSTRAINT "quizzes_duration_check" CHECK ("duration_minutes" IS NULL OR "duration_minutes" BETWEEN 1 AND 600),
  ADD CONSTRAINT "quizzes_title_length_check" CHECK (char_length("title") BETWEEN 1 AND 200);

-- Students only see published quizzes; the owner sees all of them.
DROP POLICY "enrolled students and owner can view quizzes" ON "public"."quizzes";
CREATE POLICY "enrolled students and owner can view quizzes" ON "public"."quizzes"
  FOR SELECT
  TO PUBLIC
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = quizzes.course_id AND c.instructor_id = auth.uid()
    )
    OR (
      quizzes.status = 'published'
      AND EXISTS (
        SELECT 1 FROM public.enrollments e
        WHERE e.course_id = quizzes.course_id AND e.student_id = auth.uid()
      )
    )
  );

DROP POLICY "enrolled students and owner can view quiz questions" ON "public"."quiz_questions";
CREATE POLICY "enrolled students and owner can view quiz questions" ON "public"."quiz_questions"
  FOR SELECT
  TO PUBLIC
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.courses c ON c.id = q.course_id
      WHERE q.id = quiz_questions.quiz_id
        AND (
          c.instructor_id = auth.uid()
          OR (
            q.status = 'published'
            AND EXISTS (
              SELECT 1 FROM public.enrollments e
              WHERE e.course_id = c.id AND e.student_id = auth.uid()
            )
          )
        )
    )
  );
