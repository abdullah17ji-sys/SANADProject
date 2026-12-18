import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Tag } from "@/components/ui/tag";
import { SectionHead } from "@/components/ui/section-head";
import { StatsRow } from "@/components/ui/stats-row";
import { ProgressBar, StepBar } from "@/components/ui/progress";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import {
  EmptyCard,
  InlineError,
  SkeletonRow,
  Toast,
} from "@/components/ui/states";
import { ProgressBar as LegacyProgressBar } from "@/components/courses/progress-bar";

const html = (el) => renderToStaticMarkup(el);
const count = (text, needle) => text.split(needle).length - 1;

describe("Button", () => {
  it("renders a 44px type=button by default", () => {
    const out = html(h(Button, null, "Save"));
    expect(out).toMatch(/^<button/);
    expect(out).toContain('type="button"');
    expect(out).toContain("min-h-11");
    expect(out).toContain("Save");
  });

  it("renders a link when given href", () => {
    const out = html(h(Button, { href: "/dashboard/courses/new" }, "New"));
    expect(out).toMatch(/^<a/);
    expect(out).toContain('href="/dashboard/courses/new"');
  });

  it("has a distinct look for each kind", () => {
    const kinds = ["gold", "green", "outline", "dark"].map((kind) =>
      html(h(Button, { kind }, "x")),
    );
    expect(new Set(kinds).size).toBe(4);
    expect(kinds[0]).toContain("bg-warm");
    expect(kinds[1]).toContain("bg-surface-green");
    expect(kinds[2]).toContain("border-2");
    expect(kinds[3]).toContain("bg-ink");
  });

  it("keeps gold text dark in both themes (warm-foreground, not ink)", () => {
    const out = html(h(Button, { kind: "gold" }, "x"));
    expect(out).toContain("text-warm-foreground");
    expect(out).not.toMatch(/\btext-ink\b/);
  });

  it("gives the green kind a hover colour that differs from its fill", () => {
    expect(html(h(Button, { kind: "green" }, "x"))).toContain(
      "hover:bg-green-deep",
    );
  });

  it("renders a disabled link as a non-focusable span", () => {
    const out = html(h(Button, { href: "/x", disabled: true }, "x"));
    expect(out).toMatch(/^<span/);
    expect(out).toContain('aria-disabled="true"');
    expect(out).not.toContain("href");
  });

  it("marks itself as a green surface so the focus ring turns white", () => {
    const out = html(h(Button, { kind: "outline", surface: "green" }, "x"));
    expect(out).toContain('data-surface="green"');
    expect(out).toContain("text-white");
  });

  it("does not let callers override its own semantics", () => {
    const out = html(
      h(Pill, { href: "/x", active: true, "aria-current": undefined }, "x"),
    );
    expect(out).toContain('aria-current="page"');
  });

  it("passes type and disabled through", () => {
    const out = html(h(Button, { type: "submit", disabled: true }, "Go"));
    expect(out).toContain('type="submit"');
    expect(out).toContain("disabled");
  });
});

describe("Pill", () => {
  it("marks the active nav link with aria-current=page", () => {
    const out = html(h(Pill, { href: "/dashboard", active: true }, "Home"));
    expect(out).toMatch(/^<a/);
    expect(out).toContain('aria-current="page"');
    expect(out).toContain("min-h-11");
  });

  it("leaves aria-current off inactive links", () => {
    const out = html(h(Pill, { href: "/dashboard" }, "Home"));
    expect(out).not.toContain("aria-current");
  });

  it("renders a filter pill as a pressed toggle button", () => {
    const on = html(h(Pill, { active: true }, "All"));
    const off = html(h(Pill, { active: false }, "All"));
    expect(on).toMatch(/^<button/);
    expect(on).toContain('aria-pressed="true"');
    expect(off).toContain('aria-pressed="false"');
  });

  it("shows the active state by shape on light surfaces, not colour alone", () => {
    const on = html(h(Pill, { active: true }, "All"));
    const off = html(h(Pill, { active: false }, "All"));
    expect(off).toContain("border");
    expect(on).toContain("bg-ink");
  });

  it("uses a gold fill with theme-constant dark text for the active pill on green", () => {
    const out = html(
      h(Pill, { href: "/x", active: true, surface: "green" }, "x"),
    );
    expect(out).toContain("bg-warm");
    expect(out).toContain("text-warm-foreground");
  });

  it("marks green pills as a green surface for the white focus ring", () => {
    const out = html(h(Pill, { href: "/x", surface: "green" }, "x"));
    expect(out).toContain('data-surface="green"');
  });
});

