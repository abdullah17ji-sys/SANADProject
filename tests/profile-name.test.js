import { describe, it, expect, beforeEach, vi } from "vitest";

const captured = { updates: [], metadata: [] };
let currentUser = { id: "u1" };

const serverClient = {
  auth: {
    getUser: async () => ({ data: { user: currentUser }, error: null }),
    updateUser: async (payload) => {
      captured.metadata.push(payload);
      return { data: {}, error: null };
    },
  },
  from() {
    const api = {
      update(patch) {
        captured.updates.push(patch);
        return api;
      },
      eq: async () => ({ error: null }),
    };
    return api;
  },
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => serverClient,
  getAuthenticatedUser: async () => currentUser,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
  isAdminConfigured: () => true,
  AdminUnavailableError: class extends Error {},
}));

import {
  updateOwnName,
  normalizeIntent,
} from "@/repositories/profile-repository";

beforeEach(() => {
  captured.updates = [];
  captured.metadata = [];
  currentUser = { id: "u1" };
});

describe("updateOwnName", () => {
  it("saves a trimmed name", async () => {
    const res = await updateOwnName("  Ahmed Ali  ");
    expect(res.ok).toBe(true);
    expect(captured.updates[0]).toEqual({ name: "Ahmed Ali" });
  });

  it("marks onboarding complete so the step never repeats", async () => {
    await updateOwnName("Ahmed Ali");
    expect(captured.metadata[0].data.onboarding_completed).toBe(true);
  });

  it("mirrors the name into auth metadata so it is not NULL in the dashboard", async () => {
    // profiles.name stays the source of truth; this is the copy the Supabase
    // dashboard and the OAuth providers both read.
    await updateOwnName("  Ahmed Ali  ");
    expect(captured.metadata[0].data).toMatchObject({
      name: "Ahmed Ali",
      full_name: "Ahmed Ali",
    });
  });

  it("mirrors an Arabic name unchanged", async () => {
    await updateOwnName("سلمان زمزمي");
    expect(captured.metadata[0].data.full_name).toBe("سلمان زمزمي");
  });

  it("writes no metadata at all when the name is rejected", async () => {
    await updateOwnName("A");
    expect(captured.metadata).toHaveLength(0);
  });

  it("does not mark onboarding complete when the name is rejected", async () => {
    await updateOwnName("A");
    expect(captured.metadata).toHaveLength(0);
  });

  it("rejects names shorter than 2 characters", async () => {
    for (const bad of ["", " ", "A", "  x "]) {
      const res = await updateOwnName(bad);
      expect(res.ok, JSON.stringify(bad)).toBe(false);
      expect(res.reason).toBe("invalid");
    }
    expect(captured.updates).toHaveLength(0);
  });

  it("truncates an over-long name instead of erroring (AUTH-148)", async () => {
    const res = await updateOwnName("x".repeat(500));
    expect(res.ok).toBe(true);
    expect(captured.updates[0].name).toHaveLength(80);
  });

  it("accepts Arabic names", async () => {
    const res = await updateOwnName("أحمد العتيبي");
    expect(res.ok).toBe(true);
    expect(captured.updates[0].name).toBe("أحمد العتيبي");
  });

  it("rejects non-string input", async () => {
    const res = await updateOwnName(null);
    expect(res.ok).toBe(false);
  });

  it("refuses when there is no session (Server Actions are public endpoints)", async () => {
    currentUser = null;
    const res = await updateOwnName("Ahmed Ali");
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("unauthenticated");
    expect(captured.updates).toHaveLength(0);
  });
});

describe("sign-up intent", () => {
  it("accepts only the two known intents", () => {
    expect(normalizeIntent("student")).toBe("student");
    expect(normalizeIntent("instructor")).toBe("instructor");
  });

  it("discards anything else rather than trusting client input", () => {
    for (const bad of [
      "admin",
      "Instructor",
      "owner",
      "",
      null,
      undefined,
      1,
      {},
    ]) {
      expect(normalizeIntent(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("stores a valid intent alongside the completion flag", async () => {
    await updateOwnName("Ahmed Ali", { intent: "instructor" });
    expect(captured.metadata[0].data).toMatchObject({
      onboarding_completed: true,
      signup_intent: "instructor",
    });
  });

  it("omits the intent entirely when it is not one we recognise", async () => {
    await updateOwnName("Ahmed Ali", { intent: "admin" });
    expect(captured.metadata[0].data.signup_intent).toBeUndefined();
    expect(captured.metadata[0].data.onboarding_completed).toBe(true);
  });

  it("saves the name even with no intent supplied", async () => {
    const res = await updateOwnName("Ahmed Ali");
    expect(res.ok).toBe(true);
    expect(captured.metadata[0].data.signup_intent).toBeUndefined();
  });
});
