import { API_BASE_URL } from "./api/base";
import type { StructuredCv } from "./types/cv";

export interface TextEdit {
  text: string;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
}
export interface Block {
  id: string;
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
  original: TextEdit;
  fitted: number | null;
}
export interface Preview {
  blocks: Block[];
  pages: number;
  image: string;
  width: number;
  height: number;
  overflow: string[];
}
export interface Original {
  file: File;
  blocks: Block[];
  edits: Record<string, TextEdit>;
  active: boolean;
  separate: boolean;
}
export function content(pdf: Original) {
  return pdf.blocks.map((b) => (pdf.edits[b.id] ?? b.original).text).join("\n");
}
async function request(
  file: File,
  edits: Original["edits"],
  page: number,
  download: boolean,
  signal?: AbortSignal,
) {
  const form = new FormData();
  form.append("cv_file", file);
  form.append("edits", JSON.stringify(edits));
  form.append("page", String(page));
  form.append("export", String(download));
  const response = await fetch(API_BASE_URL + "/api/cv/original", {
    method: "POST",
    body: form,
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "Could not render the original PDF. Try a Joblyst template.",
    );
  }
  return response;
}
const firstPage = new WeakMap<File, Preview>();
export async function preview(
  file: File,
  edits: Original["edits"],
  page: number,
  signal?: AbortSignal,
): Promise<Preview> {
  const initial = page === 0 && !Object.keys(edits).length;
  const cached = firstPage.get(file);
  if (initial && cached) return cached;
  const result: Preview = await (
    await request(file, edits, page, false, signal)
  ).json();
  if (initial) firstPage.set(file, result);
  return result;
}
export async function download(pdf: Original) {
  const response = await request(pdf.file, pdf.edits, 0, true);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = "Joblyst-CV.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// Sync exact, unique text matches only. Repeated dates, partial lines and
// structural changes have no reliable counterpart in the other layout.
function clean(value: string) {
  return value
    .replace(/^[•▪‣]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}
function adjusted(old: string, next: string) {
  return (old.match(/^[•▪‣]\s*/)?.[0] ?? "") + next.replace(/^[•▪‣]\s*/, "");
}
function transform(value: unknown, fn: (v: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => transform(v, fn));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, transform(v, fn)]),
    );
  return value;
}
export function editBlock(
  pdf: Original,
  cv: StructuredCv | null,
  block: Block,
  edit: TextEdit,
) {
  const before = (pdf.edits[block.id] ?? block.original).text;
  const next = { ...pdf, edits: { ...pdf.edits, [block.id]: edit } };
  if (before === edit.text) return { pdf: next, cv };
  let matches = 0;
  const updated = transform(cv, (value) => {
    if (clean(value) !== clean(before) || !clean(before)) return value;
    matches++;
    return adjusted(value, edit.text);
  }) as StructuredCv | null;
  if (
    matches === 1 &&
    pdf.blocks.filter(
      (b) => clean((pdf.edits[b.id] ?? b.original).text) === clean(before),
    ).length === 1
  )
    return { pdf: next, cv: updated };
  return { pdf: { ...next, separate: true }, cv };
}
export function syncTemplate(
  pdf: Original,
  previous: StructuredCv,
  next: StructuredCv,
) {
  const edits = { ...pdf.edits };
  let separate = pdf.separate;
  function visit(old: unknown, value: unknown) {
    if (old === value) return;
    if (typeof old === "string" && typeof value === "string" && clean(old)) {
      const matches = pdf.blocks.filter(
        (b) => clean((pdf.edits[b.id] ?? b.original).text) === clean(old),
      );
      let count = 0;
      transform(previous, (v) => {
        if (clean(v) === clean(old)) count++;
        return v;
      });
      if (matches.length === 1 && count === 1 && !/<[^>]*>/.test(value)) {
        const b = matches[0],
          source = pdf.edits[b.id] ?? b.original;
        edits[b.id] = { ...source, text: adjusted(source.text, value) };
      } else separate = true;
    } else if (
      old &&
      value &&
      typeof old === "object" &&
      typeof value === "object"
    ) {
      if (
        Array.isArray(old) &&
        Array.isArray(value) &&
        old.length !== value.length
      ) {
        separate = true;
        return;
      }
      for (const [key, child] of Object.entries(old))
        visit(child, (value as Record<string, unknown>)[key]);
    } else separate = true;
  }
  visit(previous, next);
  return { ...pdf, edits, separate };
}
