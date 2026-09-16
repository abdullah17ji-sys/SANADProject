SET local check_function_bodies = off;

CREATE EXTENSION "vector" SCHEMA "public";

CREATE TABLE "public"."academies" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "instructor_id" uuid                     NOT NULL,
  "name"          text                     NOT NULL,
  "description"   text,
  "url_slug"      text,
  "branding"      jsonb,
  "visibility"    boolean                  NOT NULL DEFAULT false,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "academies_pkey" PRIMARY KEY (id),
  CONSTRAINT "academies_url_slug_key" UNIQUE (url_slug)
);

ALTER TABLE "public"."academies"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."certificate_templates" (
  "id"                          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"                   uuid                     NOT NULL,
  "academy_logo"                text,
  "instructor_name"             text,
  "signature_image"             text,
  "min_quiz_score"              numeric(5,2),
  "require_survey_submission"   boolean                  NOT NULL DEFAULT false,
  "created_at"                  timestamp with time zone NOT NULL DEFAULT now(),
  "require_material_completion" boolean                  NOT NULL DEFAULT false,
  CONSTRAINT "certificate_templates_course_id_key" UNIQUE (course_id),
  CONSTRAINT "certificate_templates_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."certificate_templates"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."certificates" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "student_id"        uuid                     NOT NULL,
  "course_id"         uuid                     NOT NULL,
  "academy_name"      text                     NOT NULL,
  "instructor_name"   text                     NOT NULL,
  "issue_date"        timestamp with time zone NOT NULL DEFAULT now(),
  "unique_identifier" text                     NOT NULL DEFAULT encode(extensions.gen_random_bytes(9), 'base64'::text),
  CONSTRAINT "certificates_pkey" PRIMARY KEY (id),
  CONSTRAINT "certificates_student_id_course_id_key" UNIQUE (student_id, course_id),
  CONSTRAINT "certificates_unique_identifier_key" UNIQUE (unique_identifier)
);

ALTER TABLE "public"."certificates"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."chat_messages" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"  uuid                     NOT NULL,
  "student_id" uuid                     NOT NULL,
  "role"       text                     NOT NULL,
  "content"    text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "chat_messages_pkey" PRIMARY KEY (id),
  CONSTRAINT "chat_messages_role_check" CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text])))
);

ALTER TABLE "public"."chat_messages"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."course_materials" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"         uuid                     NOT NULL,
  "file_url"          text                     NOT NULL,
  "order"             integer                  NOT NULL DEFAULT 0,
  "extracted_content" text,
  "created_at"        timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "course_materials_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."course_materials"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."courses" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "academy_id"    uuid                     NOT NULL,
  "instructor_id" uuid                     NOT NULL,
  "title"         text                     NOT NULL,
  "description"   text,
  "category"      text,
  "price"         numeric(10,2)            NOT NULL DEFAULT 0,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "courses_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."courses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."document_embeddings" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "material_id" uuid                     NOT NULL,
  "chunk_text"  text                     NOT NULL,
  "embedding"   public.vector(1536),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "document_embeddings_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."document_embeddings"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."enrollments" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "student_id"  uuid                     NOT NULL,
  "course_id"   uuid                     NOT NULL,
  "enrolled_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "enrollments_pkey" PRIMARY KEY (id),
  CONSTRAINT "enrollments_student_id_course_id_key" UNIQUE (student_id, course_id)
);

ALTER TABLE "public"."enrollments"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."flashcards" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"    uuid                     NOT NULL,
  "student_id"   uuid                     NOT NULL,
  "concept"      text                     NOT NULL,
  "explanation"  text                     NOT NULL,
  "generated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "flashcards_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."flashcards"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."live_sessions" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"             uuid                     NOT NULL,
  "instructor_id"         uuid                     NOT NULL,
  "title"                 text                     NOT NULL,
  "description"           text,
  "scheduled_date"        timestamp with time zone NOT NULL,
  "duration_minutes"      integer                  NOT NULL DEFAULT 60,
  "recording_url"         text,
  "created_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "published_material_id" uuid,
  CONSTRAINT "live_sessions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."live_sessions"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "id"            uuid                     NOT NULL,
  "name"          text                     NOT NULL,
  "profile_photo" text,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."progress" (
  "id"                    uuid         NOT NULL DEFAULT gen_random_uuid(),
  "student_id"            uuid         NOT NULL,
  "course_id"             uuid         NOT NULL,
  "completed_materials"   jsonb        NOT NULL DEFAULT '[]'::jsonb,
  "completed_assessments" jsonb        NOT NULL DEFAULT '[]'::jsonb,
  "progress_percent"      numeric(5,2) NOT NULL DEFAULT 0,
  CONSTRAINT "progress_pkey" PRIMARY KEY (id),
  CONSTRAINT "progress_student_id_course_id_key" UNIQUE (student_id, course_id)
);

