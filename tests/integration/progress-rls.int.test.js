import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Student material progress, against the real local Postgres with real JWTs:
 * students only READ their own progress, every write goes through
 * set_material_completion() (enrolled students only, percentage computed on
 * the server), and the course owner sees their students' progress.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

suite("material progress RLS", () => {
  let w;
  let ownerX;
  let ownerY;
  let studentA;
  let studentB;
  let outsider;

  const mark = (client, materialId, completed = true) =>
    client.rpc("set_material_completion", {
      p_material_id: materialId,
      p_completed: completed,
    });

  const percentOf = async (client, studentId) => {
    const { data } = await client
      .from("progress")
      .select("progress_percent")
      .eq("course_id", w.courseX.id)
      .eq("student_id", studentId)
      .maybeSingle();
    return data ? Number(data.progress_percent) : null;
  };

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
    await w?.teardown();
  });

  it("an enrolled student marks a material done and the server computes the percentage", async () => {
    const { data, error } = await mark(studentA, w.materialX.id);
    expect(error).toBeNull();
    expect(Number(data)).toBe(100); // course X has one material

    const again = await mark(studentA, w.materialX.id); // double click
    expect(Number(again.data)).toBe(100);
  });

  it("adding a material lowers everyone's percentage in that course", async () => {
    const { error } = await w.admin.from("course_materials").insert({
      course_id: w.courseX.id,
      type: "pdf",
      file_url: `${w.courseX.id}/second.pdf`,
      title: "Second",
    });
    expect(error).toBeNull();
    expect(await percentOf(studentA, w.users["student-a"].id)).toBe(50);
  });

  it("un-marking a material lowers the percentage", async () => {
    const { data } = await mark(studentA, w.materialX.id, false);
    expect(Number(data)).toBe(0);
    await mark(studentA, w.materialX.id, true);
  });

  it("a student cannot write their own percentage directly", async () => {
    const { data: updated } = await studentA
      .from("progress")
      .update({ progress_percent: 100 })
      .eq("course_id", w.courseX.id)
      .select("id");
    expect(updated ?? []).toEqual([]);
    expect(await percentOf(studentA, w.users["student-a"].id)).toBe(50);

    const { error } = await studentA.from("progress").insert({
      student_id: w.users["student-a"].id,
      course_id: w.courseY.id,
      progress_percent: 100,
    });
    expect(error).not.toBeNull();
  });

  it("nobody outside the course can record progress in it", async () => {
    const fromOutsider = await mark(outsider, w.materialX.id);
    expect(fromOutsider.error?.code).toBe("42501");

    const otherCourse = await mark(studentA, w.materialY.id);
    expect(otherCourse.error?.code).toBe("42501");

    const fromOwner = await mark(ownerX, w.materialX.id);
    expect(fromOwner.error?.code).toBe("42501");
  });

  it("a student sees only their own progress", async () => {
    expect(await percentOf(studentB, w.users["student-a"].id)).toBe(null);
  });

  it("the course owner sees their students' progress, another instructor doesn't", async () => {
    expect(await percentOf(ownerX, w.users["student-a"].id)).toBe(50);
    expect(await percentOf(ownerY, w.users["student-a"].id)).toBe(null);
  });
});
