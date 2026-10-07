import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {};
function reset() {
  state.user = { id: "me" };
  state.calls = [];
  state.results = {};
}

function builder(table) {
  let op = "select";
  const api = {};
  const chain =
    (name) =>
    (...args) => {
      state.calls.push({ table, op, name, args });
      return api;
    };
  for (const m of ["select", "eq", "order", "maybeSingle"]) api[m] = chain(m);
  for (const m of ["insert", "update", "delete", "upsert"]) {
    api[m] = (...args) => {
      op = m;
      state.calls.push({ table, op, name: m, args });
      return api;
    };
  }
  api.then = (resolve) => {
    const r = state.results[`${table}.${op}`];
    resolve(r ?? { data: null, error: null });
  };
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.user },
        error: state.user ? null : { message: "no" },
      }),
    },
    from: (t) => builder(t),
    rpc: async (name, args) => {
      state.calls.push({ table: "rpc", name, args: [args] });
      return state.results[`rpc.${name}`] ?? { data: null, error: null };
    },
    storage: {
      from: () => ({
        getPublicUrl: (p) => ({ data: { publicUrl: `https://cdn/${p}` } }),
        remove: async (paths) => {
          state.calls.push({ table: "storage", name: "remove", args: [paths] });
          return { data: null, error: null };
        },
      }),
    },
  }),
}));

import {
  certificateFailure,
  getCertificateSettings,
  saveCertificateSettings,
  setCertificateStatus,
  setSignature,
} from "@/repositories/certificate-repository";
import {
  getCourseCertificate,
  mapCourseCertificate,
  verifyCertificate,
} from "@/repositories/student-certificate-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const ACADEMY = "33333333-3333-4333-8333-333333333333";
const courseRow = (template) => ({
  data: { id: COURSE, academy_id: ACADEMY, certificate_templates: template },
  error: null,
});

beforeEach(reset);

describe("instructor certificates", () => {
  it.each([
    ["42501", "forbidden"],
    ["P0002", "not_found"],
    ["23514", "invalid"],
    ["XX000", "unknown"],
  ])("maps database error %s to %s", (code, reason) => {
    expect(certificateFailure({ code })).toEqual({ ok: false, reason });
  });

  it("is null for someone else's course", async () => {
    state.results["courses.select"] = { data: null, error: null };
    expect(await getCertificateSettings(COURSE)).toBe(null);
  });

  it("maps the template and the issued certificates", async () => {
    state.results["courses.select"] = courseRow({
      instructor_name: "د. خالد",
      signature_image: `${ACADEMY}/sig.png`,
      min_quiz_score: "70.00",
      require_material_completion: true,
      require_survey_submission: false,
    });
    state.results["certificates.select"] = {
      data: [
        {
          id: "c1",
          student_name: "أنمار",
          issue_date: "2026-10-08",
          status: "valid",
          unique_identifier: "mAObgSC85EuT",
        },
      ],
      error: null,
    };
    const r = await getCertificateSettings(COURSE);
    expect(r.template).toMatchObject({
      instructorName: "د. خالد",
      minQuizScore: 70,
      requireMaterials: true,
      requireSurvey: false,
      signatureUrl: `https://cdn/${ACADEMY}/sig.png`,
    });
    expect(r.issued[0]).toEqual({
      id: "c1",
      studentName: "أنمار",
      issueDate: "2026-10-08",
      status: "valid",
      code: "mAObgSC85EuT",
    });
  });

  it("saves criteria as one template per course", async () => {
    state.results["courses.select"] = courseRow(null);
    expect(
      await saveCertificateSettings({
        courseId: COURSE,
        requireMaterials: true,
        requireSurvey: true,
        minQuizScore: 70,
        instructorName: null,
      }),
    ).toEqual({ ok: true });
    const upsert = state.calls.find((c) => c.name === "upsert");
    expect(upsert.args[0]).toEqual({
      course_id: COURSE,
      require_material_completion: true,
      require_survey_submission: true,
      min_quiz_score: 70,
      instructor_name: null,
    });
    expect(upsert.args[1]).toEqual({ onConflict: "course_id" });
  });

  it("only records a signature inside the course's academy folder", async () => {
    state.results["courses.select"] = courseRow({ signature_image: null });
    expect(await setSignature(COURSE, "other-academy/x.png")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await setSignature(COURSE, `${ACADEMY}/abc-123.png`)).toEqual({
      ok: true,
    });
  });

  it("revokes through the database function", async () => {
    expect(await setCertificateStatus("c1", "revoked")).toEqual({ ok: true });
    const call = state.calls.find((c) => c.table === "rpc");
    expect(call.args[0]).toEqual({
      p_certificate_id: "c1",
      p_status: "revoked",
    });
  });
});

describe("student certificates", () => {
  it("is disabled when the course has no certificate", () => {
    expect(mapCourseCertificate({ enabled: false })).toEqual({
      enabled: false,
      criteria: null,
      certificate: null,
    });
  });

  it("maps the checklist and the issued certificate", async () => {
    state.results["rpc.course_certificate_for_student"] = {
      data: {
        enabled: true,
        criteria: {
          eligible: true,
          materials: { required: true, met: true },
          quizzes: {
            min_score: "70.00",
            met: true,
            items: [{ title: "Unit 1", best_score: "85.00" }],
          },
          survey: { required: true, exists: false, met: true },
        },
        certificate: {
          code: "mAObgSC85EuT",
          issue_date: "2026-10-08",
          status: "valid",
        },
      },
      error: null,
    };
    const r = await getCourseCertificate(COURSE);
    expect(r.criteria.quizzes).toEqual({
      minScore: 70,
      met: true,
      items: [{ title: "Unit 1", bestScore: 85 }],
    });
    expect(r.certificate).toEqual({
      code: "mAObgSC85EuT",
      issueDate: "2026-10-08",
      status: "valid",
    });
  });

  it("is null when the caller isn't enrolled", async () => {
    state.results["rpc.course_certificate_for_student"] = {
      data: null,
      error: { code: "42501" },
    };
    expect(await getCourseCertificate(COURSE)).toBe(null);
  });

  it("never sends a malformed code to the database", async () => {
    expect(await verifyCertificate("a+b/c")).toBe(null);
    expect(state.calls.find((c) => c.table === "rpc")).toBeUndefined();
  });

  it("verifies a code and builds the image links", async () => {
    state.results["rpc.verify_certificate"] = {
      data: {
        code: "mAObgSC85EuT",
        student_name: "أنمار",
        course_title: "بايثون",
        academy_name: "سند",
        instructor_name: "د. خالد",
        issue_date: "2026-10-08",
        status: "revoked",
        academy_logo_path: `${ACADEMY}/logo.png`,
        signature_path: null,
      },
      error: null,
    };
    const r = await verifyCertificate("mAObgSC85EuT");
    expect(r).toMatchObject({
      studentName: "أنمار",
      status: "revoked",
      logoUrl: `https://cdn/${ACADEMY}/logo.png`,
      signatureUrl: null,
    });
  });
});
