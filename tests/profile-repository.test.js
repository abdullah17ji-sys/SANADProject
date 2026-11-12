import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {
  existing: null,
  readError: null,
  insertError: null,
  upserts: [],
  updates: [],
};

function tableApi() {
  const api = {
    select: () => api,
    eq: () => api,
    maybeSingle: async () => ({ data: state.existing, error: state.readError }),
    upsert: async (row, opts) => {
      state.upserts.push({ row, opts });
      if (state.insertError) return { error: state.insertError };
      state.existing = {
        id: row.id,
        name: row.name,
        profile_photo: row.profile_photo,
      };
      return { error: null };
    },
    update: (patch) => {
      state.updates.push(patch);
      state.existing = { ...state.existing, ...patch };
      return api;
    },
  };
  return api;
}

const adminMock = { from: () => tableApi() };

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => adminMock,
  isAdminConfigured: () => true,
  AdminUnavailableError: class extends Error {},
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  getAuthenticatedUser: vi.fn(),
}));

import {
  ensureProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";

beforeEach(() => {
  state.existing = null;
  state.readError = null;
  state.insertError = null;
  state.upserts = [];
  state.updates = [];
});

describe("ensureProfile idempotency", () => {
  it("creates the row when the trigger did not", async () => {
    const res = await ensureProfile("u1", { name: "Ahmed" });
    expect(res.ok).toBe(true);
    expect(res.created).toBe(true);
    expect(state.upserts).toHaveLength(1);
  });

  it("is a no-op on a second call (safe on every sign-in)", async () => {
    state.existing = { id: "u1", name: "Ahmed", profile_photo: null };
    const res = await ensureProfile("u1", { name: "Ahmed" });
    expect(res.created).toBe(false);
    expect(state.upserts).toHaveLength(0);
    expect(state.updates).toHaveLength(0);
  });

  it("uses ignoreDuplicates so a concurrent insert cannot error", async () => {
    await ensureProfile("u1", {});
    expect(state.upserts[0].opts).toMatchObject({
      onConflict: "id",
      ignoreDuplicates: true,
    });
  });

  it("never overwrites a name the user already has", async () => {
    state.existing = { id: "u1", name: "Existing Name", profile_photo: null };
    await ensureProfile("u1", { name: "Provider Name" });
    expect(state.updates).toHaveLength(0);
    expect(state.existing.name).toBe("Existing Name");
  });

  it("backfills only the empty fields (OAuth repair path)", async () => {
    state.existing = { id: "u1", name: "", profile_photo: null };
    await ensureProfile("u1", { name: "From Google", photo: "https://img" });
    expect(state.updates[0]).toEqual({
      name: "From Google",
      profile_photo: "https://img",
    });
  });

  it("reports failure without throwing when the write fails", async () => {
    state.insertError = { message: "rls" };
    const res = await ensureProfile("u1", {});
    expect(res.ok).toBe(false);
  });

  it("rejects a missing user id", async () => {
    const res = await ensureProfile(null, {});
    expect(res.ok).toBe(false);
  });
});

describe("needsOnboarding", () => {
  it("treats missing or blank names as needing onboarding", () => {
    expect(needsOnboarding(null)).toBe(true);
    expect(needsOnboarding({ name: "" })).toBe(true);
    expect(needsOnboarding({ name: "   " })).toBe(true);
  });

  it("passes a real name through", () => {
    expect(needsOnboarding({ name: "Ahmed" })).toBe(false);
  });

  it("asks for a name when the trigger derived it from the email", () => {
    // on_auth_user_created sets name = email local-part, which the user never
    // chose, so they must still be asked.
    expect(
      needsOnboarding({ name: "wzamzami7" }, { email: "wzamzami7@gmail.com" }),
    ).toBe(true);
  });

  it("matches the derived name case-insensitively", () => {
    expect(
      needsOnboarding({ name: "Wzamzami7" }, { email: "wzamzami7@gmail.com" }),
    ).toBe(true);
  });

  it("does not ask once the user has chosen a different name", () => {
    expect(
      needsOnboarding(
        { name: "Salman Zamzami" },
        { email: "wzamzami7@gmail.com" },
      ),
    ).toBe(false);
  });

  it("never loops when the chosen name equals the email local-part", () => {
    // The termination guard: ahmed@gmail.com typing "Ahmed" would otherwise be
    // asked on every single sign-in, forever.
    expect(
      needsOnboarding({ name: "Ahmed" }, { email: "ahmed@gmail.com" }),
    ).toBe(true);
    expect(
      needsOnboarding(
        { name: "Ahmed" },
        { email: "ahmed@gmail.com", metadata: { onboarding_completed: true } },
      ),
    ).toBe(false);
  });

  it("asks phone signups, which arrive with no name at all", () => {
    expect(needsOnboarding({ name: null }, { email: null })).toBe(true);
  });

  it("lets OAuth users through - the provider supplied a real name", () => {
    expect(
      needsOnboarding(
        { name: "Salman Zamzami", profile_photo: "https://img" },
        { email: "wzamzami7@gmail.com", metadata: {} },
      ),
    ).toBe(false);
  });
});
