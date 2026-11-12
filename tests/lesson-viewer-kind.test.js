import { describe, it, expect } from "vitest";
import { viewerKind } from "@/lib/learning/viewer-kind";

describe("viewerKind", () => {
  it("shows PowerPoint as slides, never in a frame (a frame would download it)", () => {
    expect(viewerKind({ type: "presentation", fileName: "a.pptx" })).toBe(
      "slides",
    );
    expect(
      viewerKind({
        type: "document",
        fileName: "upload",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    ).toBe("slides");
  });

  it("trusts the file over the label", () => {
    expect(viewerKind({ type: "video", fileName: "notes.pdf" })).toBe("pdf");
    expect(viewerKind({ type: "document", fileName: "scan.PNG" })).toBe(
      "image",
    );
    expect(viewerKind({ type: "other", fileName: "clip.mp4" })).toBe("video");
  });

  it("offers anything else as a download", () => {
    expect(viewerKind({ type: "document", fileName: "essay.docx" })).toBe(
      "file",
    );
    expect(viewerKind({ type: "presentation", fileName: "old.ppt" })).toBe(
      "file",
    );
    expect(viewerKind({ type: "document" })).toBe("file");
    expect(viewerKind({ type: "pdf" })).toBe("pdf");
  });
});
