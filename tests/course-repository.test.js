import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * A tiny fake of the Supabase query builder: records every call so tests can
 * assert WHAT was asked (e.g. always scoped to instructor_id), and returns
 * canned results. It does not re-implement RLS; the RLS rules themselves are
 * covered by coursesCrudTestCases.md (run against the real database).
 */
const state = {};
function reset() {
  state.user = { id: "me" };
  state.calls = [];
  state.results = {}; // key: "table.op" -> { data, error }
  state.removed = [];
}

function builder(table) {
  let op = "select";
  const api = {};
  const chain =
    (name) =>
    (...args) => {
      state.calls.push({ table, op, name, args });
      return api;
    };
  for (const m of ["select", "eq", "order", "limit", "single", "maybeSingle"])
    api[m] = chain(m);
  for (const m of ["insert", "update", "delete"]) {
    api[m] = (...args) => {
      op = m;
      state.calls.push({ table, op, name: m, args });
      return api;
    };
  }
  api.then = (resolve) =>
    resolve(state.results[`${table}.${op}`] ?? { data: [], error: null });
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.user },
        error: state.user ? null : { message: "no" },
      }),
    },
    from: (t) => builder(t),
    storage: {
      from: () => ({
        remove: async (paths) => {
          state.removed.push(...paths);
          return { data: null, error: null };
        },
        createSignedUrls: async (paths) => ({
          data: paths.map((p) => ({
            path: p,
            signedUrl: "https://signed/" + p,
          })),
        }),
      }),
    },
  }),
}));

import {
  listOwnCourses,
  createCourse,
  deleteCourse,
  setCourseStatus,
  addMaterial,
  replaceMaterial,
  reorderMaterials,
} from "@/repositories/course-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const eqs = (table) =>
  state.calls
    .filter((c) => c.table === table && c.name === "eq")
    .map((c) => c.args);

beforeEach(reset);

describe("scoping", () => {
  it("lists only the caller's courses, not other academies' public ones (CRS-017)", async () => {
    await listOwnCourses();
    expect(eqs("courses")).toContainEqual(["instructor_id", "me"]);
  });

  it("returns nothing when signed out", async () => {
    state.user = null;
    expect(await listOwnCourses()).toEqual([]);
    expect(
      await createCourse({ academyId: "a", title: "t", price: 0 }),
    ).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("always creates courses as a draft owned by the caller", async () => {
    state.results["courses.insert"] = { data: { id: COURSE }, error: null };
    await createCourse({
      academyId: "a",
      title: "t",
      description: null,
      category: null,
      price: 0,
    });
    const insert = state.calls.find((c) => c.name === "insert");
    expect(insert.args[0]).toMatchObject({
      instructor_id: "me",
      status: "draft",
    });
  });

  it("maps an RLS rejection to 'forbidden' (e.g. someone else's academy, D-1)", async () => {
    state.results["courses.insert"] = { data: null, error: { code: "42501" } };
    expect(
      await createCourse({ academyId: "a", title: "t", price: 0 }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("delete vs archive (D-7)", () => {
  it("refuses to delete a course that has students, and removes no files", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "published",
        enrollments: [{ count: 3 }],
        course_materials: [{ file_url: `${COURSE}/a.pdf` }],
      },
      error: null,
    };
    expect(await deleteCourse(COURSE)).toEqual({
      ok: false,
      reason: "has_students",
    });
    expect(state.calls.some((c) => c.name === "delete")).toBe(false);
    expect(state.removed).toEqual([]);
  });

  it("deletes an empty course and cleans up its Storage files (CRS-033)", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "draft",
        enrollments: [{ count: 0 }],
        course_materials: [{ file_url: `${COURSE}/a.pdf` }],
      },
      error: null,
    };
    state.results["courses.delete"] = { data: [{ id: COURSE }], error: null };
    expect(await deleteCourse(COURSE)).toEqual({ ok: true });
    expect(state.removed).toEqual([`${COURSE}/a.pdf`]);
  });

  it("treats a 0-row delete (policy refused) as has_students", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "draft",
        enrollments: [{ count: 0 }],
        course_materials: [],
      },
      error: null,
    };
    state.results["courses.delete"] = { data: [], error: null };
    expect(await deleteCourse(COURSE)).toEqual({
      ok: false,
      reason: "has_students",
    });
  });

  it("won't take a course with students back to draft", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "published",
        enrollments: [{ count: 1 }],
        course_materials: [],
      },
      error: null,
    };
    expect(await setCourseStatus(COURSE, "draft")).toEqual({
      ok: false,
      reason: "has_students",
    });
  });

  it("rejects transitions that aren't allowed", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "draft",
        enrollments: [{ count: 0 }],
        course_materials: [],
      },
      error: null,
    };
    expect(await setCourseStatus(COURSE, "archived")).toEqual({
      ok: false,
      reason: "invalid_transition",
    });
  });
});

