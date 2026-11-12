import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * FR03 / FR04 repository tests. Same approach as course-repository.test.js:
 * a tiny fake of the Supabase query builder that records every call and
 * returns canned results. It does not re-implement RLS; the RLS and constraint
 * rules are covered by academyTestCases.md (run against the real database).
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
      from: (bucket) => ({
        remove: async (paths) => {
          state.removed.push(...paths.map((p) => `${bucket}:${p}`));
          return { data: null, error: null };
        },
        getPublicUrl: (path) => ({
          data: { publicUrl: `https://cdn/${bucket}/${path}` },
        }),
      }),
    },
  }),
  getAuthenticatedUser: async () => state.user,
}));

import {
  getOwnAcademy,
  createAcademy,
  updateAcademy,
  setAcademyLogo,
  removeAcademyLogo,
  setAcademyCover,
  removeAcademyCover,
  discardLogoUpload,
} from "@/repositories/academy-repository";

const ACADEMY = "11111111-1111-4111-8111-111111111111";
const LOGO = `${ACADEMY}/new-logo.png`;
const OLD_LOGO = `${ACADEMY}/old-logo.jpg`;
const COVER = `${ACADEMY}/new-cover.jpg`;
const OLD_COVER = `${ACADEMY}/old-cover.jpg`;
const FIELDS = {
  name: "Al-Noor",
  description: "Quran and Arabic",
  slug: "al-noor",
  primaryColor: "#0f766e",
  visible: true,
  maintenance: false,
};

const calls = (table, name) =>
  state.calls.filter((c) => c.table === table && c.name === name);
const eqs = (table, op) =>
  state.calls
    .filter((c) => c.table === table && c.name === "eq" && (!op || c.op === op))
    .map((c) => c.args);
const updateBody = () => calls("academies", "update")[0]?.args[0];
const ownRow = (branding) => ({ data: { id: ACADEMY, branding }, error: null });

beforeEach(reset);

