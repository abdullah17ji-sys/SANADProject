import { expect, it, vi } from "vitest";
import {
  changePasswordAction,
  resetPasswordAction,
  forgotPasswordAction,
} from "@/app/account-security-actions";
import * as service from "@/services/account-security-service";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ host: "localhost:6060" })),
}));
vi.mock("@/services/account-security-service", () => ({
  changeAccountPassword: vi.fn().mockResolvedValue({ ok: true }),
  completePasswordRecovery: vi.fn().mockResolvedValue({ ok: true }),
  sendPasswordRecovery: vi.fn().mockResolvedValue({ ok: true }),
}));
it("does not forward browser user IDs or previous state", async () => {
  const form = new FormData();
  form.set("password", " exact-password ");
  form.set("confirmation", " exact-password ");
  form.set("userId", "victim");
  expect(await changePasswordAction({ userId: "victim" }, form)).toEqual({
    ok: true,
  });
  expect(service.changeAccountPassword).toHaveBeenCalledWith({
    password: " exact-password ",
    confirmation: " exact-password ",
  });
});
it("passes only password fields and recovery proof", async () => {
  const form = new FormData();
  form.set("password", "password");
  form.set("confirmation", "password");
  form.set("token_hash", "proof");
  form.set("redirectTo", "https://evil.test");
  await resetPasswordAction({}, form);
  expect(service.completePasswordRecovery).toHaveBeenCalledWith(
    { password: "password", confirmation: "password" },
    "proof",
    { site: "platform" },
  );
});
it("does not accept a browser-controlled recovery destination", async () => {
  const form = new FormData();
  form.set("email", "test@example.test");
  form.set("redirectTo", "https://evil.test");
  await forgotPasswordAction({}, form);
  expect(service.sendPasswordRecovery).toHaveBeenCalledWith(
    "test@example.test",
  );
});
