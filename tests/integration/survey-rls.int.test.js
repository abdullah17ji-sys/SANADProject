import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Course survey, against the real local Postgres with real JWTs: students
 * answer once after finishing the course, instructors only ever see combined
 * results, and nothing until there are 5 responses.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("course survey RLS", () => {
  let w;
  let ownerX;
  let ownerY;
  let studentA;
  let studentB;
  let outsider;
  let surveyId;
  const q = {};
  const extra = [];

  const finish = (client) =>
    client.rpc("set_material_completion", {
      p_material_id: w.materialX.id,
      p_completed: true,
    });
  const submit = (client, answers) =>
    client.rpc("submit_course_survey", {
      p_course_id: w.courseX.id,
      p_answers: answers,
    });
  const full = (rating, choice, text) => ({
    [q.rating]: rating,
    [q.choice]: choice,
    ...(text ? { [q.text]: text } : {}),
  });

  beforeAll(async () => {
    w = await createWorld(local);
    [ownerX, ownerY, studentA, studentB, outsider] = await Promise.all([
      w.signIn("owner-x"),
      w.signIn("owner-y"),
      w.signIn("student-a"),
      w.signIn("student-b"),
      w.signIn("outsider"),
    ]);
  });
  afterAll(async () => {
    for (const id of extra) await w?.admin.auth.admin.deleteUser(id);
    await w?.teardown();
  });

  it("the owner builds a draft survey that students can't see yet", async () => {
    const { data, error } = await ownerX
      .from("surveys")
      .insert({ course_id: w.courseX.id })
      .select("id, status")
      .single();
    expect(error).toBeNull();
    expect(data.status).toBe("draft");
    surveyId = data.id;

    const add = async (row) => {
      const res = await ownerX
        .from("survey_questions")
        .insert({ survey_id: surveyId, ...row })
        .select("id")
        .single();
      expect(res.error).toBeNull();
      return res.data.id;
    };
    q.rating = await add({ text: "Rate the course", type: "rating", order: 0 });
    q.choice = await add({
      text: "Best part?",
      type: "multiple_choice",
      options: ["Videos", "Quizzes"],
      order: 1,
    });
    q.text = await add({ text: "Comments", type: "open_text", order: 2 });

    const bad = await ownerX.from("survey_questions").insert({
      survey_id: surveyId,
      text: "One option",
      type: "multiple_choice",
      options: ["only"],
    });
    expect(bad.error).not.toBeNull();

    const { data: hidden } = await studentA.from("surveys").select("id");
    expect(hidden).toEqual([]);
  });

  it("another instructor can't touch or read it", async () => {
    const { data } = await ownerY
      .from("survey_questions")
      .update({ text: "hacked" })
      .eq("survey_id", surveyId)
      .select("id");
    expect(data ?? []).toEqual([]);
    const results = await ownerY.rpc("get_survey_results", {
      p_course_id: w.courseX.id,
    });
    expect(results.error?.code).toBe("P0002");
  });

  it("once published, a student must finish the course before answering", async () => {
    await ownerX
      .from("surveys")
      .update({ status: "published" })
      .eq("id", surveyId);

    const early = await submit(studentA, full(5, "Videos"));
    expect(early.error?.code).toBe("SV002");

    await finish(studentA);
    const bad = await submit(studentA, full(9, "Videos"));
    expect(bad.error?.code).toBe("SV004");

    const ok = await submit(studentA, full(5, "Videos", "  great course "));
    expect(ok.error).toBeNull();

    const again = await submit(studentA, full(1, "Quizzes"));
    expect(again.error?.code).toBe("SV003");
  });

  it("a student can't write, edit or delete responses directly", async () => {
    const { data: enrollment } = await studentB
      .from("enrollments")
      .select("id")
      .eq("course_id", w.courseX.id)
      .single();
    const direct = await studentB.from("survey_responses").insert({
      survey_id: surveyId,
      enrollment_id: enrollment.id,
    });
    expect(direct.error).not.toBeNull();

    const { data: edited } = await studentA
      .from("survey_responses")
      .update({ answers: [] })
      .eq("survey_id", surveyId)
      .select("id");
    expect(edited ?? []).toEqual([]);
    const { data: own } = await studentA.from("survey_responses").select("id");
    expect(own).toHaveLength(1);
  });

  it("outsiders can't answer", async () => {
    const res = await submit(outsider, full(5, "Videos"));
    expect(res.error?.code).toBe("42501");
  });

  it("questions are locked once there is a response", async () => {
    const add = await ownerX
      .from("survey_questions")
      .insert({ survey_id: surveyId, text: "Late", type: "open_text" });
    expect(add.error?.code).toBe("SV001");
    const del = await ownerX.from("survey_questions").delete().eq("id", q.text);
    expect(del.error?.code).toBe("SV001");
  });

  it("the owner sees only the count below 5 responses, never raw answers", async () => {
    const { data: raw } = await ownerX.from("survey_responses").select("id");
    expect(raw ?? []).toEqual([]);

    const { data } = await ownerX.rpc("get_survey_results", {
      p_course_id: w.courseX.id,
    });
    expect(data).toMatchObject({ response_count: 1, questions: null });
  });

  it("from 5 responses the owner sees averages and distributions", async () => {
    await finish(studentB);
    expect((await submit(studentB, full(4, "Quizzes"))).error).toBeNull();

    // Three more students who finished the course.
    for (const [rating, choice] of [
      [4, "Videos"],
      [2, "Videos"],
      [3, "Quizzes"],
    ]) {
      const email = `survey-${Math.random().toString(36).slice(2, 8)}@rag.test`;
      const { data: created } = await w.admin.auth.admin.createUser({
        email,
        password: "Survey-pass-123!",
        email_confirm: true,
      });
      extra.push(created.user.id);
      await w.admin
        .from("enrollments")
        .insert({ student_id: created.user.id, course_id: w.courseX.id });
      const { createClient } = await import("@supabase/supabase-js");
      const client = createClient(local.url, local.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await client.auth.signInWithPassword({
        email,
        password: "Survey-pass-123!",
      });
      await finish(client);
      expect((await submit(client, full(rating, choice))).error).toBeNull();
    }

    const { data } = await ownerX.rpc("get_survey_results", {
      p_course_id: w.courseX.id,
    });
    expect(data.response_count).toBe(5);
    const [rating, choice, text] = data.questions;
    expect(Number(rating.average)).toBe(3.6);
    expect(rating.distribution).toEqual([0, 1, 1, 2, 1]);
    expect(choice.counts).toEqual([3, 2]);
    expect(text.texts).toEqual(["great course"]);
    expect(JSON.stringify(data)).not.toContain(w.users["student-a"].id);
  });
});
