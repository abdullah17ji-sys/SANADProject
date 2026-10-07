import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Students taking quizzes, against the real local Postgres with real JWTs:
 * the answers never reach a student before they submit, the server grades and
 * times every attempt, and students can't write attempts or scores themselves.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("student quiz attempts RLS", () => {
  let w;
  let ownerX;
  let studentA;
  let studentB;
  let outsider;
  let quizId;
  let timedQuizId;
  let draftQuizId;
  const q = {};

  const quizRow = async (row) => {
    const { data, error } = await w.admin
      .from("quizzes")
      .insert({ course_id: w.courseX.id, ...row })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };
  const question = async (quiz, row) => {
    const { data, error } = await w.admin
      .from("quiz_questions")
      .insert({ quiz_id: quiz, difficulty: "easy", ...row })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };

  beforeAll(async () => {
    w = await createWorld(local);
    [ownerX, studentA, studentB, outsider] = await Promise.all([
      w.signIn("owner-x"),
      w.signIn("student-a"),
      w.signIn("student-b"),
      w.signIn("outsider"),
    ]);

    quizId = await quizRow({ title: "Unit 1", status: "published" });
    q.mcq = await question(quizId, {
      question_text: "2 + 2 = ?",
      type: "mcq",
      options: ["3", "4", "5"],
      correct_answer: "4",
      order: 0,
    });
    q.arabic = await question(quizId, {
      question_text: "عاصمة السعودية؟",
      type: "short_answer",
      correct_answer: "الرياض",
      order: 1,
    });
    q.english = await question(quizId, {
      question_text: "Language?",
      type: "short_answer",
      correct_answer: "Python",
      order: 2,
    });
    q.wrong = await question(quizId, {
      question_text: "Colour?",
      type: "mcq",
      options: ["Red", "Blue"],
      correct_answer: "Blue",
      order: 3,
    });

    timedQuizId = await quizRow({
      title: "Timed",
      status: "published",
      duration_minutes: 10,
    });
    q.timed = await question(timedQuizId, {
      question_text: "a or b?",
      type: "mcq",
      options: ["a", "b"],
      correct_answer: "a",
    });

    draftQuizId = await quizRow({ title: "Draft" });
    await question(draftQuizId, {
      question_text: "Hidden",
      type: "mcq",
      options: ["a", "b"],
      correct_answer: "a",
    });
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("a student can't read questions or answers directly", async () => {
    const { data } = await studentA
      .from("quiz_questions")
      .select("id, correct_answer")
      .eq("quiz_id", quizId);
    expect(data ?? []).toEqual([]);
  });

  it("the course list shows published quizzes only, with question counts", async () => {
    const { data, error } = await studentA.rpc(
      "list_course_quizzes_for_student",
      { p_course_id: w.courseX.id },
    );
    expect(error).toBeNull();
    expect(data.map((x) => [x.title, x.question_count])).toEqual([
      ["Unit 1", 4],
      ["Timed", 1],
    ]);
  });

  it("starting twice resumes the same attempt, and its questions carry no answers", async () => {
    const first = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    const again = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    expect(first.error).toBeNull();
    expect(again.data).toBe(first.data);

    const { data } = await studentA.rpc("get_quiz_for_student", {
      p_quiz_id: quizId,
    });
    expect(data.open_attempt.id).toBe(first.data);
    expect(data.open_attempt.questions).toHaveLength(4);
    const text = JSON.stringify(data);
    expect(text).not.toContain("correct_answer");
    expect(text).not.toContain("الرياض");
    expect(text).not.toContain("Python");
  });

  it("a student can't write an attempt or a score themselves", async () => {
    const { error } = await studentA.from("quiz_attempts").insert({
      quiz_id: quizId,
      student_id: w.users["student-a"].id,
      score: 100,
      submitted_at: new Date().toISOString(),
    });
    expect(error).not.toBeNull();

    const { data: changed } = await studentA
      .from("quiz_attempts")
      .update({ score: 100 })
      .eq("quiz_id", quizId)
      .select("id");
    expect(changed ?? []).toEqual([]);
  });

  it("the server grades: exact MCQ, forgiving short answers (case, spaces, Arabic diacritics)", async () => {
    const { data: attemptId } = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    const { data, error } = await studentA.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptId,
      p_answers: {
        [q.mcq]: "4",
        [q.arabic]: "  الرِّياض ",
        [q.english]: "  PYTHON ",
        [q.wrong]: "Red",
      },
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ correct: 3, total: 4 });
    expect(Number(data.score)).toBe(75);

    const { data: row } = await studentA
      .from("quiz_attempts")
      .select("score, answers")
      .eq("id", attemptId)
      .single();
    expect(Number(row.score)).toBe(75);
    expect(row.answers.find((a) => a.question_id === q.wrong)).toMatchObject({
      answer: "Red",
      correct_answer: "Blue",
      is_correct: false,
    });

    const twice = await studentA.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptId,
      p_answers: {},
    });
    expect(twice.error?.code).toBe("SQ002");
  });

  it("other people can't take, see or submit a student's quiz", async () => {
    const { data: attempts } = await studentB
      .from("quiz_attempts")
      .select("id");
    expect(attempts).toEqual([]);

    const { data: aOpen } = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    const stolen = await studentB.rpc("submit_quiz_attempt", {
      p_attempt_id: aOpen,
      p_answers: { [q.mcq]: "4" },
    });
    expect(stolen.error?.code).toBe("P0002");

    const fromOutsider = await outsider.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    expect(fromOutsider.error?.code).toBe("P0002");

    const draft = await studentA.rpc("start_quiz_attempt", {
      p_quiz_id: draftQuizId,
    });
    expect(draft.error?.code).toBe("P0002");
  });

  it("a late submission on a timed quiz is refused, within the grace it counts", async () => {
    const { data: late } = await studentB.rpc("start_quiz_attempt", {
      p_quiz_id: timedQuizId,
    });
    await w.admin
      .from("quiz_attempts")
      .update({ started_at: new Date(Date.now() - 13 * 60_000).toISOString() })
      .eq("id", late);
    const refused = await studentB.rpc("submit_quiz_attempt", {
      p_attempt_id: late,
      p_answers: { [q.timed]: "a" },
    });
    expect(refused.error?.code).toBe("SQ001");

    // Starting again drops the expired attempt and opens a fresh one.
    const { data: fresh } = await studentB.rpc("start_quiz_attempt", {
      p_quiz_id: timedQuizId,
    });
    expect(fresh).not.toBe(late);
    await w.admin
      .from("quiz_attempts")
      .update({ started_at: new Date(Date.now() - 11 * 60_000).toISOString() })
      .eq("id", fresh);
    const inGrace = await studentB.rpc("submit_quiz_attempt", {
      p_attempt_id: fresh,
      p_answers: { [q.timed]: "a" },
    });
    expect(inGrace.error).toBeNull();
    expect(Number(inGrace.data.score)).toBe(100);
  });

  it("the course owner still edits questions and sees every attempt", async () => {
    const { data: questions } = await ownerX
      .from("quiz_questions")
      .select("id, correct_answer")
      .eq("quiz_id", quizId);
    expect(questions).toHaveLength(4);

    const { data: attempts } = await ownerX
      .from("quiz_attempts")
      .select("id, score")
      .eq("quiz_id", quizId)
      .not("submitted_at", "is", null);
    expect(attempts).toHaveLength(1);
  });
});
