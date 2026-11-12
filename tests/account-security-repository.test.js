import { beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import {
  getAccountSecuritySession,
  verifyRecoveryToken,
  updateSessionPassword,
  requestRecoveryEmail,
} from "@/repositories/account-security-repository";
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const user = { id: "verified-user" };
let client;
beforeEach(() => {
  client = {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user } }),
      verifyOtp: vi.fn(),
      updateUser: vi.fn(),
      resetPasswordForEmail: vi.fn(),
    },
  };
  createClient.mockResolvedValue(client);
});
it("gets a server-verified user", async () =>
  expect(await getAccountSecuritySession()).toEqual({ client, user }));
it("rejects auth errors", async () => {
  client.auth.getUser.mockResolvedValue({ data: { user }, error: {} });
  expect(await getAccountSecuritySession()).toBeNull();
});
it("updates the session user without any target ID or metadata", async () => {
  await updateSessionPassword({ client, user }, " exact-password ");
  expect(client.auth.updateUser).toHaveBeenCalledWith({
    password: " exact-password ",
  });
});
it("requests Supabase password recovery", async () => {
  await requestRecoveryEmail(
    "user@example.test",
    "http://127.0.0.1:3000/reset-password",
  );
  expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith(
    "user@example.test",
    { redirectTo: "http://127.0.0.1:3000/reset-password" },
  );
});
it("verifies recovery type and checks the resulting session", async () => {
  client.auth.verifyOtp.mockResolvedValue({ data: { user, session: {} } });
  expect(await verifyRecoveryToken("token")).toEqual({ client, user });
  expect(client.auth.verifyOtp).toHaveBeenCalledWith({
    token_hash: "token",
    type: "recovery",
  });
});
it.each([{ error: {} }, { data: { user } }, { data: { session: {} } }])(
  "rejects incomplete or invalid verification %#",
  async (result) => {
    client.auth.verifyOtp.mockResolvedValue(result);
    expect(await verifyRecoveryToken("token")).toBeNull();
  },
);
it("rejects a mismatched authenticated identity", async () => {
  client.auth.verifyOtp.mockResolvedValue({
    data: { user: { id: "other" }, session: {} },
  });
  expect(await verifyRecoveryToken("token")).toBeNull();
});
