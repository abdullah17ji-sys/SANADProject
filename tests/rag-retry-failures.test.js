import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const { createIngestionRepository } =
  await import("@/repositories/ingestion-repository");

const NOW = Date.parse("2026-12-15T12:00:00Z");
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();

/** Fake admin client: course_materials and material_ingestion_jobs reads, jobs insert. */
function fakeAdmin({ materials, jobs }) {
  const inserted = [];
  const query = (rows) => {
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      limit: async () => ({ data: rows, error: null }),
      then: (resolve) => resolve({ data: rows, error: null }),
    };
    return q;
  };
  return {
    inserted,
    from(table) {
      if (table === "course_materials") {
        return {
          ...query(materials),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      return {
        ...query(jobs),
        insert: (row) => {
          inserted.push(row);
          return {
            select: () => ({
              single: async () => ({ data: { id: "job" }, error: null }),
            }),
          };
        },
      };
    },
  };
}

async function run(setup, options) {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  try {
    const admin = fakeAdmin(setup);
    const repo = createIngestionRepository(admin);
    const enqueue = vi
      .spyOn(repo, "enqueue")
      .mockImplementation(async (id) => ({ queued: true, jobId: id }));
    const count = await repo.enqueueRetryableFailures(options);
    return { count, queuedIds: enqueue.mock.calls.map((c) => c[0]) };
  } finally {
    vi.useRealTimers();
  }
}

const failedJob = (id, ago) => ({
  material_id: id,
  status: "failed",
  finished_at: minutesAgo(ago),
});

describe("enqueueRetryableFailures", () => {
  it("retries a material whose last embedding failure is older than the cooldown", async () => {
    const { count, queuedIds } = await run({
      materials: [{ id: "m1" }],
      jobs: [failedJob("m1", 60)],
    });
    expect(count).toBe(1);
    expect(queuedIds).toEqual(["m1"]);
  });

  it("waits out the cooldown after a recent failure", async () => {
    const { count } = await run({
      materials: [{ id: "m1" }],
      jobs: [failedJob("m1", 5)],
    });
    expect(count).toBe(0);
  });

  it("gives up after the maximum number of failed jobs", async () => {
    const jobs = Array.from({ length: 6 }, (_, i) => failedJob("m1", 60 + i));
    const { count } = await run({ materials: [{ id: "m1" }], jobs });
    expect(count).toBe(0);
  });

  it("skips a material that already has a queued or processing job", async () => {
    const { count } = await run({
      materials: [{ id: "m1" }],
      jobs: [
        failedJob("m1", 60),
        { material_id: "m1", status: "queued", finished_at: null },
      ],
    });
    expect(count).toBe(0);
  });

  it("does nothing when no material failed on embeddings", async () => {
    const { count, queuedIds } = await run({ materials: [], jobs: [] });
    expect(count).toBe(0);
    expect(queuedIds).toEqual([]);
  });
});
