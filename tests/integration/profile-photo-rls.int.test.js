import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Profile photos (FR48), against the real local stack with real JWTs: Storage
 * only lets a user write into their own folder, and the database only lets
 * profiles.profile_photo point at that folder (or an http(s) URL).
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

const BUCKET = "profile-photos";
// Smallest valid PNG (1x1, transparent).
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  ),
  (c) => c.charCodeAt(0),
);
const png = () => new Blob([PNG], { type: "image/png" });

suite("profile photos RLS", () => {
  let w;
  let studentA;
  let studentB;
  let a;
  let b;

  beforeAll(async () => {
    w = await createWorld(local);
    [studentA, studentB] = await Promise.all([
      w.signIn("student-a"),
      w.signIn("student-b"),
    ]);
    a = w.users["student-a"].id;
    b = w.users["student-b"].id;
  });
  afterAll(async () => {
    if (w) {
      for (const id of [a, b]) {
        const { data } = await w.admin.storage.from(BUCKET).list(id);
        const paths = (data ?? []).map((f) => `${id}/${f.name}`);
        if (paths.length) await w.admin.storage.from(BUCKET).remove(paths);
      }
    }
    await w?.teardown();
  });

  it("the bucket exists, is public and only takes small raster images", async () => {
    const { data, error } = await w.admin.storage.getBucket(BUCKET);
    expect(error).toBeNull();
    expect(data.public).toBe(true);
    expect(data.file_size_limit).toBe(2097152);
    expect(data.allowed_mime_types.sort()).toEqual(
      ["image/jpeg", "image/png", "image/webp"].sort(),
    );
  });

  it("a user uploads into their own folder and sets it as their photo", async () => {
    const up = await studentA.storage
      .from(BUCKET)
      .upload(`${a}/me-1.png`, png(), { contentType: "image/png" });
    expect(up.error).toBeNull();

    const { error } = await studentA
      .from("profiles")
      .update({ profile_photo: `${a}/me-1.png` })
      .eq("id", a);
    expect(error).toBeNull();
  });

  it("nobody can upload into someone else's folder", async () => {
    const { error } = await studentB.storage
      .from(BUCKET)
      .upload(`${a}/evil.png`, png(), { contentType: "image/png" });
    expect(error).not.toBeNull();
  });

  it("nobody can delete someone else's photo", async () => {
    await studentB.storage.from(BUCKET).remove([`${a}/me-1.png`]);
    const { data } = await w.admin.storage.from(BUCKET).list(a);
    expect(data.map((f) => f.name)).toContain("me-1.png");
  });

  it("SVG is refused by the bucket", async () => {
    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], {
      type: "image/svg+xml",
    });
    const { error } = await studentA.storage
      .from(BUCKET)
      .upload(`${a}/x.svg`, svg, { contentType: "image/svg+xml" });
    expect(error).not.toBeNull();
  });

  it("the database refuses a photo that isn't yours or isn't a real URL", async () => {
    for (const bad of [
      `${b}/x.png`,
      "javascript:alert(1)",
      `${a}/x.svg`,
      `${a}/nested/x.png`,
    ]) {
      const { error } = await studentA
        .from("profiles")
        .update({ profile_photo: bad })
        .eq("id", a);
      expect(error?.code).toBe("23514");
    }
    const google = await studentA
      .from("profiles")
      .update({ profile_photo: "https://lh3.googleusercontent.com/a/x" })
      .eq("id", a);
    expect(google.error).toBeNull();
  });

  it("nobody can change someone else's photo", async () => {
    const { data } = await studentB
      .from("profiles")
      .update({ profile_photo: null })
      .eq("id", a)
      .select("id");
    expect(data ?? []).toEqual([]);
  });

  it("a user removes their own file", async () => {
    const { error } = await studentA.storage
      .from(BUCKET)
      .remove([`${a}/me-1.png`]);
    expect(error).toBeNull();
    const { data } = await w.admin.storage.from(BUCKET).list(a);
    expect(data.map((f) => f.name)).not.toContain("me-1.png");
  });
});
