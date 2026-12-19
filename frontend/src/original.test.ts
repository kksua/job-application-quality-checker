import { describe, expect, test } from "vitest";
import {
  content,
  editBlock,
  syncTemplate,
  type Block,
  type Original,
} from "./original";
import type { StructuredCv } from "./types/cv";

const title: Block = {
  id: "0-0",
  page: 0,
  left: 50,
  top: 60,
  width: 130,
  height: 20,
  fitted: null,
  original: {
    text: "Data Engineer",
    size: 12,
    bold: true,
    italic: false,
    align: "left",
    color: "#222222",
  },
};
const pdf: Original = {
  file: new File([], "source.pdf"),
  blocks: [title],
  active: true,
  separate: false,
  edits: {},
};
const cv: StructuredCv = {
  headline: "Data Engineer",
  summary: null,
  personalInfo: {
    fullName: "Alex Example",
    email: null,
    phone: null,
    location: null,
    linkedin: null,
    github: null,
    portfolio: null,
    photoUrl: null,
  },
  education: [],
  experience: [],
  languages: [],
  certifications: [],
  projects: [],
  awards: [],
  skillGroups: [],
};

describe("Original CV edits", () => {
  test("synchronizes unique text in both directions without resetting formatting", () => {
    const edited = editBlock(pdf, cv, title, {
      ...title.original,
      text: "Data Scientist",
      color: "#cc00dd",
    });
    expect(edited.cv?.headline).toBe("Data Scientist");
    expect(content(pdf)).toBe("Data Engineer");
    const next = syncTemplate(edited.pdf, edited.cv!, {
      ...cv,
      headline: "Analyst",
    });
    expect(content(next)).toBe("Analyst");
    expect(next.edits["0-0"].color).toBe("#cc00dd");
  });
  test("keeps ambiguous changes local to each design", () => {
    const duplicate = { ...pdf, blocks: [title, { ...title, id: "0-1" }] };
    const edited = editBlock(duplicate, cv, title, {
      ...title.original,
      text: "Analyst",
    });
    expect(edited.cv).toBe(cv);
    expect(edited.pdf.separate).toBe(true);
    expect(content(edited.pdf)).toBe("Analyst\nData Engineer");
    expect(
      content(syncTemplate(duplicate, cv, { ...cv, headline: "Analyst" })),
    ).toBe(content(duplicate));
  });
  test("supports unparsed PDFs and keeps formatting changes out of scores", () => {
    const edit = editBlock(pdf, null, title, {
      ...title.original,
      italic: true,
    });
    expect(content(edit.pdf)).toBe(content(pdf));
    expect(edit.cv).toBeNull();
    expect(edit.pdf.separate).toBe(false);
  });
});
