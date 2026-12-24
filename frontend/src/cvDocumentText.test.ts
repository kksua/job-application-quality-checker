import {test,expect} from "vitest";
import {readCvPreviewText} from "./cvDocumentText";

test("visible document extraction preserves separate bullets and prose boundaries",()=>{
  const root=document.createElement("div");
  root.innerHTML='<header><h2>Maya Perera</h2></header><section><h3>Profile</h3><p>First paragraph.</p><p>Second paragraph.</p></section><section><h3>Experience</h3><ul><li>Built <strong>12 components</strong>.</li><li>Added 35 tests.</li></ul></section>';
  const before=root.innerHTML;
  const text=readCvPreviewText(root);
  expect(text).toContain("First paragraph.\n\nSecond paragraph.");
  expect(text).toContain("- Built 12 components.\n- Added 35 tests.");
  expect(root.innerHTML).toBe(before);
});

test("analysis text excludes editor controls and decorative content",()=>{
  const root=document.createElement("div");
  root.innerHTML='<p>Reduced time from 8 minutes to 3 minutes.</p><button>Rewrite with AI</button><span aria-hidden="true">Decorative text</span>';
  expect(readCvPreviewText(root)).toBe("Reduced time from 8 minutes to 3 minutes.");
});

test("contact and skills lists are not serialized as experience bullets",()=>{
  const root=document.createElement("div");
  root.innerHTML='<header class="cv-preview-header"><h2>Maya Perera</h2><ul><li>maya@example.com</li><li>Paris, France</li></ul></header><section data-section="experience"><h3>Experience</h3><ul><li>Built 12 components.</li><li>Added 35 tests.</li></ul></section><section data-section="skills"><h3>Skills</h3><ul><li>React</li><li>Python</li></ul></section>';
  const text=readCvPreviewText(root);
  expect(text.split("\n").filter(line=>line.startsWith("- "))).toEqual(["- Built 12 components.","- Added 35 tests."]);
  expect(text).toContain("maya@example.com");expect(text).toContain("React");
});
