import JSZip from "jszip";

/** Builds small .pptx files in memory for the PPTX extractor and ingestion tests. */

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

export const runs = (...texts) =>
  texts.map((t) => `<a:r><a:t>${t}</a:t></a:r>`).join("");
export const para = (...texts) => `<a:p>${runs(...texts)}</a:p>`;
export const shape = (ph, ...paras) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:cNvSpPr/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ""}</p:nvPr></p:nvSpPr>` +
  `<p:txBody><a:bodyPr/>${paras.join("")}</p:txBody></p:sp>`;
export const slideXml = (...shapes) =>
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
export async function buildPptx(slides) {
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
