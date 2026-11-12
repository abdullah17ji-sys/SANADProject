import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  MAX_PHOTO_BYTES,
  buildPhotoPath,
  initials,
  isExternalPhoto,
  isOwnPhotoPath,
  photoError,
} from "@/lib/profiles/photo";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const state = {};
function reset() {
  state.user = { id: ME };
  state.current = null;
  state.missing = false;
  state.updateError = null;
  state.calls = [];
}

function builder(table) {
  let op = "select";
  const api = {
    select: () => api,
    eq: (...args) => {
      state.calls.push({ table, op, name: "eq", args });
      return api;
    },
    update: (patch) => {
      op = "update";
      state.calls.push({ table, op, name: "update", args: [patch] });
      return api;
    },
    maybeSingle: async () => ({
      data: state.missing ? null : { profile_photo: state.current },
      error: null,
    }),
    then: (resolve) =>
      resolve({
        data: null,
        error: op === "update" ? state.updateError : null,
      }),
  };
  return api;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
  isAdminConfigured: () => false,
}));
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
        getPublicUrl: (p) => ({
          data: { publicUrl: `https://cdn/${bucket}/${p}` },
        }),
        remove: async (paths) => {
          state.calls.push({ table: "storage", name: "remove", args: [paths] });
          return { data: null, error: null };
        },
      }),
    },
  }),
}));

import {
  discardOwnPhotoUpload,
  photoUrlFor,
  removeOwnPhoto,
  setOwnPhoto,
} from "@/repositories/profile-repository";

beforeEach(reset);

const removed = () =>
  state.calls.filter((c) => c.name === "remove").map((c) => c.args[0]);
const updates = () =>
  state.calls.filter((c) => c.name === "update").map((c) => c.args[0]);

describe("photo rules", () => {
  it("accepts PNG, JPG and WebP up to 2 MB", () => {
    expect(photoError({ type: "image/png", size: 1000 })).toBe(null);
    expect(photoError({ type: "image/webp", size: MAX_PHOTO_BYTES })).toBe(
      null,
    );
  });

  it("rejects SVG, other files, empty and oversized files", () => {
    expect(photoError({ type: "image/svg+xml", size: 10 })).toBe("photo_type");
    expect(photoError({ type: "application/pdf", size: 10 })).toBe(
      "photo_type",
    );
    expect(photoError({ type: "image/png", size: 0 })).toBe("photo_size");
    expect(photoError({ type: "image/png", size: MAX_PHOTO_BYTES + 1 })).toBe(
      "photo_size",
    );
    expect(photoError(undefined)).toBe("photo_type");
  });

  it("builds keys inside the user's own folder", () => {
    expect(buildPhotoPath(ME, "image/jpeg", "abc-123")).toBe(
      `${ME}/abc-123.jpg`,
    );
  });

  it("only accepts a file directly inside the user's own folder", () => {
    expect(isOwnPhotoPath(`${ME}/abc-123.png`, ME)).toBe(true);
    expect(isOwnPhotoPath(`${OTHER}/abc-123.png`, ME)).toBe(false);
    expect(isOwnPhotoPath(`${ME}/a/b.png`, ME)).toBe(false);
    expect(isOwnPhotoPath(`${ME}/../x.png`, ME)).toBe(false);
    expect(isOwnPhotoPath(`${ME}/x.svg`, ME)).toBe(false);
    expect(isOwnPhotoPath("https://evil.com/x.png", ME)).toBe(false);
    expect(isOwnPhotoPath(null, ME)).toBe(false);
  });

  it("tells a Google avatar URL from one of our keys", () => {
    expect(isExternalPhoto("https://lh3.googleusercontent.com/a/x")).toBe(true);
    expect(isExternalPhoto(`${ME}/a.png`)).toBe(false);
    expect(isExternalPhoto("javascript:alert(1)")).toBe(false);
  });

  it("makes initials for the fallback avatar", () => {
    expect(initials("Anmar Ali")).toBe("AA");
    expect(initials("أنمار")).toBe("أن");
    expect(initials("")).toBe("?");
  });
});

describe("profile photo repository", () => {
  it("resolves stored keys to public URLs and keeps Google's URL", async () => {
    const supabase = await (
      await import("@/lib/supabase/server")
    ).createClient();
    expect(photoUrlFor(supabase, null)).toBe(null);
    expect(photoUrlFor(supabase, `${ME}/a.png`)).toBe(
      `https://cdn/profile-photos/${ME}/a.png`,
    );
    expect(photoUrlFor(supabase, "https://lh3.googleusercontent.com/a/x")).toBe(
      "https://lh3.googleusercontent.com/a/x",
    );
  });

  it("refuses when signed out", async () => {
    state.user = null;
    expect(await setOwnPhoto(`${ME}/a.png`)).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(await removeOwnPhoto()).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
  });

  it("never records someone else's file", async () => {
    expect(await setOwnPhoto(`${OTHER}/a.png`)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(updates()).toEqual([]);
  });

  it("records the new photo on the caller's own row and deletes the old one", async () => {
    state.current = `${ME}/old.png`;
    expect(await setOwnPhoto(`${ME}/new.webp`)).toEqual({ ok: true });
    expect(updates()).toEqual([{ profile_photo: `${ME}/new.webp` }]);
    const eqs = state.calls.filter((c) => c.op === "update" && c.name === "eq");
    expect(eqs[0].args).toEqual(["id", ME]);
    expect(removed()).toEqual([[`${ME}/old.png`]]);
  });

  it("replaces a Google avatar without trying to delete it", async () => {
    state.current = "https://lh3.googleusercontent.com/a/x";
    expect(await setOwnPhoto(`${ME}/new.png`)).toEqual({ ok: true });
    expect(removed()).toEqual([]);
  });

  it("keeps the old photo when the database refuses the write", async () => {
    state.current = `${ME}/old.png`;
    state.updateError = { code: "23514" };
    expect(await setOwnPhoto(`${ME}/new.png`)).toEqual({
      ok: false,
      reason: "write_failed",
    });
    expect(removed()).toEqual([]);
  });

  it("removes the photo and deletes the stored file", async () => {
    state.current = `${ME}/old.png`;
    expect(await removeOwnPhoto()).toEqual({ ok: true });
    expect(updates()).toEqual([{ profile_photo: null }]);
    expect(removed()).toEqual([[`${ME}/old.png`]]);
  });

  it("removing when there is no photo is a no-op", async () => {
    expect(await removeOwnPhoto()).toEqual({ ok: true });
    expect(updates()).toEqual([]);
  });

  it("discards a failed upload but never the photo in use", async () => {
    state.current = `${ME}/in-use.png`;
    await discardOwnPhotoUpload(`${ME}/in-use.png`);
    await discardOwnPhotoUpload(`${OTHER}/x.png`);
    expect(removed()).toEqual([]);
    await discardOwnPhotoUpload(`${ME}/orphan.png`);
    expect(removed()).toEqual([[`${ME}/orphan.png`]]);
  });
});
