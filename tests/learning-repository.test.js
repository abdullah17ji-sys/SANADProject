import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {};
function reset() {
  state.user = { id: "me" };
  state.calls = [];
  state.results = {};
}

function builder(table) {
  let op = "select";
  const api = {};
  const chain = (name) => (...args) => {
    state.calls.push({ table, op, name, args });
    return api;
  };
  for (const m of ["select", "eq", "order", "limit", "ilike", "single", "maybeSingle"]) api[m] = chain(m);
  for (const m of ["insert", "update", "delete"]) {
    api[m] = (...args) => {
      op = m;
      state.calls.push({ table, op, name: m, args });
      return api;
    };
  }
  api.then = (resolve) => {
    const r = state.results[`${table}.${op}`];
    resolve(typeof r === "function" ? r() : r ?? { data: [], error: null });
  };
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user }, error: state.user ? null : { message: "no" } }) },
    from: (t) => builder(t),
    storage: {
      from: () => ({
        createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: "https://signed/" + p })) }),
      }),
    },
  }),
}));

import {
  escapeLike,
  enrollBlockReason,
  listCatalog,
  getCourseForStudent,
  enroll,
  leave,
} from "@/repositories/learning-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const base = {
  id: COURSE,
  title: "Algebra",
  description: null,
  category: null,
  price: 0,
  status: "published",
  instructor_id: "someone",
  academies: { id: "a", name: "A", visibility: true, maintenance_mode: false },
  course_materials: [{ id: "m1", title: "Notes", type: "pdf", file_url: `${COURSE}/x.pdf`, order: 0, size_bytes: 10 }],
};

beforeEach(reset);

describe("helpers", () => {
  it("escapes LIKE wildcards in searches", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });

  it.each([
    [{ isOwner: true }, "owner"],
    [{ status: "draft", academy: { visible: true } }, "unavailable"],
    [{ status: "published", academy: { visible: false } }, "unavailable"],
    [{ status: "published", academy: { visible: true, maintenance: true }, price: 0 }, "maintenance"],
    [{ status: "published", academy: { visible: true, maintenance: false }, price: 50 }, "paid"],
    [{ status: "published", academy: { visible: true, maintenance: false }, price: 0 }, null],
    [null, "not_found"],
  ])("block reason for %j is %s", (course, reason) => {
    expect(enrollBlockReason(course)).toBe(reason);
  });
});

describe("catalog", () => {
  it("lists only published courses of visible academies and marks enrollments", async () => {
    state.results["courses.select"] = { data: [{ ...base }], error: null };
    state.results["enrollments.select"] = { data: [{ course_id: COURSE }], error: null };
    const list = await listCatalog("  alg  ");
    const eqs = state.calls.filter((c) => c.table === "courses" && c.name === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["status", "published"]);
    expect(eqs).toContainEqual(["academies.visibility", true]);
    expect(state.calls.find((c) => c.name === "ilike").args).toEqual(["title", "%alg%"]);
    expect(list[0]).toMatchObject({ id: COURSE, isEnrolled: true, isOwner: false });
  });
});

describe("course page", () => {
  it("hides materials from a student who hasn't joined, even if rows came back", async () => {
    state.results["courses.select"] = { data: { ...base }, error: null };
    state.results["enrollments.select"] = { data: null, error: null };
    const c = await getCourseForStudent(COURSE);
    expect(c.materials).toEqual([]);
    expect(c.blockReason).toBe(null);
  });

  it("shows materials with signed links once enrolled", async () => {
    state.results["courses.select"] = { data: { ...base }, error: null };
    state.results["enrollments.select"] = { data: { id: "e", enrolled_at: "2026-09-23" }, error: null };
    const c = await getCourseForStudent(COURSE);
    expect(c.isEnrolled).toBe(true);
    expect(c.materials[0].url).toBe(`https://signed/${COURSE}/x.pdf`);
  });

  it("returns null when RLS hides the course (draft / hidden academy)", async () => {
    state.results["courses.select"] = { data: null, error: null };
    expect(await getCourseForStudent(COURSE)).toBe(null);
  });
});

describe("enroll / leave", () => {
  it("enrolls only the caller, never a student id from the client", async () => {
    state.results["enrollments.insert"] = { data: null, error: null };
    expect(await enroll(COURSE)).toEqual({ ok: true });
    const insert = state.calls.find((c) => c.name === "insert");
    expect(insert.args[0]).toEqual({ student_id: "me", course_id: COURSE });
  });

  it("treats a double click (duplicate) as success", async () => {
    state.results["enrollments.insert"] = { data: null, error: { code: "23505" } };
    expect(await enroll(COURSE)).toEqual({ ok: true });
  });

  it("explains an RLS refusal for a paid course", async () => {
    state.results["enrollments.insert"] = { data: null, error: { code: "42501" } };
    state.results["courses.select"] = { data: { ...base, price: 100 }, error: null };
    state.results["enrollments.select"] = { data: null, error: null };
    expect(await enroll(COURSE)).toEqual({ ok: false, reason: "paid" });
  });

  it("leaving deletes only the caller's own enrollment", async () => {
    state.results["enrollments.delete"] = { data: [{ id: "e" }], error: null };
    expect(await leave(COURSE)).toEqual({ ok: true });
    const eqs = state.calls.filter((c) => c.name === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["student_id", "me"]);
  });

  it("reports when there was nothing to leave", async () => {
    state.results["enrollments.delete"] = { data: [], error: null };
    expect(await leave(COURSE)).toEqual({ ok: false, reason: "not_enrolled" });
  });

  it("refuses when signed out", async () => {
    state.user = null;
    expect(await enroll(COURSE)).toEqual({ ok: false, reason: "unauthenticated" });
    expect(await leave(COURSE)).toEqual({ ok: false, reason: "unauthenticated" });
  });
});
