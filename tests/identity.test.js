import { describe, it, expect, beforeEach, vi } from "vitest";

const adminMock = { rpc: vi.fn(), auth: { admin: { createUser: vi.fn() } } };

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => adminMock,
  isAdminConfigured: () => true,
  AdminUnavailableError: class extends Error {},
}));

import { ensureUserForContact } from "@/lib/supabase/identity";

const EMAIL = {
  channel: "email",
  email: "user@example.com",
  value: "user@example.com",
};
const PHONE = {
  channel: "whatsapp",
  phone: "+966512345678",
  value: "+966512345678",
};

beforeEach(() => vi.clearAllMocks());

describe("account deduplication", () => {
  it("reuses the existing user instead of creating a second one", async () => {
    adminMock.rpc.mockResolvedValueOnce({ data: "existing-id", error: null });

    const res = await ensureUserForContact(EMAIL);

    expect(res).toEqual({ userId: "existing-id", created: false });
    expect(adminMock.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("creates a confirmed user when none exists (eligible for identity linking)", async () => {
    adminMock.rpc.mockResolvedValueOnce({ data: null, error: null });
    adminMock.auth.admin.createUser.mockResolvedValueOnce({
      data: { user: { id: "new-id" } },
      error: null,
    });

    const res = await ensureUserForContact(EMAIL);

    expect(res).toEqual({ userId: "new-id", created: true });
    // email_confirm matters: an unconfirmed email is not linkable to Google
    // later, which is exactly how duplicate accounts appear.
    expect(adminMock.auth.admin.createUser).toHaveBeenCalledWith({
      email: "user@example.com",
      email_confirm: true,
    });
  });

  it("creates phone users with phone_confirm", async () => {
    adminMock.rpc.mockResolvedValueOnce({ data: null, error: null });
    adminMock.auth.admin.createUser.mockResolvedValueOnce({
      data: { user: { id: "p1" } },
      error: null,
    });

    await ensureUserForContact(PHONE);

    expect(adminMock.auth.admin.createUser).toHaveBeenCalledWith({
      phone: "+966512345678",
      phone_confirm: true,
    });
  });

  it("queries by the canonical value for the right column", async () => {
    adminMock.rpc.mockResolvedValueOnce({ data: "x", error: null });
    await ensureUserForContact(PHONE);
    expect(adminMock.rpc).toHaveBeenCalledWith("find_user_id_by_contact", {
      p_email: null,
      p_phone: "+966512345678",
    });
  });
});

describe("race conditions", () => {
  it("recovers when a concurrent request wins the create race", async () => {
    // Two tabs verify at once: our lookup misses, the insert loses to the
    // unique constraint, and we must resolve to the winner rather than error.
    adminMock.rpc
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: "winner-id", error: null });
    adminMock.auth.admin.createUser.mockResolvedValueOnce({
      data: null,
      error: { message: "User already registered" },
    });

    const res = await ensureUserForContact(EMAIL);

    expect(res).toEqual({ userId: "winner-id", created: false });
  });

  it("recovers when createUser returns no user but the row exists", async () => {
    adminMock.rpc
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: "found-later", error: null });
    adminMock.auth.admin.createUser.mockResolvedValueOnce({
      data: {},
      error: null,
    });

    const res = await ensureUserForContact(EMAIL);
    expect(res.userId).toBe("found-later");
  });

  it("throws when creation genuinely fails and no row appears", async () => {
    adminMock.rpc
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    adminMock.auth.admin.createUser.mockResolvedValueOnce({
      data: null,
      error: { message: "boom" },
    });

    await expect(ensureUserForContact(EMAIL)).rejects.toMatchObject({
      code: "create_failed",
    });
  });
});

describe("configuration errors", () => {
  it("flags a missing migration distinctly so it is not read as an outage", async () => {
    adminMock.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });

    await expect(ensureUserForContact(EMAIL)).rejects.toMatchObject({
      code: "missing_migration",
    });
  });

  it("reports other lookup failures separately", async () => {
    adminMock.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "08006", message: "connection failure" },
    });

    await expect(ensureUserForContact(EMAIL)).rejects.toMatchObject({
      code: "lookup_failed",
    });
  });
});