ALTER TABLE "public"."progress"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."quiz_attempts" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "quiz_id"      uuid                     NOT NULL,
  "student_id"   uuid                     NOT NULL,
  "answers"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "score"        numeric(5,2),
  "ai_feedback"  text,
  "weak_areas"   jsonb                    DEFAULT '[]'::jsonb,
  "submitted_at" timestamp with time zone,
  CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."quiz_attempts"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."quiz_questions" (
  "id"             uuid    NOT NULL DEFAULT gen_random_uuid(),
  "quiz_id"        uuid    NOT NULL,
  "question_text"  text    NOT NULL,
  "options"        jsonb,
  "correct_answer" text    NOT NULL,
  "order"          integer NOT NULL DEFAULT 0,
  CONSTRAINT "quiz_questions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."quiz_questions"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."quizzes" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"       uuid                     NOT NULL,
  "title"           text                     NOT NULL,
  "is_ai_generated" boolean                  NOT NULL DEFAULT false,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "quizzes_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."quizzes"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."session_attendance" (
  "id"             uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "session_id"     uuid                     NOT NULL,
  "participant_id" uuid                     NOT NULL,
  "join_time"      timestamp with time zone NOT NULL DEFAULT now(),
  "leave_time"     timestamp with time zone,
  CONSTRAINT "session_attendance_pkey" PRIMARY KEY (id),
  CONSTRAINT "session_attendance_session_id_participant_id_join_time_key" UNIQUE (session_id, participant_id, join_time)
);