describe("getOwnAcademy (ACD-001, ACD-031)", () => {
  it("returns null when signed out, without querying", async () => {
    state.user = null;
    expect(await getOwnAcademy()).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("is scoped to the caller, never to a public academy", async () => {
    await getOwnAcademy();
    expect(eqs("academies")).toContainEqual(["instructor_id", "me"]);
  });

  it("returns null when the account owns no academy", async () => {
    state.results["academies.select"] = { data: null, error: null };
    expect(await getOwnAcademy()).toBeNull();
  });

  it("maps the row, including public logo and cover URLs built from the stored paths", async () => {
    state.results["academies.select"] = {
      data: {
        id: ACADEMY,
        name: "Al-Noor",
        description: null,
        url_slug: "al-noor",
        branding: {
          primary_color: "#0f766e",
          logo_path: LOGO,
          cover_path: COVER,
        },
        visibility: true,
        maintenance_mode: false,
        created_at: "2026-09-24T00:00:00Z",
      },
      error: null,
    };
    expect(await getOwnAcademy()).toEqual({
      id: ACADEMY,
      name: "Al-Noor",
      description: "",
      slug: "al-noor",
      primaryColor: "#0f766e",
      logoPath: LOGO,
      logoUrl: `https://cdn/academy-branding/${LOGO}`,
      coverPath: COVER,
      coverUrl: `https://cdn/academy-branding/${COVER}`,
      visible: true,
      maintenance: false,
      createdAt: "2026-09-24T00:00:00Z",
      tagline: "",
      contactEmail: "",
      contactPhone: "",
      supportUrl: "",
      socialTwitter: "",
      socialLinkedin: "",
      socialInstagram: "",
      socialYoutube: "",
      privacyPolicy: "",
      termsOfService: "",
    });
  });

  it("handles a legacy academy with no slug and no branding", async () => {
    state.results["academies.select"] = {
      data: {
        id: ACADEMY,
        name: "Old",
        url_slug: null,
        branding: null,
        visibility: false,
        maintenance_mode: false,
      },
      error: null,
    };
    const a = await getOwnAcademy();
    expect(a.slug).toBe("");
    expect(a.primaryColor).toBeNull();
    expect(a.logoUrl).toBeNull();
    expect(a.coverUrl).toBeNull();
  });
});

describe("createAcademy (FR03)", () => {
  it("refuses a signed-out caller (ACD-002)", async () => {
    state.user = null;
    expect(await createAcademy(FIELDS)).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(calls("academies", "insert")).toHaveLength(0);
  });

  it("inserts every field and owns the row by the SESSION user (ACD-003, ACD-009)", async () => {
    state.results["academies.insert"] = { data: { id: ACADEMY }, error: null };
    const result = await createAcademy({
      ...FIELDS,
      instructorId: "someone-else",
    });
    expect(result).toEqual({ ok: true, id: ACADEMY });
    expect(calls("academies", "insert")[0].args[0]).toEqual({
      instructor_id: "me",
      name: "Al-Noor",
      description: "Quran and Arabic",
      url_slug: "al-noor",
      branding: { primary_color: "#0f766e" },
      visibility: true,
      maintenance_mode: false,
    });
  });

  it("stores no branding object when no color was chosen", async () => {
    state.results["academies.insert"] = { data: { id: ACADEMY }, error: null };
    await createAcademy({ ...FIELDS, primaryColor: null });
    expect(calls("academies", "insert")[0].args[0].branding).toBeNull();
  });

  it("reports a taken URL as slug_taken (ACD-015)", async () => {
    state.results["academies.insert"] = {
      data: null,
      error: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "academies_url_slug_key"',
      },
    };
    expect(await createAcademy(FIELDS)).toEqual({
      ok: false,
      reason: "slug_taken",
    });
  });

  it("reports a second academy as already_exists (ACD-005)", async () => {
    state.results["academies.insert"] = {
      data: null,
      error: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "academies_instructor_id_key"',
      },
    };
    expect(await createAcademy(FIELDS)).toEqual({
      ok: false,
      reason: "already_exists",
    });
  });

  it("maps RLS and CHECK failures", async () => {
    state.results["academies.insert"] = {
      data: null,
      error: { code: "42501" },
    };
    expect(await createAcademy(FIELDS)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    state.results["academies.insert"] = {
      data: null,
      error: { code: "23514" },
    };
    expect(await createAcademy(FIELDS)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});

describe("updateAcademy (FR04)", () => {
  it("refuses a signed-out caller", async () => {
    state.user = null;
    expect(await updateAcademy({ academyId: ACADEMY, ...FIELDS })).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
  });

  it("is scoped to this academy AND this owner (ACD-031)", async () => {
    state.results["academies.select"] = ownRow(null);
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    await updateAcademy({ academyId: ACADEMY, ...FIELDS });
    expect(eqs("academies", "update")).toEqual([
      ["id", ACADEMY],
      ["instructor_id", "me"],
    ]);
    expect(eqs("academies", "select")).toContainEqual(["instructor_id", "me"]);
  });

  it("returns not_found for someone else's academy, without updating (ACD-032)", async () => {
    state.results["academies.select"] = { data: null, error: null };
    expect(await updateAcademy({ academyId: ACADEMY, ...FIELDS })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(calls("academies", "update")).toHaveLength(0);
  });

  it("updates every editable field and keeps the existing logo (ACD-033, ACD-036)", async () => {
    state.results["academies.select"] = ownRow({
      primary_color: "#111111",
      logo_path: OLD_LOGO,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    expect(
      await updateAcademy({
        academyId: ACADEMY,
        ...FIELDS,
        visible: false,
        maintenance: true,
      }),
    ).toEqual({
      ok: true,
    });
    expect(updateBody()).toEqual({
      name: "Al-Noor",
      description: "Quran and Arabic",
      url_slug: "al-noor",
      branding: { primary_color: "#0f766e", logo_path: OLD_LOGO },
      visibility: false,
      maintenance_mode: true,
    });
  });

  it("clearing the color keeps the logo; clearing both stores null", async () => {
    state.results["academies.select"] = ownRow({
      primary_color: "#111111",
      logo_path: OLD_LOGO,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    await updateAcademy({ academyId: ACADEMY, ...FIELDS, primaryColor: null });
    expect(updateBody().branding).toEqual({ logo_path: OLD_LOGO });

    reset();
    state.results["academies.select"] = ownRow({ primary_color: "#111111" });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    await updateAcademy({ academyId: ACADEMY, ...FIELDS, primaryColor: null });
    expect(updateBody().branding).toBeNull();
  });

  it("never lets an update change the owner", async () => {
    state.results["academies.select"] = ownRow(null);
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    await updateAcademy({
      academyId: ACADEMY,
      ...FIELDS,
      instructorId: "someone-else",
    });
    expect(updateBody()).not.toHaveProperty("instructor_id");
  });

  it("returns not_found when the update matched no row", async () => {
    state.results["academies.select"] = ownRow(null);
    state.results["academies.update"] = { data: [], error: null };
    expect(await updateAcademy({ academyId: ACADEMY, ...FIELDS })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("reports a URL another academy uses as slug_taken (ACD-035)", async () => {
    state.results["academies.select"] = ownRow(null);
    state.results["academies.update"] = {
      data: null,
      error: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "academies_url_slug_key"',
      },
    };
    expect(await updateAcademy({ academyId: ACADEMY, ...FIELDS })).toEqual({
      ok: false,
      reason: "slug_taken",
    });
  });
});

describe("logo (ACD-040..048)", () => {
  it("rejects a path outside the academy's folder, without writing", async () => {
    const other = "22222222-2222-4222-8222-222222222222/x.png";
    expect(await setAcademyLogo(ACADEMY, other)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(calls("academies", "update")).toHaveLength(0);
  });

  it("returns not_found when the caller does not own the academy", async () => {
    state.results["academies.select"] = { data: null, error: null };
    expect(await setAcademyLogo(ACADEMY, LOGO)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(calls("academies", "update")).toHaveLength(0);
  });

  it("points branding at the new file, keeps the color, then deletes the old file", async () => {
    state.results["academies.select"] = ownRow({
      primary_color: "#0f766e",
      logo_path: OLD_LOGO,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    expect(await setAcademyLogo(ACADEMY, LOGO)).toEqual({ ok: true });
    expect(updateBody()).toEqual({
      branding: { primary_color: "#0f766e", logo_path: LOGO },
    });
    expect(eqs("academies", "update")).toContainEqual(["instructor_id", "me"]);
    expect(state.removed).toEqual([`academy-branding:${OLD_LOGO}`]);
  });

  it("deletes nothing when there was no previous logo", async () => {
    state.results["academies.select"] = ownRow(null);
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    await setAcademyLogo(ACADEMY, LOGO);
    expect(updateBody()).toEqual({ branding: { logo_path: LOGO } });
    expect(state.removed).toEqual([]);
  });

  it("keeps the old file when the row update fails", async () => {
    state.results["academies.select"] = ownRow({ logo_path: OLD_LOGO });
    state.results["academies.update"] = {
      data: null,
      error: { code: "42501" },
    };
    expect(await setAcademyLogo(ACADEMY, LOGO)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(state.removed).toEqual([]);
  });

  it("removing the logo clears logo_path, keeps the color and deletes the file (ACD-046)", async () => {
    state.results["academies.select"] = ownRow({
      primary_color: "#0f766e",
      logo_path: OLD_LOGO,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    expect(await removeAcademyLogo(ACADEMY)).toEqual({ ok: true });
    expect(updateBody()).toEqual({ branding: { primary_color: "#0f766e" } });
    expect(state.removed).toEqual([`academy-branding:${OLD_LOGO}`]);
  });

  it("removing when there is no logo is a no-op", async () => {
    state.results["academies.select"] = ownRow({ primary_color: "#0f766e" });
    expect(await removeAcademyLogo(ACADEMY)).toEqual({ ok: true });
    expect(calls("academies", "update")).toHaveLength(0);
    expect(state.removed).toEqual([]);
  });

  it("discards only uploads inside the academy's folder", async () => {
    await discardLogoUpload(ACADEMY, LOGO);
    await discardLogoUpload(
      ACADEMY,
      "22222222-2222-4222-8222-222222222222/x.png",
    );
    expect(state.removed).toEqual([`academy-branding:${LOGO}`]);
  });
});

describe("cover banner (ACD-091, ACD-093, ACD-094, ACD-096)", () => {
  it("rejects a path outside the academy's folder, without writing", async () => {
    const other = "22222222-2222-4222-8222-222222222222/cover.jpg";
    expect(await setAcademyCover(ACADEMY, other)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(calls("academies", "update")).toHaveLength(0);
  });

  it("returns not_found when the caller does not own the academy", async () => {
    state.results["academies.select"] = { data: null, error: null };
    expect(await setAcademyCover(ACADEMY, COVER)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(calls("academies", "update")).toHaveLength(0);
  });

  it("sets cover_path, keeps the logo and color, then deletes only the old cover", async () => {
    state.results["academies.select"] = ownRow({
      primary_color: "#0f766e",
      logo_path: LOGO,
      cover_path: OLD_COVER,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    expect(await setAcademyCover(ACADEMY, COVER)).toEqual({ ok: true });
    expect(updateBody()).toEqual({
      branding: {
        primary_color: "#0f766e",
        logo_path: LOGO,
        cover_path: COVER,
      },
    });
    expect(eqs("academies", "update")).toContainEqual(["instructor_id", "me"]);
    expect(state.removed).toEqual([`academy-branding:${OLD_COVER}`]);
  });

  it("keeps the old cover when the row update fails", async () => {
    state.results["academies.select"] = ownRow({ cover_path: OLD_COVER });
    state.results["academies.update"] = {
      data: null,
      error: { code: "23514" },
    };
    expect(await setAcademyCover(ACADEMY, COVER)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(state.removed).toEqual([]);
  });

  it("removing the cover clears cover_path, keeps the logo and deletes the file", async () => {
    state.results["academies.select"] = ownRow({
      logo_path: LOGO,
      cover_path: OLD_COVER,
    });
    state.results["academies.update"] = {
      data: [{ id: ACADEMY }],
      error: null,
    };
    expect(await removeAcademyCover(ACADEMY)).toEqual({ ok: true });
    expect(updateBody()).toEqual({ branding: { logo_path: LOGO } });
    expect(state.removed).toEqual([`academy-branding:${OLD_COVER}`]);
  });

  it("removing when there is no cover is a no-op and never touches the logo", async () => {
    state.results["academies.select"] = ownRow({ logo_path: LOGO });
    expect(await removeAcademyCover(ACADEMY)).toEqual({ ok: true });
    expect(calls("academies", "update")).toHaveLength(0);
    expect(state.removed).toEqual([]);
  });
});
