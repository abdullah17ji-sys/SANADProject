import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { axis, createWorld, match } from "./helpers";

/**
 * NFR05 — the worst possible bug in the RAG system is one course's content reaching a
 * student of another course. These tests hit the real local Postgres with real JWTs:
 * the RLS policies and match_course_chunks are exercised exactly as in production.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;
const contents = (rows) => (rows ?? []).map((r) => r.content);

async function processingJob(w) {
  const { data, error } = await w.admin
    .from("material_ingestion_jobs")
    .insert({
      material_id: w.materialX.id,
      course_id: w.courseX.id,
      status: "processing",
      locked_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

suite("RAG cross-course isolation (FR72, NFR05)", () => {
  let w;
  let studentA;
  let outsider;
  let ownerY;

  beforeAll(async () => {
    w = await createWorld(local);
    [studentA, outsider, ownerY] = await Promise.all([
      w.signIn("student-a"),
      w.signIn("outsider"),
      w.signIn("owner-y"),
    ]);
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("an enrolled student retrieves their own course's chunks (vector + keyword)", async () => {
    const { data, error } = await match(studentA, w.courseX.id);
    expect(error).toBeNull();
    expect(contents(data)).toContain(
      "mitochondria produce atp course x secret",
    );
    expect(contents(data).join(" ")).not.toContain("course y");
  });

  it("student A enrolled in X gets NOTHING from course Y — not through the function…", async () => {
    const { data, error } = await match(studentA, w.courseY.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("…not by keyword-only or vector-only search…", async () => {
    expect(
      (await match(studentA, w.courseY.id, { embedding: null })).data,
    ).toEqual([]);
    expect((await match(studentA, w.courseY.id, { text: "" })).data).toEqual(
      [],
    );
  });

  it("…and not by reading the table directly", async () => {
    const all = await studentA
      .from("course_chunks")
      .select("course_id, content");
    expect(all.error).toBeNull();
    expect(new Set(all.data.map((r) => r.course_id))).toEqual(
      new Set([w.courseX.id]),
    );
    const y = await studentA
      .from("course_chunks")
      .select("id")
      .eq("course_id", w.courseY.id);
    expect(y.data).toEqual([]);
  });

  it("filtering by another course's material id inside your own course returns nothing", async () => {
    const { data } = await match(studentA, w.courseX.id, {
      materialIds: [w.materialY.id],
    });
    expect(data).toEqual([]);
  });

  it("a signed-in user with no enrollment sees no chunks at all", async () => {
    expect((await match(outsider, w.courseX.id)).data).toEqual([]);
    expect((await outsider.from("course_chunks").select("id")).data).toEqual(
      [],
    );
  });

  it("an instructor sees their own course, not another instructor's", async () => {
    expect(contents((await match(ownerY, w.courseY.id)).data)).toContain(
      "mitochondria produce atp course y secret",
    );
    expect((await match(ownerY, w.courseX.id)).data).toEqual([]);
  });

  it("client roles cannot write chunks or jobs", async () => {
    const insert = await studentA.from("course_chunks").insert({
      course_id: w.courseX.id,
      academy_id: w.academyX.id,
      material_id: w.materialX.id,
      file_hash: "evil",
      chunk_index: 99,
      content: "injected",
      embedding_text: "injected",
      search_text: "injected",
      embedding: axis(0),
      embedding_model: "x",
    });
    expect(insert.error).not.toBeNull();
    const job = await studentA
      .from("material_ingestion_jobs")
      .insert({ material_id: w.materialX.id, course_id: w.courseX.id });
    expect(job.error).not.toBeNull();
    const del = await ownerY
      .from("course_chunks")
      .delete()
      .eq("course_id", w.courseY.id)
      .select("id");
    expect(del.error).not.toBeNull();
  });

  it("client roles cannot call the worker-only functions", async () => {
    expect((await studentA.rpc("claim_ingestion_job")).error).not.toBeNull();
    expect(
      (
        await ownerY.rpc("activate_material_chunks", {
          p_job_id: w.materialY.id,
          p_file_hash: "x",
        })
      ).error,
    ).not.toBeNull();
  });

  it("anonymous visitors cannot call match_course_chunks", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(local.url, local.anonKey, {
      auth: { persistSession: false },
    });
    const { data, error } = await match(anon, w.courseX.id);
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
});

suite("RAG retrieval semantics", () => {
  let w;
  let studentA;

  beforeAll(async () => {
    w = await createWorld(local);
    studentA = await w.signIn("student-a");
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("fuses vector and keyword results with RRF: a chunk matching both ranks first", async () => {
    // vector points at the ribosome chunk (axis 1); keyword matches it too
    const { data } = await match(studentA, w.courseX.id, {
      embedding: axis(1),
      text: "ribosomes proteins",
    });
    expect(data[0].content).toBe("ribosomes build proteins course x");
    expect(data[0].vector_score).toBeCloseTo(1, 5);
    expect(data[0].text_score).toBeGreaterThan(0);
    expect(data[0].rrf_score).toBeCloseTo(2 / 61, 6);
  });

  it("keyword search ORs terms: one matching word is enough", async () => {
    const { data } = await match(studentA, w.courseX.id, {
      embedding: null,
      text: "proteins photosynthesis",
    });
    expect(contents(data)).toEqual(["ribosomes build proteins course x"]);
  });

  it("respects p_match_count", async () => {
    expect((await match(studentA, w.courseX.id, { k: 1 })).data).toHaveLength(
      1,
    );
  });

  it("returns citation metadata", async () => {
    const { data } = await match(studentA, w.courseX.id, { k: 1 });
    expect(data[0]).toMatchObject({
      material_id: w.materialX.id,
      material_title: "Course X notes",
      page_start: 1,
      page_end: 1,
      heading_path: ["Fixture"],
      language: "en",
    });
  });

  it("FR10 replace: a new version stays invisible until activated, then replaces the old one atomically", async () => {
    await w.chunk(w.courseX, w.academyX, w.materialX, {
      index: 0,
      content: "mitochondria version two",
      hash: "h2",
      axisIndex: 0,
    });

    // still processing: students keep getting the old version, never an empty result
    let rows = (await match(studentA, w.courseX.id)).data;
    expect(contents(rows)).toContain(
      "mitochondria produce atp course x secret",
    );
    expect(contents(rows)).not.toContain("mitochondria version two");

    const job = await processingJob(w);
    const { error } = await w.admin.rpc("activate_material_chunks", {
      p_job_id: job.id,
      p_file_hash: "h2",
    });
    expect(error).toBeNull();

    rows = (await match(studentA, w.courseX.id)).data;
    expect(contents(rows)).toEqual(["mitochondria version two"]);
    const leftovers = await w.admin
      .from("course_chunks")
      .select("id")
      .eq("material_id", w.materialX.id)
      .eq("file_hash", "h1");
    expect(leftovers.data).toEqual([]);
    const done = await w.admin
      .from("material_ingestion_jobs")
      .select("status, file_hash")
      .eq("id", job.id)
      .single();
    expect(done.data).toEqual({ status: "ready", file_hash: "h2" });
  });

  it("activation refuses a version with no chunks (would empty the knowledge base)", async () => {
    const job = await processingJob(w);
    const { error } = await w.admin.rpc("activate_material_chunks", {
      p_job_id: job.id,
      p_file_hash: "missing",
    });
    expect(error?.message).toContain("no chunks");
    expect((await match(studentA, w.courseX.id)).data.length).toBeGreaterThan(
      0,
    );
    await w.admin
      .from("material_ingestion_jobs")
      .update({ status: "cancelled" })
      .eq("id", job.id);
  });

  it("activation refuses a job that is no longer processing (stale worker cannot roll back)", async () => {
    const job = await processingJob(w);
    await w.admin
      .from("material_ingestion_jobs")
      .update({ status: "failed" })
      .eq("id", job.id);
    const { error } = await w.admin.rpc("activate_material_chunks", {
      p_job_id: job.id,
      p_file_hash: "h2",
    });
    expect(error?.message).toContain("not processing");
  });

  it("the worker claim fails a stale job that used all its attempts instead of retrying forever", async () => {
    const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: stale } = await w.admin
      .from("material_ingestion_jobs")
      .insert({
        material_id: w.materialY.id,
        course_id: w.courseY.id,
        status: "processing",
        attempts: 3,
        locked_at: old,
        last_error: "boom",
      })
      .select()
      .single();
    const { data: claimed, error } = await w.admin.rpc("claim_ingestion_job");
    expect(error).toBeNull();
    expect((claimed ?? []).map((j) => j.id)).not.toContain(stale.id);
    const job = await w.admin
      .from("material_ingestion_jobs")
      .select("status")
      .eq("id", stale.id)
      .single();
    expect(job.data.status).toBe("failed");
    const mat = await w.admin
      .from("course_materials")
      .select("ai_status, ai_error")
      .eq("id", w.materialY.id)
      .single();
    expect(mat.data).toEqual({ ai_status: "failed", ai_error: "boom" });
  });

  it("the worker claim takes a queued job and marks it processing", async () => {
    const { data: queued } = await w.admin
      .from("material_ingestion_jobs")
      .insert({ material_id: w.materialY.id, course_id: w.courseY.id })
      .select()
      .single();
    const { data: claimed } = await w.admin.rpc("claim_ingestion_job");
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({
      id: queued.id,
      status: "processing",
      attempts: 1,
    });
    expect((await w.admin.rpc("claim_ingestion_job")).data).toEqual([]); // one active job, already taken
    await w.admin
      .from("material_ingestion_jobs")
      .update({ status: "cancelled" })
      .eq("id", queued.id);
  });

  it("a chunk cannot claim a different course than its material's", async () => {
    const { error } = await w.admin.from("course_chunks").insert({
      course_id: w.courseY.id,
      academy_id: w.academyY.id,
      material_id: w.materialX.id,
      file_hash: "h9",
      chunk_index: 0,
      content: "x",
      embedding_text: "x",
      search_text: "x",
      embedding: axis(0),
      embedding_model: "x",
    });
    expect(error?.message).toContain("course_chunks_material_course_fkey");
  });

  it("switching AI off for a material hides its chunks", async () => {
    await w.admin
      .from("course_materials")
      .update({ ai_enabled: false })
      .eq("id", w.materialX.id);
    expect((await match(studentA, w.courseX.id)).data).toEqual([]);
    await w.admin
      .from("course_materials")
      .update({ ai_enabled: true })
      .eq("id", w.materialX.id);
  });

  it("FR07: chunks of an archived course are not retrievable", async () => {
    await w.admin
      .from("courses")
      .update({ status: "archived" })
      .eq("id", w.courseX.id);
    expect((await match(studentA, w.courseX.id)).data).toEqual([]);
    expect(
      (
        await studentA
          .from("course_chunks")
          .select("id")
          .eq("course_id", w.courseX.id)
      ).data,
    ).toEqual([]);
    const owner = await w.signIn("owner-x");
    expect(
      (
        await owner
          .from("course_chunks")
          .select("id")
          .eq("course_id", w.courseX.id)
      ).data.length,
    ).toBeGreaterThan(0);
    await w.admin
      .from("courses")
      .update({ status: "published" })
      .eq("id", w.courseX.id);
    expect((await match(studentA, w.courseX.id)).data.length).toBeGreaterThan(
      0,
    );
  });

  it("a student who leaves the course loses access immediately", async () => {
    const studentB = await w.signIn("student-b");
    expect((await match(studentB, w.courseX.id)).data.length).toBeGreaterThan(
      0,
    );
    await studentB
      .from("enrollments")
      .delete()
      .eq("course_id", w.courseX.id)
      .eq("student_id", w.users["student-b"].id);
    expect((await match(studentB, w.courseX.id)).data).toEqual([]);
  });

  it("FR11: deleting a material cascades its chunks", async () => {
    await w.admin.from("course_materials").delete().eq("id", w.materialX.id);
    const left = await w.admin
      .from("course_chunks")
      .select("id")
      .eq("material_id", w.materialX.id);
    expect(left.data).toEqual([]);
  });
});

suite("Chat history RLS (FR75, NFR05)", () => {
  let w;
  let studentA;
  let studentB;
  let ownerX;

  beforeAll(async () => {
    w = await createWorld(local);
    [studentA, studentB, ownerX] = await Promise.all([
      w.signIn("student-a"),
      w.signIn("student-b"),
      w.signIn("owner-x"),
    ]);
  });
  afterAll(async () => {
    await w?.teardown();
  });

  it("a student can start a session only in a course they are enrolled in", async () => {
    const mine = await studentA
      .from("chat_sessions")
      .insert({
        course_id: w.courseX.id,
        student_id: w.users["student-a"].id,
        title: "t",
      })
      .select("id")
      .single();
    expect(mine.error).toBeNull();
    const other = await studentA
      .from("chat_sessions")
      .insert({ course_id: w.courseY.id, student_id: w.users["student-a"].id });
    expect(other.error).not.toBeNull();
    const impersonate = await studentA
      .from("chat_sessions")
      .insert({ course_id: w.courseX.id, student_id: w.users["student-b"].id });
    expect(impersonate.error).not.toBeNull();
  });

  it("students cannot write messages (server only) and cannot read other students' chats; the instructor sees none", async () => {
    const { data: session } = await w.admin
      .from("chat_sessions")
      .insert({ course_id: w.courseX.id, student_id: w.users["student-a"].id })
      .select("id")
      .single();
    await w.admin
      .from("chat_messages")
      .insert({
        session_id: session.id,
        role: "user",
        content: "private question",
      });

    const write = await studentA
      .from("chat_messages")
      .insert({ session_id: session.id, role: "assistant", content: "fake" });
    expect(write.error).not.toBeNull();

    expect(
      (
        await studentA
          .from("chat_messages")
          .select("content")
          .eq("session_id", session.id)
      ).data,
    ).toEqual([{ content: "private question" }]);
    expect(
      (
        await studentB
          .from("chat_messages")
          .select("id")
          .eq("session_id", session.id)
      ).data,
    ).toEqual([]);
    expect(
      (await studentB.from("chat_sessions").select("id").eq("id", session.id))
        .data,
    ).toEqual([]);
    expect((await ownerX.from("chat_messages").select("id")).data).toEqual([]);
    expect((await ownerX.from("chat_sessions").select("id")).data).toEqual([]);
  });

  it("history disappears for a student who leaves the course", async () => {
    await studentA
      .from("enrollments")
      .delete()
      .eq("course_id", w.courseX.id)
      .eq("student_id", w.users["student-a"].id);
    expect((await studentA.from("chat_sessions").select("id")).data).toEqual(
      [],
    );
    expect((await studentA.from("chat_messages").select("id")).data).toEqual(
      [],
    );
  });
});