ALTER TABLE "public"."session_attendance"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."slides" (
  "id"            uuid    NOT NULL DEFAULT gen_random_uuid(),
  "project_id"    uuid    NOT NULL,
  "order"         integer NOT NULL DEFAULT 0,
  "title"         text,
  "content"       text,
  "speaker_notes" text,
  CONSTRAINT "slides_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."slides"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."studio_projects" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "instructor_id"         uuid                     NOT NULL,
  "raw_input"             text,
  "template_id"           text,
  "outline"               jsonb,
  "created_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "export_url"            text,
  "published_material_id" uuid,
  CONSTRAINT "studio_projects_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."studio_projects"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."study_plan_tasks" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "study_plan_id" uuid                     NOT NULL,
  "title"         text                     NOT NULL,
  "is_done"       boolean                  NOT NULL DEFAULT false,
  "deadline"      timestamp with time zone,
  "order"         integer                  NOT NULL DEFAULT 0,
  CONSTRAINT "study_plan_tasks_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."study_plan_tasks"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."study_plans" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "student_id"   uuid                     NOT NULL,
  "course_id"    uuid,
  "generated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "study_plans_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."study_plans"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."survey_questions" (
  "id"        uuid    NOT NULL DEFAULT gen_random_uuid(),
  "survey_id" uuid    NOT NULL,
  "text"      text    NOT NULL,
  "order"     integer NOT NULL DEFAULT 0,
  CONSTRAINT "survey_questions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."survey_questions"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."survey_responses" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "survey_id"     uuid                     NOT NULL,
  "enrollment_id" uuid                     NOT NULL,
  "answers"       jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "submitted_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "survey_responses_pkey" PRIMARY KEY (id),
  CONSTRAINT "survey_responses_survey_id_enrollment_id_key" UNIQUE (survey_id, enrollment_id)
);

ALTER TABLE "public"."survey_responses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."surveys" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "course_id"   uuid                     NOT NULL,
  "is_required" boolean                  NOT NULL DEFAULT false,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "surveys_course_id_key" UNIQUE (course_id),
  CONSTRAINT "surveys_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."surveys"
  ENABLE ROW LEVEL SECURITY;

CREATE TYPE "public"."certificate_status" AS ENUM (
  'valid',
  'revoked'
);

ALTER TABLE "public"."certificates"
  ADD COLUMN "status" public.certificate_status NOT NULL DEFAULT 'valid'::public.certificate_status;

CREATE TYPE "public"."difficulty_level" AS ENUM (
  'easy',
  'medium',
  'hard'
);

ALTER TABLE "public"."quiz_questions"
  ADD COLUMN "difficulty" public.difficulty_level NOT NULL DEFAULT 'medium'::public.difficulty_level;

CREATE TYPE "public"."enrollment_status" AS ENUM (
  'active',
  'done'
);

ALTER TABLE "public"."enrollments"
  ADD COLUMN "status" public.enrollment_status NOT NULL DEFAULT 'active'::public.enrollment_status;

CREATE TYPE "public"."live_session_status" AS ENUM (
  'scheduled',
  'live',
  'ended',
  'recording_processed'
);

ALTER TABLE "public"."live_sessions"
  ADD COLUMN "status" public.live_session_status NOT NULL DEFAULT 'scheduled'::public.live_session_status;

CREATE TYPE "public"."material_type" AS ENUM (
  'pdf',
  'video',
  'image'
);

ALTER TABLE "public"."course_materials"
  ADD COLUMN "type" public.material_type NOT NULL;

CREATE TYPE "public"."question_type" AS ENUM (
  'mcq',
  'short_answer'
);

ALTER TABLE "public"."quiz_questions"
  ADD COLUMN "type" public.question_type NOT NULL;

CREATE TYPE "public"."studio_status" AS ENUM (
  'draft',
  'outline_review',
  'slides_generated',
  'exported',
  'published'
);

ALTER TABLE "public"."studio_projects"
  ADD COLUMN "status" public.studio_status NOT NULL DEFAULT 'draft'::public.studio_status;

CREATE TYPE "public"."survey_question_type" AS ENUM (
  'rating',
  'multiple_choice',
  'open_text'
);

ALTER TABLE "public"."survey_questions"
  ADD COLUMN "type" public.survey_question_type NOT NULL;

CREATE TYPE "public"."user_role" AS ENUM (
  'instructor',
  'student',
  'admin'
);

ALTER TABLE "public"."profiles"
  ADD COLUMN "role" public.user_role NOT NULL DEFAULT 'student'::public.user_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  insert into public.profiles (id, name, profile_photo, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    'student'
  );
  return new;
end;
$function$;

ALTER TABLE "public"."courses"
  ADD CONSTRAINT "courses_academy_id_fkey" FOREIGN KEY (academy_id) REFERENCES public.academies(id) ON DELETE CASCADE;

ALTER TABLE "public"."certificate_templates"
  ADD CONSTRAINT "certificate_templates_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."certificates"
  ADD CONSTRAINT "certificates_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."chat_messages"
  ADD CONSTRAINT "chat_messages_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."course_materials"
  ADD CONSTRAINT "course_materials_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."document_embeddings"
  ADD CONSTRAINT "document_embeddings_material_id_fkey" FOREIGN KEY (material_id) REFERENCES public.course_materials(id) ON DELETE CASCADE;

ALTER TABLE "public"."enrollments"
  ADD CONSTRAINT "enrollments_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."flashcards"
  ADD CONSTRAINT "flashcards_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."live_sessions"
  ADD CONSTRAINT "live_sessions_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."live_sessions"
  ADD CONSTRAINT "live_sessions_published_material_id_fkey" FOREIGN KEY (published_material_id) REFERENCES public.course_materials(id);

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."academies"
  ADD CONSTRAINT "academies_instructor_id_fkey" FOREIGN KEY (instructor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."certificates"
  ADD CONSTRAINT "certificates_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."chat_messages"
  ADD CONSTRAINT "chat_messages_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."courses"
  ADD CONSTRAINT "courses_instructor_id_fkey" FOREIGN KEY (instructor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."enrollments"
  ADD CONSTRAINT "enrollments_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."flashcards"
  ADD CONSTRAINT "flashcards_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."live_sessions"
  ADD CONSTRAINT "live_sessions_instructor_id_fkey" FOREIGN KEY (instructor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."progress"
  ADD CONSTRAINT "progress_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."progress"
  ADD CONSTRAINT "progress_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."quiz_attempts"
  ADD CONSTRAINT "quiz_attempts_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."quizzes"
  ADD CONSTRAINT "quizzes_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."quiz_attempts"
  ADD CONSTRAINT "quiz_attempts_quiz_id_fkey" FOREIGN KEY (quiz_id) REFERENCES public.quizzes(id) ON DELETE CASCADE;

ALTER TABLE "public"."quiz_questions"
  ADD CONSTRAINT "quiz_questions_quiz_id_fkey" FOREIGN KEY (quiz_id) REFERENCES public.quizzes(id) ON DELETE CASCADE;

ALTER TABLE "public"."session_attendance"
  ADD CONSTRAINT "session_attendance_participant_id_fkey" FOREIGN KEY (participant_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."session_attendance"
  ADD CONSTRAINT "session_attendance_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;

ALTER TABLE "public"."studio_projects"
  ADD CONSTRAINT "studio_projects_instructor_id_fkey" FOREIGN KEY (instructor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."slides"
  ADD CONSTRAINT "slides_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.studio_projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."studio_projects"
  ADD CONSTRAINT "studio_projects_published_material_id_fkey" FOREIGN KEY (published_material_id) REFERENCES public.course_materials(id);

ALTER TABLE "public"."study_plans"
  ADD CONSTRAINT "study_plans_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."study_plan_tasks"
  ADD CONSTRAINT "study_plan_tasks_study_plan_id_fkey" FOREIGN KEY (study_plan_id) REFERENCES public.study_plans(id) ON DELETE CASCADE;

ALTER TABLE "public"."study_plans"
  ADD CONSTRAINT "study_plans_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."survey_responses"
  ADD CONSTRAINT "survey_responses_enrollment_id_fkey" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;

ALTER TABLE "public"."surveys"
  ADD CONSTRAINT "surveys_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE "public"."survey_questions"
  ADD CONSTRAINT "survey_questions_survey_id_fkey" FOREIGN KEY (survey_id) REFERENCES public.surveys(id) ON DELETE CASCADE;

ALTER TABLE "public"."survey_responses"
  ADD CONSTRAINT "survey_responses_survey_id_fkey" FOREIGN KEY (survey_id) REFERENCES public.surveys(id) ON DELETE CASCADE;

CREATE INDEX academies_instructor_id_idx ON public.academies USING btree (instructor_id);

CREATE INDEX certificates_course_id_idx ON public.certificates USING btree (course_id);

CREATE INDEX chat_messages_course_id_idx ON public.chat_messages USING btree (course_id);

CREATE INDEX chat_messages_student_id_idx ON public.chat_messages USING btree (student_id);

CREATE INDEX course_materials_course_id_idx ON public.course_materials USING btree (course_id);

CREATE INDEX courses_academy_id_idx ON public.courses USING btree (academy_id);

CREATE INDEX courses_instructor_id_idx ON public.courses USING btree (instructor_id);

CREATE INDEX document_embeddings_embedding_idx ON public.document_embeddings USING ivfflat (embedding public.vector_cosine_ops);

CREATE INDEX document_embeddings_material_id_idx ON public.document_embeddings USING btree (material_id);

CREATE INDEX enrollments_course_id_idx ON public.enrollments USING btree (course_id);

CREATE INDEX flashcards_course_id_idx ON public.flashcards USING btree (course_id);

CREATE INDEX flashcards_student_id_idx ON public.flashcards USING btree (student_id);

CREATE INDEX live_sessions_course_id_idx ON public.live_sessions USING btree (course_id);

CREATE INDEX live_sessions_instructor_id_idx ON public.live_sessions USING btree (instructor_id);

CREATE INDEX live_sessions_published_material_id_idx ON public.live_sessions USING btree (published_material_id);

CREATE INDEX progress_course_id_idx ON public.progress USING btree (course_id);

CREATE INDEX quiz_attempts_quiz_id_idx ON public.quiz_attempts USING btree (quiz_id);

CREATE INDEX quiz_attempts_student_id_idx ON public.quiz_attempts USING btree (student_id);

CREATE INDEX quiz_questions_quiz_id_idx ON public.quiz_questions USING btree (quiz_id);

CREATE INDEX quizzes_course_id_idx ON public.quizzes USING btree (course_id);

CREATE INDEX session_attendance_participant_id_idx ON public.session_attendance USING btree (participant_id);

CREATE INDEX slides_project_id_idx ON public.slides USING btree (project_id);

CREATE INDEX studio_projects_instructor_id_idx ON public.studio_projects USING btree (instructor_id);

CREATE INDEX studio_projects_published_material_id_idx ON public.studio_projects USING btree (published_material_id);

CREATE INDEX study_plan_tasks_study_plan_id_idx ON public.study_plan_tasks USING btree (study_plan_id);

CREATE INDEX study_plans_course_id_idx ON public.study_plans USING btree (course_id);

CREATE INDEX study_plans_student_id_idx ON public.study_plans USING btree (student_id);

CREATE INDEX survey_questions_survey_id_idx ON public.survey_questions USING btree (survey_id);

CREATE INDEX survey_responses_enrollment_id_idx ON public.survey_responses USING btree (enrollment_id);

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE POLICY "instructors manage their own academies" ON "public"."academies"
  FOR ALL
  TO PUBLIC
  USING ((instructor_id = auth.uid()))
  WITH CHECK ((instructor_id = auth.uid()));

CREATE POLICY "public can view visible academies" ON "public"."academies"
  FOR SELECT
  TO PUBLIC
  USING (((visibility = true) OR (instructor_id = auth.uid())));

CREATE POLICY "instructors manage their own certificate templates" ON "public"."certificate_templates"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = certificate_templates.course_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = certificate_templates.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "certificates are publicly viewable for verification" ON "public"."certificates"
  FOR SELECT
  TO PUBLIC
  USING (true);

CREATE POLICY "instructors issue certificates for their own courses" ON "public"."certificates"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = certificates.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "instructors revoke certificates for their own courses" ON "public"."certificates"
  FOR UPDATE
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = certificates.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "students manage their own chat history" ON "public"."chat_messages"
  FOR ALL
  TO PUBLIC
  USING ((student_id = auth.uid()))
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "enrolled students and owner can view materials" ON "public"."course_materials"
  FOR SELECT
  TO PUBLIC
  USING (((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = course_materials.course_id) AND (c.instructor_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.course_id = course_materials.course_id) AND (e.student_id = auth.uid()))))));

CREATE POLICY "instructors manage materials of their own courses" ON "public"."course_materials"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = course_materials.course_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = course_materials.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "instructors manage their own courses" ON "public"."courses"
  FOR ALL
  TO PUBLIC
  USING ((instructor_id = auth.uid()))
  WITH CHECK ((instructor_id = auth.uid()));

CREATE POLICY "public can view courses of visible academies" ON "public"."courses"
  FOR SELECT
  TO PUBLIC
  USING (((instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.academies a
  WHERE ((a.id = courses.academy_id) AND (a.visibility = true))))));

CREATE POLICY "students enroll themselves" ON "public"."enrollments"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "students update their own enrollment status" ON "public"."enrollments"
  FOR UPDATE
  TO PUBLIC
  USING ((student_id = auth.uid()));

CREATE POLICY "students view their own enrollments" ON "public"."enrollments"
  FOR SELECT
  TO PUBLIC
  USING (((student_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = enrollments.course_id) AND (c.instructor_id = auth.uid()))))));

