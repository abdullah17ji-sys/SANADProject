import { describe, it, expect } from "vitest";
import { enrollPageState } from "@/lib/courses/enroll-flow";

const COURSE = "22222222-2222-4222-8222-222222222222";
const course = (over = {}) => ({
  id: COURSE,
  isOwner: false,
  isEnrolled: false,
  blockReason: null,
  ...over,
});

describe("enroll page: what to show", () => {
  it("is not found when the course doesn't exist or isn't visible", () => {
    expect(enrollPageState(null, { viewerIsInstructor: false })).toEqual({
      notFound: true,
    });
  });

  // Not a redirect: joining re-renders this page, and the student must still
  // see the Done step instead of being bounced away mid-flow.
  it("shows an enrolled student the Done step", () => {
    expect(
      enrollPageState(course({ isEnrolled: true }), {
        viewerIsInstructor: false,
      }),
    ).toEqual({ enrolled: true });
  });

  it("sends the owner to their own course page", () => {
    expect(
      enrollPageState(course({ isOwner: true }), { viewerIsInstructor: true }),
    ).toEqual({
      redirect: `/dashboard/courses/${COURSE}`,
    });
  });

  it("blocks instructor accounts from joining as students", () => {
    expect(enrollPageState(course(), { viewerIsInstructor: true })).toEqual({
      blocked: "instructor",
    });
  });

  it.each(["paid", "maintenance", "unavailable"])(
    "explains a %s course instead of offering the form",
    (reason) => {
      expect(
        enrollPageState(course({ blockReason: reason }), {
          viewerIsInstructor: false,
        }),
      ).toEqual({ blocked: reason });
    },
  );

  it("offers the form for a free, open course", () => {
    expect(enrollPageState(course(), { viewerIsInstructor: false })).toEqual({
      ready: true,
    });
  });
});