describe("Tag", () => {
  it("is a plain span, not a control", () => {
    const out = html(h(Tag, { tone: "gold" }, "Published"));
    expect(out).toMatch(/^<span/);
    expect(out).not.toContain("<button");
    expect(out).not.toContain("tabindex");
    expect(out).toContain("text-gold-text");
  });
});

describe("SectionHead", () => {
  it("renders an h2 with a 3px rule by default", () => {
    const out = html(h(SectionHead, { title: "Courses" }));
    expect(out).toContain("<h2");
    expect(out).toContain("border-b-[3px]");
    expect(out).toContain("font-display");
  });

  it("allows another heading level", () => {
    expect(html(h(SectionHead, { title: "x", as: "h3" }))).toContain("<h3");
  });

  it("renders an optional link with at least a 24px target", () => {
    const out = html(
      h(SectionHead, {
        title: "Courses",
        link: { href: "/dashboard/courses", label: "All courses" },
      }),
    );
    expect(out).toContain('href="/dashboard/courses"');
    expect(out).toContain("min-h-6");
    expect(out).toContain("All courses");
  });
});

describe("StatsRow", () => {
  const items = [
    { value: "12", label: "Enrolments", hint: "6 students in 3 courses" },
    { value: "72%", label: "Average quiz score" },
  ];

  it("renders a description list with one group per stat", () => {
    const out = html(h(StatsRow, { items }));
    expect(out).toMatch(/^<dl/);
    expect(count(out, "<dt")).toBe(2);
    expect(out).toContain("Enrolments");
    expect(out).toContain("6 students in 3 courses");
  });

  it("puts the label text in a dt so it does not rely on colour", () => {
    const out = html(h(StatsRow, { items }));
    expect(out).toMatch(/<dt[^>]*>Enrolments<\/dt>/);
  });

  it("divides stats with logical hairlines", () => {
    const out = html(h(StatsRow, { items }));
    expect(out).toContain("sm:border-s");
  });
});

describe("ProgressBar", () => {
  it("exposes progressbar semantics with a clamped value", () => {
    const out = html(
      h(ProgressBar, { percent: 140, label: "Course progress" }),
    );
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="100"');
    expect(out).toContain('aria-valuemin="0"');
    expect(out).toContain('aria-valuemax="100"');
    expect(out).toContain('aria-label="Course progress"');
  });

  it("sizes the fill with inline-size so RTL fills from the right", () => {
    const out = html(h(ProgressBar, { percent: 40, label: "x" }));
    expect(out).toContain("inline-size:40%");
    expect(out).not.toMatch(/[^-]width:40%/);
  });

  it("uses the deep green track and a gold fill on green surfaces", () => {
    const out = html(
      h(ProgressBar, { percent: 10, label: "x", surface: "green" }),
    );
    expect(out).toContain("bg-green-deep");
    expect(out).toContain("bg-warm");
  });

  it("defaults to a primary fill on light, which keeps 3:1 in dark mode too", () => {
    const out = html(h(ProgressBar, { percent: 10, label: "x" }));
    expect(out).toContain("bg-primary");
    expect(out).not.toContain("bg-warm");
  });

  it("keeps its role and value when callers pass extra props", () => {
    const out = html(
      h(ProgressBar, {
        percent: 30,
        label: "x",
        role: "img",
        "aria-valuenow": 99,
      }),
    );
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="30"');
  });

  it("stays visible in forced-colours mode", () => {
    expect(html(h(ProgressBar, { percent: 30, label: "x" }))).toContain(
      "forced-colors:bg-[CanvasText]",
    );
  });

  it("keeps the old import path working", () => {
    expect(LegacyProgressBar).toBe(ProgressBar);
  });
});