CREATE POLICY "students manage their own flashcards" ON "public"."flashcards"
  FOR ALL
  TO PUBLIC
  USING ((student_id = auth.uid()))
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "enrolled students and owner can view live sessions" ON "public"."live_sessions"
  FOR SELECT
  TO PUBLIC
  USING (((instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.course_id = live_sessions.course_id) AND (e.student_id = auth.uid()))))));

CREATE POLICY "instructors manage their own live sessions" ON "public"."live_sessions"
  FOR ALL
  TO PUBLIC
  USING ((instructor_id = auth.uid()))
  WITH CHECK ((instructor_id = auth.uid()));

CREATE POLICY "profiles are publicly readable" ON "public"."profiles"
  FOR SELECT
  TO PUBLIC
  USING (true);

CREATE POLICY "users can insert their own profile" ON "public"."profiles"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((auth.uid() = id));

CREATE POLICY "users can update their own profile" ON "public"."profiles"
  FOR UPDATE
  TO PUBLIC
  USING ((auth.uid() = id));

CREATE POLICY "instructors view progress on their own courses" ON "public"."progress"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = progress.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "students manage their own progress" ON "public"."progress"
  FOR ALL
  TO PUBLIC
  USING ((student_id = auth.uid()))
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "instructors view attempts on their own quizzes" ON "public"."quiz_attempts"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM (public.quizzes q
     JOIN public.courses c ON ((c.id = q.course_id)))
  WHERE ((q.id = quiz_attempts.quiz_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "students manage their own attempts" ON "public"."quiz_attempts"
  FOR ALL
  TO PUBLIC
  USING ((student_id = auth.uid()))
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "enrolled students and owner can view quiz questions" ON "public"."quiz_questions"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM (public.quizzes q
     JOIN public.courses c ON ((c.id = q.course_id)))
  WHERE ((q.id = quiz_questions.quiz_id) AND ((c.instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
           FROM public.enrollments e
          WHERE ((e.course_id = c.id) AND (e.student_id = auth.uid())))))))));

