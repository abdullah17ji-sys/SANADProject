import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { buildPptx, para, shape, slideXml } from "./fixtures/pptx";
import { extractPptx, PptxError } from "@/lib/ai/rag/extract/pptx";

describe("extractPptx", () => {
  it("extracts title, body and speaker notes per slide", async () => {
    const buf = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape("ctrTitle", para("Cell ", "Biology")),
          shape(null, para("Mitochondria make ATP.")),
        ),
        notes: "Mention the Krebs cycle",
      },
    ]);
    const { pages, slideCount } = await extractPptx(buf);
    expect(slideCount).toBe(1);
    expect(pages).toEqual([
      {
        number: 1,
        title: "Cell Biology",
        text: "Cell Biology\nMitochondria make ATP.\nNotes: Mention the Krebs cycle",
      },
    ]);
  });

  it("follows presentation order, not file names", async () => {
    const buf = await buildPptx([
      { file: "slide2.xml", xml: slideXml(shape("title", para("First"))) },
      { file: "slide1.xml", xml: slideXml(shape("title", para("Second"))) },
    ]);
    const { pages } = await extractPptx(buf);
    expect(pages.map((p) => [p.number, p.title])).toEqual([
      [1, "First"],
      [2, "Second"],
    ]);
  });

  it("reads Arabic text, line breaks, and drops slide-number / footer placeholders", async () => {
    const buf = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape("title", para("الخلية")),
          shape(
            null,
            `<a:p><a:r><a:t>سطر أول</a:t></a:r><a:br/><a:r><a:t>سطر ثان</a:t></a:r></a:p>`,
          ),
          shape("sldNum", para("12")),
          shape("ftr", para("Company footer")),
        ),
      },
    ]);
    const { pages } = await extractPptx(buf);
    expect(pages[0].text).toBe("الخلية\nسطر أول\nسطر ثان");
  });

  it("collapses line breaks inside a title", async () => {
    const buf = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape(
            "title",
            `<a:p><a:r><a:t>Unit 1</a:t></a:r><a:br/><a:r><a:t>Intro</a:t></a:r></a:p>`,
          ),
        ),
      },
    ]);
    expect((await extractPptx(buf)).pages[0].title).toBe("Unit 1 Intro");
  });

  it("decodes XML entities", async () => {
    const buf = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(shape(null, para("R&amp;D &lt;10&gt;"))),
      },
    ]);
    expect((await extractPptx(buf)).pages[0].text).toBe("R&D <10>");
  });

  it("renders tables row by row and reads grouped shapes", async () => {
    const cell = (t) =>
      `<a:tc><a:txBody><a:bodyPr/>${para(t)}</a:txBody></a:tc>`;
    const table =
      `<p:graphicFrame><a:graphic><a:graphicData><a:tbl>` +
      `<a:tr>${cell("Organelle")}${cell("Role")}</a:tr>` +
      `<a:tr>${cell("Nucleus")}${cell("DNA")}</a:tr>` +
      `</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const group = `<p:grpSp>${shape(null, para("Inside group"))}</p:grpSp>`;
    const buf = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(shape("title", para("T")), table, group),
      },
    ]);
    expect((await extractPptx(buf)).pages[0].text).toBe(
      "T\nOrganelle | Role\nNucleus | DNA\nInside group",
    );
  });

  it("keeps empty slides as empty pages so numbering matches the deck", async () => {
    const buf = await buildPptx([
      { file: "slide1.xml", xml: slideXml() },
      { file: "slide2.xml", xml: slideXml(shape("title", para("Real"))) },
    ]);
    const { pages } = await extractPptx(buf);
    expect(pages.map((p) => [p.number, p.text])).toEqual([
      [1, ""],
      [2, "Real"],
    ]);
  });

  it("rejects files that are not a pptx", async () => {
    await expect(extractPptx(Buffer.from("not a zip"))).rejects.toMatchObject({
      name: "PptxError",
      reason: "invalid",
    });
    const zip = new JSZip();
    zip.file("hello.txt", "hi");
    await expect(
      extractPptx(await zip.generateAsync({ type: "nodebuffer" })),
    ).rejects.toBeInstanceOf(PptxError);
  });
});