describe("StepBar", () => {
  it("renders one segment per step with its state", () => {
    const out = html(
      h(StepBar, { total: 5, done: 1, current: 1, label: "Question 2 of 5" }),
    );
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Question 2 of 5"');
    expect(count(out, 'data-state="done"')).toBe(1);
    expect(count(out, 'data-state="current"')).toBe(1);
    expect(count(out, 'data-state="todo"')).toBe(3);
  });

  it("shows state by shape: todo is an outline, current is taller", () => {
    const out = html(h(StepBar, { total: 2, done: 0, current: 0, label: "x" }));
    const todo = out.match(/<span[^>]*data-state="todo"[^>]*>/)[0];
    const current = out.match(/<span[^>]*data-state="current"[^>]*>/)[0];
    expect(todo).toContain("border");
    expect(todo).toContain("bg-transparent");
    expect(current).toContain("h-3");
    expect(todo).not.toContain("h-3");
  });
});

describe("CrenellatedEdge", () => {
  it("is decorative and hidden from assistive tech", () => {
    const out = html(h(CrenellatedEdge));
    expect(out).toMatch(/^<svg/);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('focusable="false"');
  });

  it("takes an inline colour so it can match an academy's bar", () => {
    const out = html(h(CrenellatedEdge, { style: { color: "#1a237e" } }));
    expect(out).toContain("color:#1a237e");
  });

  it("mirrors in RTL", () => {
    expect(html(h(CrenellatedEdge))).toContain("rtl:-scale-x-100");
    expect(html(h(CrenellatedEdge, { orientation: "vertical" }))).toContain(
      "rtl:-scale-x-100",
    );
  });

  it("draws the Figma tooth: a 36px repeat, 28px deep", () => {
    const horizontal = html(h(CrenellatedEdge));
    const vertical = html(h(CrenellatedEdge, { orientation: "vertical" }));
    expect(horizontal).toContain('width="36"');
    expect(horizontal).toContain('height="28"');
    expect(vertical).toContain('height="36"');
    expect(vertical).toContain('width="28"');
  });

  it("gives each instance its own pattern id", () => {
    const out = html(h("div", null, h(CrenellatedEdge), h(CrenellatedEdge)));
    const ids = [...out.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe("states", () => {
  it("EmptyCard shows a title, body and action", () => {
    const out = html(
      h(EmptyCard, {
        title: "No courses yet",
        body: "Create your first course.",
        action: h(Button, { href: "/new" }, "New course"),
      }),
    );
    expect(out).toContain("No courses yet");
    expect(out).toContain("Create your first course.");
    expect(out).toContain('href="/new"');
  });

  it("SkeletonRow is hidden from assistive tech and respects reduced motion", () => {
    const out = html(h(SkeletonRow, { lines: 3 }));
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("motion-safe:animate-pulse");
  });

  it("InlineError is an alert", () => {
    const out = html(h(InlineError, null, "Could not save."));
    expect(out).toContain('role="alert"');
    expect(out).toContain("Could not save.");
  });

  it("Toast is a polite status with a labelled 44px dismiss button", () => {
    const out = html(
      h(Toast, { onDismiss: () => {}, dismissLabel: "Dismiss" }, "Saved"),
    );
    expect(out).toContain('role="status"');
    expect(out).toContain('aria-label="Dismiss"');
    expect(out).toContain("min-h-11");
  });

  it("Toast has no dismiss button without onDismiss", () => {
    expect(html(h(Toast, null, "Saved"))).not.toContain("<button");
  });
});
