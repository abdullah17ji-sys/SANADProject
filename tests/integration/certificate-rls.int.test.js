import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createWorld } from "./helpers";

/**
 * Certificates, against the real local Postgres with real JWTs: the database
 * issues a certificate only when every criterion is met, nobody can list or
 * forge certificates, and public verification shows only the allowed fields.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("certificates RLS", () => {
  let w;
  let ownerX;
  let ownerY;
  let studentA;
  let studentB;
  let anon;
  let quizId;
  let questionId;
  let code;

  const status = (client) =>
    client.rpc("course_certificate_for_student", { p_course_id: w.courseX.id });
  const passQuiz = async (client, answer) => {
    const { data: attemptId } = await client.rpc("start_quiz_attempt", {
      p_quiz_id: quizId,
    });
    return client.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptId,
      p_answers: { [questionId]: answer },
    });
  };

  beforeAll(async () => {
    w = await createWorld(local);
    [ownerX, ownerY, studentA, studentB] = await Promise.all([
      w.signIn("owner-x"),
      w.signIn("owner-y"),
      w.signIn("student-a"),
      w.signIn("student-b"),
    ]);
    anon = createClient(local.url, local.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await w.admin
      .from("profiles")
      .update({ name: "Student A" })
      .eq("id", w.users["student-a"].id);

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
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("without a template the course has no certificate", async () => {
    const { data, error } = await status(studentA);
    expect(error).toBeNull();
    expect(data).toMatchObject({ enabled: false, certificate: null });
  });

  it("the owner sets criteria; another instructor can't", async () => {
    const { error } = await ownerX.from("certificate_templates").insert({
      course_id: w.courseX.id,
      require_material_completion: true,
      min_quiz_score: 70,
    });
    expect(error).toBeNull();

    const sneaky = await ownerY
      .from("certificate_templates")
      .update({ min_quiz_score: 0 })
      .eq("course_id", w.courseX.id)
      .select("id");
    expect(sneaky.data ?? []).toEqual([]);
  });

  it("nothing is issued until every criterion is met", async () => {
    let { data } = await status(studentA);
    expect(data.criteria.eligible).toBe(false);
    expect(data.certificate).toBeNull();

    await studentA.rpc("set_material_completion", {
      p_material_id: w.materialX.id,
      p_completed: true,
    });
    await passQuiz(studentA, "3"); // 0%
    ({ data } = await status(studentA));
    expect(data.criteria.materials.met).toBe(true);
    expect(data.criteria.quizzes.met).toBe(false);
    expect(data.certificate).toBeNull();

    await passQuiz(studentA, "4"); // 100% -> best attempt counts
    ({ data } = await status(studentA));
    expect(data.criteria.eligible).toBe(true);
    expect(data.certificate.status).toBe("valid");
    expect(data.certificate.code).toMatch(/^[A-Za-z0-9_-]{12}$/);
    code = data.certificate.code;

    const again = await status(studentA);
    expect(again.data.certificate.code).toBe(code);
  });

  it("nobody can forge, edit or list certificates", async () => {
    const forged = await studentB.from("certificates").insert({
      student_id: w.users["student-b"].id,
      course_id: w.courseX.id,
      academy_name: "x",
      instructor_name: "x",
    });
    expect(forged.error).not.toBeNull();

    const byOwner = await ownerX.from("certificates").insert({
      student_id: w.users["student-b"].id,
      course_id: w.courseX.id,
      academy_name: "x",
      instructor_name: "x",
    });
    expect(byOwner.error).not.toBeNull();

    const { data: edited } = await ownerX
      .from("certificates")
      .update({ student_name: "Fake" })
      .eq("course_id", w.courseX.id)
      .select("id");
    expect(edited ?? []).toEqual([]);

    const { data: listedAnon } = await anon.from("certificates").select("id");
    expect(listedAnon ?? []).toEqual([]);
    const { data: listedB } = await studentB.from("certificates").select("id");
    expect(listedB).toEqual([]);
    const { data: listedOwner } = await ownerX
      .from("certificates")
      .select("id");
    expect(listedOwner).toHaveLength(1);
  });

  it("anyone can verify by code and sees only the allowed fields", async () => {
    const { data, error } = await anon.rpc("verify_certificate", {
      p_code: code,
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      code,
      student_name: "Student A",
      course_title: "Course X",
      status: "valid",
    });
    expect(Object.keys(data).sort()).toEqual(
      [
        "academy_logo_path",
        "academy_name",
        "code",
        "course_title",
        "instructor_name",
        "issue_date",
        "signature_path",
        "status",
        "student_name",
      ].sort(),
    );
    const unknown = await anon.rpc("verify_certificate", {
      p_code: "AAAAAAAAAAAA",
    });
    expect(unknown.data).toBeNull();
  });

  it("only the owner revokes; verification then says revoked", async () => {
    const { data: rows } = await ownerX.from("certificates").select("id");
    const certId = rows[0].id;

    const byOther = await ownerY.rpc("set_certificate_status", {
      p_certificate_id: certId,
      p_status: "revoked",
    });
    expect(byOther.error?.code).toBe("P0002");
    const byStudent = await studentA.rpc("set_certificate_status", {
      p_certificate_id: certId,
      p_status: "revoked",
    });
    expect(byStudent.error?.code).toBe("P0002");

    const ok = await ownerX.rpc("set_certificate_status", {
      p_certificate_id: certId,
      p_status: "revoked",
    });
    expect(ok.error).toBeNull();
    const { data } = await anon.rpc("verify_certificate", { p_code: code });
    expect(data.status).toBe("revoked");

    // Revisiting the course doesn't hand out a fresh one.
    const again = await status(studentA);
    expect(again.data.certificate.status).toBe("revoked");
  });
});
