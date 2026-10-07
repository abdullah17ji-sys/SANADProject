import { describe, it, expect, beforeEach, vi } from "vitest";

// redirect() works by throwing, exactly as Next does, so a test that forgets
// to account for it fails loudly rather than silently passing.
class RedirectSignal extends Error {
  constructor(to) {
    super("NEXT_REDIRECT");
    this.to = to;
  }
}

vi.mock("next/navigation", () => ({
  redirect: (to) => {
    throw new RedirectSignal(to);
  },
}));
vi.mock("@/repositories/profile-repository", () => ({
  updateOwnName: vi.fn(),
}));

import { updateOwnName } from "@/repositories/profile-repository";
import { saveNameAction } from "@/app/onboarding/actions";

function form(name) {
  return { get: (k) => (k === "name" ? name : null) };
}

async function call(name) {
  try {
    return { returned: await saveNameAction({}, form(name)) };
  } catch (err) {
    if (err instanceof RedirectSignal) return { redirectedTo: err.to };
    throw err;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  updateOwnName.mockResolvedValue({ ok: true });
});

describe("saveNameAction", () => {
  it("sends a completed sign-up to the dashboard, not the homepage", async () => {
    // Regression: the redirect used to run client-side in an effect, where
    // router.refresh() re-ran the onboarding page and its own redirect to "/"
    // won the race. The target was /welcome (a temporary landing page) until
    // the dashboard existed; it is /dashboard since 005ad23.
    expect(await call("Ahmed Ali")).toEqual({ redirectedTo: "/dashboard" });
  });

  it("stays put and reports the problem when the name is rejected", async () => {
    updateOwnName.mockResolvedValue({ ok: false, reason: "invalid" });
    expect(await call("A")).toEqual({ returned: { error: "invalid" } });
  });

  it("never redirects an unauthenticated caller (Server Actions are public)", async () => {
    updateOwnName.mockResolvedValue({ ok: false, reason: "unauthenticated" });
    expect(await call("Ahmed Ali")).toEqual({ returned: { error: "not_configured" } });
  });

  it("reports a write failure instead of pretending it worked", async () => {
    updateOwnName.mockResolvedValue({ ok: false, reason: "write_failed" });
    expect(await call("Ahmed Ali")).toEqual({ returned: { error: "provider_down" } });
  });
});
