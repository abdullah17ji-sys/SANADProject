import { beforeEach, expect, it, vi } from "vitest";
import { updateNotificationsAction } from "@/app/dashboard/settings/actions";
import { createClient } from "@/lib/supabase/server";
import { isInstructorAccount } from "@/repositories/academy-repository";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/repositories/academy-repository", () => ({
  isInstructorAccount: vi.fn(),
  updateAcademy: vi.fn(),
  updateAcademyContact: vi.fn(),
  updateAcademyPolicies: vi.fn(),
  setAcademyMaintenance: vi.fn(),
}));
vi.mock("@/repositories/profile-repository", () => ({
  discardOwnPhotoUpload: vi.fn(),
  removeOwnPhoto: vi.fn(),
  setOwnPhoto: vi.fn(),
  updateOwnName: vi.fn(),
}));
let auth;
beforeEach(() => {
  auth = {
    getUser: vi
      .fn()
      .mockResolvedValue({
        data: {
          user: {
            id: "session-user",
            user_metadata: {
              notification_prefs: { teachingTips: true, productUpdates: true },
            },
          },
        },
      }),
    updateUser: vi.fn().mockResolvedValue({ error: null }),
  };
  createClient.mockResolvedValue({ auth });
  isInstructorAccount.mockResolvedValue(false);
});
it("preserves instructor preferences during a student save using the server role", async () => {
  const form = new FormData();
  form.append("preference", "productUpdates");
  form.append("preference", "teachingTips");
  form.append("instructor", "true");
  form.append("userId", "other-user");
  expect((await updateNotificationsAction({}, form)).ok).toBe(true);
  expect(auth.updateUser).toHaveBeenCalledWith({
    data: { notification_prefs: { teachingTips: true, productUpdates: false } },
  });
});
it("does not save notifications without a verified user", async () => {
  auth.getUser.mockResolvedValue({ data: { user: null }, error: {} });
  expect(await updateNotificationsAction({}, new FormData())).toEqual({
    error: "unknown",
  });
  expect(auth.updateUser).not.toHaveBeenCalled();
});
