import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {
  user: { id: "me" },
  academies: [],
  enrollments: [],
  filters: [],
};

function table(name) {
  const filters = {};
  const api = {
    select: () => api,
    eq: (col, val) => {
      filters[col] = val;
      state.filters.push({ table: name, col, val });
      return api;
    },
    order: async () => ({ data: rows(name, filters), error: null }),
    maybeSingle: async () => ({
      data: rows(name, filters)[0] ?? null,
      error: null,
    }),
  };
  return api;
}

function rows(name, filters) {
  const source = name === "academies" ? state.academies : state.enrollments;
  return source.filter((r) =>
    Object.entries(filters).every(([k, v]) => r[k] === v),
  );
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user }, error: null }),
    },
    from: (name) => table(name),
  }),
  getAuthenticatedUser: async () => state.user,
}));

import {
  getOwnedAcademies,
  isInstructor,
  isInstructorAccount,
  isStudent,
  ownsAcademy,
  resolveHomeDestination,
} from "@/repositories/academy-repository";

beforeEach(() => {
  state.user = { id: "me" };
  state.academies = [];
  state.enrollments = [];
  state.filters = [];
});

describe("instructor status is ownership, not a role column", () => {
  it("is false when the account owns no academy", async () => {
    expect(await isInstructor()).toBe(false);
  });

  it("is true as soon as the account owns one", async () => {
    state.academies = [{ id: "a1", instructor_id: "me", name: "My Academy" }];
    expect(await isInstructor()).toBe(true);
  });

  it("queries by instructor_id, never by profiles.role", async () => {
    await getOwnedAcademies();
    const cols = state.filters.map((f) => f.col);
    expect(cols).toContain("instructor_id");
    expect(cols).not.toContain("role");
  });

  it("ignores academies owned by someone else", async () => {
    state.academies = [
      { id: "a1", instructor_id: "someone-else", name: "Theirs" },
    ];
    expect(await isInstructor()).toBe(false);
  });
});

describe("isInstructorAccount (closes Explore / enrolling)", () => {
  it("is true for an academy owner or an instructor signup, false otherwise", async () => {
    expect(await isInstructorAccount()).toBe(false);
    state.user = { id: "me", user_metadata: { signup_intent: "instructor" } };
    expect(await isInstructorAccount()).toBe(true);
    state.user = { id: "me" };
    state.academies = [{ id: "a1", instructor_id: "me", name: "Mine" }];
    expect(await isInstructorAccount()).toBe(true);
  });

  it("is false when signed out", async () => {
    state.user = null;
    expect(await isInstructorAccount()).toBe(false);
  });
});

describe("one account can be both instructor and student", () => {
  it("reports both at once", async () => {
    state.academies = [{ id: "a1", instructor_id: "me" }];
    state.enrollments = [{ id: "e1", student_id: "me", course_id: "c1" }];

    expect(await isInstructor()).toBe(true);
    expect(await isStudent()).toBe(true);
  });
});

describe("ownsAcademy is scoped per academy", () => {
  it("allows the owner of that specific academy", async () => {
    state.academies = [{ id: "a1", instructor_id: "me" }];
    expect(await ownsAcademy("a1")).toBe(true);
  });

  it("denies an instructor acting on someone else's academy", async () => {
    // Owning academy a1 must NOT grant anything over a2.
    state.academies = [
      { id: "a1", instructor_id: "me" },
      { id: "a2", instructor_id: "other" },
    ];
    expect(await ownsAcademy("a2")).toBe(false);
  });

  it("denies a missing id", async () => {
    expect(await ownsAcademy(null)).toBe(false);
  });
});

describe("signed-out callers get nothing", () => {
  it("returns empty and false without a session", async () => {
    state.user = null;
    state.academies = [{ id: "a1", instructor_id: "me" }];

    expect(await getOwnedAcademies()).toEqual([]);
    expect(await isInstructor()).toBe(false);
    expect(await ownsAcademy("a1")).toBe(false);
  });
});

describe("resolveHomeDestination", () => {
  it("sends academy owners to the teaching workspace", async () => {
    state.academies = [{ id: "a1", instructor_id: "me" }];
    const { destination } = await resolveHomeDestination();
    expect(destination).toBe("/teach");
  });

  it("sends everyone else to the learning workspace", async () => {
    const { destination } = await resolveHomeDestination();
    expect(destination).toBe("/learn");
  });
});
