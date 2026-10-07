import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { extractPptx, PptxError } from "@/lib/ai/rag/extract/pptx";

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const runs = (...texts) =>
  texts.map((t) => `<a:r><a:t>${t}</a:t></a:r>`).join("");
const para = (...texts) => `<a:p>${runs(...texts)}</a:p>`;
const shape = (ph, ...paras) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:cNvSpPr/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ""}</p:nvPr></p:nvSpPr>` +
  `<p:txBody><a:bodyPr/>${paras.join("")}</p:txBody></p:sp>`;
const slideXml = (...shapes) =>
  `<?xml version="1.0"?><p:sld ${NS}><p:cSld><p:spTree>${shapes.join("")}</p:spTree></p:cSld></p:sld>`;
const notesXml = (text) =>
  `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>` +
  shape("sldImg") +
  shape("body", para(text)) +
  shape("sldNum", para("7")) +
  `</p:spTree></p:cSld></p:notes>`;
const rels = (items) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  items
    .map(
      ([id, type, target]) =>
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`,
    )
    .join("") +
  `</Relationships>`;

/** slides: [{ file, xml, notes? }] in PRESENTATION order. */
async function buildPptx(slides) {
  const zip = new JSZip();
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>` +
      slides
        .map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
        .join("") +
      `</p:sldIdLst></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    rels(slides.map((s, i) => [`rId${i + 1}`, "slide", `slides/${s.file}`])),
  );
  slides.forEach((s, i) => {
    zip.file(`ppt/slides/${s.file}`, s.xml);
    if (s.notes) {
      zip.file(
        `ppt/slides/_rels/${s.file}.rels`,
        rels([["rId1", "notesSlide", `../notesSlides/notesSlide${i + 1}.xml`]]),
      );
      zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`, notesXml(s.notes));
    }
  });
  return zip.generateAsync({ type: "nodebuffer" });
}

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
