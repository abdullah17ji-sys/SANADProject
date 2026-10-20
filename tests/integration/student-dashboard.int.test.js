import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createWorld } from "./helpers";

/**
 * Student dashboard, against the real local Postgres with real JWTs: each
 * student only ever sees their own numbers, the to-do list follows the quiz /
 * survey / certificate rules, and the academy filter narrows to one academy.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("student dashboard", () => {
  let w;
  let studentA;
  let studentB;
  let outsider;
  let quizId;
  let questionId;
  let slugX;

  const dash = (client, slug = null) =>
    client.rpc("student_dashboard", { p_academy_slug: slug });
  const kinds = (data) => data.todo.map((t) => t.kind).sort();

  beforeAll(async () => {
    w = await createWorld(local);
    [studentA, studentB, outsider] = await Promise.all([
      w.signIn("student-a"),
      w.signIn("student-b"),
      w.signIn("outsider"),
    ]);

    slugX = `dash-${Math.random().toString(36).slice(2, 8)}`;
    await w.admin
      .from("academies")
      .update({ url_slug: slugX })
      .eq("id", w.academyX.id);

    // Student A also takes course Y (another academy).
    await w.admin
      .from("enrollments")
      .insert({ student_id: w.users["student-a"].id, course_id: w.courseY.id });

    const { data: quiz } = await w.admin
      .from("quizzes")
      .insert({ course_id: w.courseX.id, title: "Unit 1", status: "published" })
      .select("id")
      .single();
    quizId = quiz.id;
    const { data: q } = await w.admin
      .from("quiz_questions")
      .insert({
        quiz_id: quizId,
        question_text: "2 + 2?",
        type: "mcq",
        options: ["3", "4"],
        correct_answer: "4",
        difficulty: "easy",
      })
      .select("id")
      .single();
    questionId = q.id;
    await w.admin
      .from("quizzes")
      .insert({ course_id: w.courseX.id, title: "Draft", status: "draft" });
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("is only for signed-in users", async () => {
    const anon = createClient(local.url, local.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await dash(anon);
    expect(error).not.toBeNull();
  });

  it("an outsider with no courses gets an empty dashboard", async () => {
    const { data, error } = await dash(outsider);
    expect(error).toBeNull();
    expect(data.stats).toEqual({
      enrolled: 0,
      completed: 0,
      in_progress: 0,
      certificates: 0,
      avg_quiz_score: null,
    });
    expect(data.courses).toEqual([]);
    expect(data.todo).toEqual([]);
  });

  it("lists the student's courses and the published quiz to take", async () => {
    const { data, error } = await dash(studentA);
    expect(error).toBeNull();
    expect(data.stats.enrolled).toBe(2);
    expect(data.stats.completed).toBe(0);
    expect(data.courses.map((c) => c.id).sort()).toEqual(
      [w.courseX.id, w.courseY.id].sort(),
    );
    // The draft quiz is not listed.
    expect(data.todo).toEqual([
      expect.objectContaining({ kind: "quiz_new", quiz_id: quizId }),
    ]);
  });

  it("progress and quiz scores come from the student's own work only", async () => {
    // Student B aces the quiz; it must not change A's numbers.
    const { data: attemptB } = await studentB.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    await studentB.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptB,
      p_answers: { [questionId]: "4" },
    });

    await studentA.rpc("set_material_completion", {
      p_material_id: w.materialX.id,
      p_completed: true,
    });
    const { data: attemptA } = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    await studentA.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptA,
      p_answers: { [questionId]: "3" },
    });

    const { data } = await dash(studentA);
    expect(data.stats.completed).toBe(1);
    expect(data.stats.avg_quiz_score).toBe(0);
    const x = data.courses.find((c) => c.id === w.courseX.id);
    expect(x).toMatchObject({
      completed: true,
      progress_percent: 100,
      materials_done: 1,
      materials_total: 1,
    });

    const { data: dataB } = await dash(studentB);
    expect(dataB.stats.avg_quiz_score).toBe(100);
    expect(dataB.stats.completed).toBe(0);
  });

  it("asks for a retake when the best score is below the certificate minimum", async () => {
    await w.admin.from("certificate_templates").insert({
      course_id: w.courseX.id,
      require_material_completion: true,
      min_quiz_score: 70,
    });
    const { data } = await dash(studentA);
    expect(data.todo).toEqual([
      expect.objectContaining({
        kind: "quiz_retry",
        quiz_id: quizId,
        best_score: 0,
        min_score: 70,
      }),
    ]);
  });

  it("says the certificate is ready, and stops once it is issued", async () => {
    const { data: attempt } = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    await studentA.rpc("submit_quiz_attempt", {
      p_attempt_id: attempt,
      p_answers: { [questionId]: "4" },
    });

    let { data } = await dash(studentA);
    expect(kinds(data)).toEqual(["certificate_ready"]);
    expect(data.stats.certificates).toBe(0);
    // The dashboard itself never issues one.
    const { data: rows } = await w.admin
      .from("certificates")
      .select("id")
      .eq("student_id", w.users["student-a"].id);
    expect(rows).toEqual([]);

    // Opening the course issues it.
    await studentA.rpc("course_certificate_for_student", {
      p_course_id: w.courseX.id,
    });
    ({ data } = await dash(studentA));
    expect(data.todo).toEqual([]);
    expect(data.stats.certificates).toBe(1);
    expect(data.certificates).toEqual([
      expect.objectContaining({ course_title: "Course X", status: "valid" }),
    ]);
  });

  it("asks a finished student to answer the published survey", async () => {
    const { data: survey } = await w.admin
      .from("surveys")
      .insert({ course_id: w.courseX.id, status: "published" })
      .select("id")
      .single();
    const { data: question } = await w.admin
      .from("survey_questions")
      .insert({ survey_id: survey.id, text: "How was it?", type: "rating" })
      .select("id")
      .single();

    let { data } = await dash(studentA);
    expect(kinds(data)).toEqual(["survey"]);
    // B hasn't finished the course, so it isn't on B's list yet.
    const { data: dataB } = await dash(studentB);
    expect(kinds(dataB)).not.toContain("survey");

    await studentA.rpc("submit_course_survey", {
      p_course_id: w.courseX.id,
      p_answers: { [question.id]: 5 },
    });
    ({ data } = await dash(studentA));
    expect(data.todo).toEqual([]);
  });

  it("narrows everything to one academy on its own site", async () => {
    const { data } = await dash(studentA, slugX);
    expect(data.academy).toMatchObject({ slug: slugX });
    expect(data.stats.enrolled).toBe(1);
    expect(data.courses.map((c) => c.id)).toEqual([w.courseX.id]);

    const { data: none } = await dash(studentA, "no-such-academy");
    expect(none.academy).toBeNull();
    expect(none.stats.enrolled).toBe(0);
  });
});
