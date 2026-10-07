import { createClient } from "@supabase/supabase-js";

/**
 * Fixture world for integration tests against the LOCAL stack. Everything is created with
 * unique e-mails / slugs and removed in teardown (deleting the auth users cascades through
 * profiles -> academies -> courses -> materials -> chunks).
 */

const DIMS = 2048;
const opts = { auth: { autoRefreshToken: false, persistSession: false } };

/** A unit vector pointing at axis `i` (pgvector literal). Cosine(i, i) = 1, cosine(i, j) = 0. */
export function axis(i) {
  const v = new Array(DIMS).fill(0);
  v[i] = 1;
  return `[${v.join(",")}]`;
}

export async function createWorld(local) {
  const admin = createClient(local.url, local.serviceRoleKey, opts);
  const tag = Math.random().toString(36).slice(2, 8);
  const password = `Test-${tag}-pass!`;
  const users = {};

  async function user(name) {
    const email = `${name}-${tag}@rag.test`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    users[name] = { id: data.user.id, email };
    return data.user.id;
  }

  async function insert(table, row) {
    const { data, error } = await admin
      .from(table)
      .insert(row)
      .select()
      .single();
    if (error) throw new Error(`${table}: ${error.message}`);
    return data;
  }

  const ownerX = await user("owner-x");
  const ownerY = await user("owner-y");
  const studentA = await user("student-a");
  const studentB = await user("student-b");
  await user("outsider");

  const academyX = await insert("academies", {
    instructor_id: ownerX,
    name: `Academy X ${tag}`,
    visibility: true,
  });
  const academyY = await insert("academies", {
    instructor_id: ownerY,
    name: `Academy Y ${tag}`,
    visibility: true,
  });
  const courseX = await insert("courses", {
    academy_id: academyX.id,
    instructor_id: ownerX,
    title: "Course X",
    status: "published",
  });
  const courseY = await insert("courses", {
    academy_id: academyY.id,
    instructor_id: ownerY,
    title: "Course Y",
    status: "published",
  });

  const material = (course) =>
    insert("course_materials", {
      course_id: course.id,
      type: "pdf",
      file_url: `${course.id}/fixture.pdf`,
      title: `${course.title} notes`,
      ai_status: "ready",
      ai_active_hash: "h1",
    });
  const materialX = await material(courseX);
  const materialY = await material(courseY);

  await insert("enrollments", { student_id: studentA, course_id: courseX.id });
  await insert("enrollments", { student_id: studentB, course_id: courseX.id });

  async function chunk(
    course,
    academy,
    mat,
    { index, content, hash = "h1", axisIndex },
  ) {
    return insert("course_chunks", {
      course_id: course.id,
      academy_id: academy.id,
      material_id: mat.id,
      file_hash: hash,
      chunk_index: index,
      content,
      embedding_text: content,
      search_text: content.toLowerCase(),
      embedding: axis(axisIndex),
      embedding_model: "test-axis",
      page_start: index + 1,
      page_end: index + 1,
      heading_path: ["Fixture"],
      token_count: 10,
      language: "en",
    });
  }

  await chunk(courseX, academyX, materialX, {
    index: 0,
    content: "mitochondria produce atp course x secret",
    axisIndex: 0,
  });
  await chunk(courseX, academyX, materialX, {
    index: 1,
    content: "ribosomes build proteins course x",
    axisIndex: 1,
  });
  await chunk(courseY, academyY, materialY, {
    index: 0,
    content: "mitochondria produce atp course y secret",
    axisIndex: 0,
  });

  async function signIn(name) {
    const client = createClient(local.url, local.anonKey, opts);
    const { error } = await client.auth.signInWithPassword({
      email: users[name].email,
      password,
    });
    if (error) throw error;
    return client;
  }

  async function teardown() {
    for (const u of Object.values(users))
      await admin.auth.admin.deleteUser(u.id);
  }

  return {
    admin,
    users,
    academyX,
    academyY,
    courseX,
    courseY,
    materialX,
    materialY,
    chunk,
    signIn,
    teardown,
  };
}

/** match_course_chunks as a given client. */
export function match(
  client,
  courseId,
  {
    embedding = axis(0),
    text = "mitochondria atp",
    k = 8,
    materialIds = null,
  } = {},
) {
  return client.rpc("match_course_chunks", {
    p_course_id: courseId,
    p_query_embedding: embedding,
    p_query_text: text,
    p_match_count: k,
    p_material_ids: materialIds,
  });
}