CREATE POLICY "instructors manage questions of their own quizzes" ON "public"."quiz_questions"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM (public.quizzes q
     JOIN public.courses c ON ((c.id = q.course_id)))
  WHERE ((q.id = quiz_questions.quiz_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (public.quizzes q
     JOIN public.courses c ON ((c.id = q.course_id)))
  WHERE ((q.id = quiz_questions.quiz_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "enrolled students and owner can view quizzes" ON "public"."quizzes"
  FOR SELECT
  TO PUBLIC
  USING (((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = quizzes.course_id) AND (c.instructor_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.course_id = quizzes.course_id) AND (e.student_id = auth.uid()))))));

CREATE POLICY "instructors manage quizzes of their own courses" ON "public"."quizzes"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = quizzes.course_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = quizzes.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "participants record their own attendance" ON "public"."session_attendance"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((participant_id = auth.uid()));

CREATE POLICY "participants update their own attendance" ON "public"."session_attendance"
  FOR UPDATE
  TO PUBLIC
  USING ((participant_id = auth.uid()));

CREATE POLICY "participants view their own attendance" ON "public"."session_attendance"
  FOR SELECT
  TO PUBLIC
  USING (((participant_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.live_sessions ls
  WHERE ((ls.id = session_attendance.session_id) AND (ls.instructor_id = auth.uid()))))));