describe("materials", () => {
  it("refuses to record a file path outside the course folder", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    expect(
      await addMaterial({
        courseId: COURSE,
        path: `${other}/x.pdf`,
        title: "x",
        type: "pdf",
      }),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(state.calls.some((c) => c.name === "insert")).toBe(false);
  });

  it("appends new materials after the last one (CRS-050)", async () => {
    state.results["course_materials.select"] = {
      data: [{ order: 4 }],
      error: null,
    };
    state.results["course_materials.insert"] = {
      data: { id: "m" },
      error: null,
    };
    await addMaterial({
      courseId: COURSE,
      path: `${COURSE}/abc.pdf`,
      title: "x",
      type: "pdf",
    });
    const insert = state.calls.find((c) => c.name === "insert");
    expect(insert.args[0]).toMatchObject({ order: 5, course_id: COURSE });
  });

  it("rejects a reorder that doesn't match the course's materials", async () => {
    state.results["courses.select"] = {
      data: {
        id: COURSE,
        status: "draft",
        enrollments: [{ count: 0 }],
        course_materials: [],
      },
      error: null,
    };
    state.results["course_materials.select"] = {
      data: [{ id: "a" }, { id: "b" }],
      error: null,
    };
    expect(await reorderMaterials(COURSE, ["a", "c"])).toEqual({
      ok: false,
      reason: "stale",
    });
    expect(await reorderMaterials(COURSE, ["a", "a"])).toEqual({
      ok: false,
      reason: "stale",
    });
    expect(await reorderMaterials(COURSE, ["b", "a"])).toEqual({ ok: true });
  });
});

describe("replace material (FR10)", () => {
  const OLD = `${COURSE}/old.pdf`;
  const NEW = `${COURSE}/11111111-aaaa.pptx`;

  it("points the row at the new file, clears stale AI text, and removes the old file", async () => {
    state.results["course_materials.select"] = {
      data: { id: "m", file_url: OLD, course_id: COURSE },
      error: null,
    };
    state.results["course_materials.update"] = {
      data: [{ id: "m" }],
      error: null,
    };
    expect(
      await replaceMaterial({
        materialId: "m",
        path: NEW,
        type: "presentation",
        sizeBytes: 5,
        mimeType: "application/vnd.ms-powerpoint",
      }),
    ).toEqual({
      ok: true,
      courseId: COURSE,
    });
    const update = state.calls.find((c) => c.name === "update");
    // Exact patch: identity, title and order must remain untouched.
    expect(update.args[0]).toEqual({
      file_url: NEW,
      type: "presentation",
      size_bytes: 5,
      mime_type: "application/vnd.ms-powerpoint",
      extracted_content: null,
      ai_status: "queued",
      ai_error: null,
    });
    expect(state.removed).toEqual([OLD]);
  });

  it("only finds materials of the caller's own courses", async () => {
    state.results["course_materials.select"] = { data: null, error: null };
    expect(
      await replaceMaterial({ materialId: "m", path: NEW, type: "pdf" }),
    ).toEqual({ ok: false, reason: "not_found" });
    const eqs = state.calls.filter((c) => c.name === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["courses.instructor_id", "me"]);
    expect(state.removed).toEqual([]);
  });

  it("refuses a new path outside that material's course folder", async () => {
    state.results["course_materials.select"] = {
      data: { id: "m", file_url: OLD, course_id: COURSE },
      error: null,
    };
    const other = "33333333-3333-4333-8333-333333333333/x.pdf";
    expect(
      await replaceMaterial({ materialId: "m", path: other, type: "pdf" }),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(state.calls.some((c) => c.name === "update")).toBe(false);
  });
});
