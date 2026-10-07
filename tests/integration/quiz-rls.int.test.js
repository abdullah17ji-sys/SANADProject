import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Quiz authoring rules, against the real local Postgres with real JWTs:
 * only the course owner writes quizzes, and enrolled students only ever see
 * PUBLISHED quizzes (and their questions).
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("quiz authoring RLS", () => {
  let w;
  let ownerX;
  let ownerY;
  let studentA;
  let outsider;
  let quizId;

  beforeAll(async () => {
    w = await createWorld(local);
    [ownerX, ownerY, studentA, outsider] = await Promise.all([
      w.signIn("owner-x"),
      w.signIn("owner-y"),
      w.signIn("student-a"),
      w.signIn("outsider"),
    ]);
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("the course owner creates a draft quiz with an optional duration", async () => {
    const { data, error } = await ownerX
      .from("quizzes")
      .insert({
        course_id: w.courseX.id,
        title: "Unit 1",
        duration_minutes: 15,
      })
      .select("id, status, duration_minutes")
      .single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: "draft", duration_minutes: 15 });
    quizId = data.id;

    const { error: questionError } = await ownerX
      .from("quiz_questions")
      .insert({
        quiz_id: quizId,
        question_text: "What is a variable?",
        options: ["A box for values", "A loop"],
        correct_answer: "A box for values",
        type: "mcq",
        difficulty: "easy",
        order: 0,
      });
    expect(questionError).toBeNull();
  });

  it("another instructor cannot create, see or change quizzes in this course", async () => {
    const { error } = await ownerY
      .from("quizzes")
      .insert({ course_id: w.courseX.id, title: "Sneaky" });
    expect(error).not.toBeNull();

    const { data: seen } = await ownerY
      .from("quizzes")
      .select("id")
      .eq("id", quizId);
    expect(seen).toEqual([]);

    const { data: updated } = await ownerY
      .from("quizzes")
      .update({ status: "published" })
      .eq("id", quizId)
      .select("id");
    expect(updated).toEqual([]);
  });

  it("an enrolled student cannot see a DRAFT quiz or its questions", async () => {
    const { data: quizzes } = await studentA
      .from("quizzes")
      .select("id")
      .eq("id", quizId);
    expect(quizzes).toEqual([]);

    const { data: questions } = await studentA
      .from("quiz_questions")
      .select("id")
      .eq("quiz_id", quizId);
    expect(questions).toEqual([]);
  });

  it("once published, the enrolled student sees it; an outsider still does not", async () => {
    const { error } = await ownerX
      .from("quizzes")
      .update({ status: "published" })
      .eq("id", quizId);
    expect(error).toBeNull();

    const { data: quizzes } = await studentA
      .from("quizzes")
      .select("id, title")
      .eq("id", quizId);
    expect(quizzes).toEqual([{ id: quizId, title: "Unit 1" }]);

    // Students never read quiz_questions directly (that would expose
    // correct_answer); they get the questions without answers from
    // get_quiz_for_student (see quiz-attempts-rls.int.test.js).
    const { data: questions } = await studentA
      .from("quiz_questions")
      .select("id")
      .eq("quiz_id", quizId);
    expect(questions).toEqual([]);
    const { data: forStudent } = await studentA.rpc("get_quiz_for_student", {
      p_quiz_id: quizId,
    });
    expect(forStudent.quiz.question_count).toBe(1);

    const { data: hidden } = await outsider
      .from("quizzes")
      .select("id")
      .eq("id", quizId);
    expect(hidden).toEqual([]);
  });

  it("a student cannot write quizzes or questions", async () => {
    const { error: quizError } = await studentA
      .from("quizzes")
      .insert({ course_id: w.courseX.id, title: "Student quiz" });
    expect(quizError).not.toBeNull();

    const { data: changed } = await studentA
      .from("quiz_questions")
      .update({ correct_answer: "A loop" })
      .eq("quiz_id", quizId)
      .select("id");
    expect(changed).toEqual([]);
  });

  it("the database rejects bad status, duration, title and question enums", async () => {
    const bad = (row) =>
      ownerX
        .from("quizzes")
        .insert({ course_id: w.courseX.id, title: "T", ...row });
    expect((await bad({ status: "archived" })).error).not.toBeNull();
    expect((await bad({ duration_minutes: 0 })).error).not.toBeNull();
    expect((await bad({ duration_minutes: 601 })).error).not.toBeNull();
    expect((await bad({ title: "" })).error).not.toBeNull();

    const question = (row) =>
      ownerX.from("quiz_questions").insert({
        quiz_id: quizId,
        question_text: "Q",
        correct_answer: "A",
        type: "mcq",
        difficulty: "easy",
        ...row,
      });
    expect((await question({ type: "essay" })).error).not.toBeNull();
    expect((await question({ difficulty: "extreme" })).error).not.toBeNull();
    expect(
      (await question({ type: "short_answer", options: null })).error,
    ).toBeNull();
  });

  it("deleting a quiz removes its questions", async () => {
    const { error } = await ownerX.from("quizzes").delete().eq("id", quizId);
    expect(error).toBeNull();
    const { data } = await w.admin
      .from("quiz_questions")
      .select("id")
      .eq("quiz_id", quizId);
    expect(data).toEqual([]);
  });
});