CREATE POLICY "instructors manage slides of their own projects" ON "public"."slides"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.studio_projects sp
  WHERE ((sp.id = slides.project_id) AND (sp.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.studio_projects sp
  WHERE ((sp.id = slides.project_id) AND (sp.instructor_id = auth.uid())))));

CREATE POLICY "instructors manage their own studio projects" ON "public"."studio_projects"
  FOR ALL
  TO PUBLIC
  USING ((instructor_id = auth.uid()))
  WITH CHECK ((instructor_id = auth.uid()));

CREATE POLICY "students manage tasks in their own study plans" ON "public"."study_plan_tasks"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.study_plans sp
  WHERE ((sp.id = study_plan_tasks.study_plan_id) AND (sp.student_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.study_plans sp
  WHERE ((sp.id = study_plan_tasks.study_plan_id) AND (sp.student_id = auth.uid())))));

CREATE POLICY "students manage their own study plans" ON "public"."study_plans"
  FOR ALL
  TO PUBLIC
  USING ((student_id = auth.uid()))
  WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "enrolled students and owner can view survey questions" ON "public"."survey_questions"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM (public.surveys s
     JOIN public.courses c ON ((c.id = s.course_id)))
  WHERE ((s.id = survey_questions.survey_id) AND ((c.instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
           FROM public.enrollments e
          WHERE ((e.course_id = c.id) AND (e.student_id = auth.uid())))))))));

CREATE POLICY "instructors manage questions of their own surveys" ON "public"."survey_questions"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM (public.surveys s
     JOIN public.courses c ON ((c.id = s.course_id)))
  WHERE ((s.id = survey_questions.survey_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (public.surveys s
     JOIN public.courses c ON ((c.id = s.course_id)))
  WHERE ((s.id = survey_questions.survey_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "students manage their own survey response" ON "public"."survey_responses"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.id = survey_responses.enrollment_id) AND (e.student_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.id = survey_responses.enrollment_id) AND (e.student_id = auth.uid())))));

CREATE POLICY "enrolled students and owner can view surveys" ON "public"."surveys"
  FOR SELECT
  TO PUBLIC
  USING (((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = surveys.course_id) AND (c.instructor_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM public.enrollments e
  WHERE ((e.course_id = surveys.course_id) AND (e.student_id = auth.uid()))))));

CREATE POLICY "instructors manage surveys of their own courses" ON "public"."surveys"
  FOR ALL
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = surveys.course_id) AND (c.instructor_id = auth.uid())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.courses c
  WHERE ((c.id = surveys.course_id) AND (c.instructor_id = auth.uid())))));

CREATE POLICY "academy branding is publicly viewable" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'academy-branding'::text));

CREATE POLICY "certificates are publicly viewable" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'certificates'::text));

CREATE POLICY "enrolled students and owner can view course materials" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING (((bucket_id = 'course-materials'::text) AND (EXISTS ( SELECT 1
   FROM public.courses c
  WHERE (((c.id)::text = (storage.foldername(objects.name))[1]) AND ((c.instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
           FROM public.enrollments e
          WHERE ((e.course_id = c.id) AND (e.student_id = auth.uid()))))))))));

CREATE POLICY "enrolled students and owner can view recordings" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING (((bucket_id = 'session-recordings'::text) AND (EXISTS ( SELECT 1
   FROM public.live_sessions ls
  WHERE (((ls.id)::text = (storage.foldername(objects.name))[1]) AND ((ls.instructor_id = auth.uid()) OR (EXISTS ( SELECT 1
           FROM public.enrollments e
          WHERE ((e.course_id = ls.course_id) AND (e.student_id = auth.uid()))))))))));

CREATE POLICY "instructors upload materials to their own courses" ON "storage"."objects"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((bucket_id = 'course-materials'::text) AND (EXISTS ( SELECT 1
   FROM public.courses c
  WHERE (((c.id)::text = (storage.foldername(objects.name))[1]) AND (c.instructor_id = auth.uid()))))));

CREATE POLICY "instructors upload their own academy branding" ON "storage"."objects"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((bucket_id = 'academy-branding'::text) AND (EXISTS ( SELECT 1
   FROM public.academies a
  WHERE (((a.id)::text = (storage.foldername(a.name))[1]) AND (a.instructor_id = auth.uid()))))));

CREATE POLICY "profile photos are publicly viewable" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'profile-photos'::text));

CREATE POLICY "users update their own profile photo" ON "storage"."objects"
  FOR UPDATE
  TO PUBLIC
  USING (((bucket_id = 'profile-photos'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "users upload their own profile photo" ON "storage"."objects"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((bucket_id = 'profile-photos'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

COMMENT ON EXTENSION "vector" IS 'vector data type and ivfflat and hnsw access methods';

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."academies" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."certificate_templates" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."certificates" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."chat_messages" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."course_materials" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."courses" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."document_embeddings" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."enrollments" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."flashcards" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."live_sessions" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."progress" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quiz_attempts" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quiz_questions" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."quizzes" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."session_attendance" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."slides" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."studio_projects" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."study_plan_tasks" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."study_plans" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."survey_questions" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."survey_responses" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."surveys" TO "anon", "authenticated", "postgres", "service_role";

GRANT USAGE ON TYPE "public"."certificate_status" TO "postgres";

GRANT USAGE ON TYPE "public"."difficulty_level" TO "postgres";

GRANT USAGE ON TYPE "public"."enrollment_status" TO "postgres";

GRANT USAGE ON TYPE "public"."live_session_status" TO "postgres";

GRANT USAGE ON TYPE "public"."material_type" TO "postgres";

GRANT USAGE ON TYPE "public"."question_type" TO "postgres";

GRANT USAGE ON TYPE "public"."studio_status" TO "postgres";

GRANT USAGE ON TYPE "public"."survey_question_type" TO "postgres";

GRANT USAGE ON TYPE "public"."user_role" TO "postgres";

