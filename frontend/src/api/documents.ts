import type { SupabaseClient } from "@supabase/supabase-js";
import type { Layout } from "../CvPreview";
import type { Original } from "../original";
import type { StructuredCv } from "../types/cv";
import type { AnalysisResponse } from "../types/analysis";

export interface Snapshot {
  cvText: string;
  jobDescription: string;
  analysis: AnalysisResponse;
  pdf?: Original;
  // Retain the upload even for PDFs that can only be edited in a template.
  sourceFile?: File;
  cv: StructuredCv | null;
  original: StructuredCv | null;
  layout?: Layout;
  updatedScore?: number;
}
export interface Card {
  id: string;
  name: string;
  revision: number;
  created_at: string;
  updated_at: string;
  match_score: number;
  updated_score: number | null;
  thumbnail: string | null;
  pdf_path: string | null;
  state: "uploading" | "ready" | "deleting";
}
export const limit = 5;
const fields =
  "id,name,revision,created_at,updated_at,match_score,updated_score,thumbnail,pdf_path,state";
const conflict =
  "This CV changed elsewhere. Reopen it from My CVs or save your edits as a copy.";

// PostgreSQL jsonb can return keys in a different order than the editor.
export function stableKey(value: unknown) {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(
      Object.keys(item)
        .sort()
        .map((key) => [key, item[key]]),
    );
  });
}

export function encode(s: Snapshot) {
  const { pdf } = s;
  return {
    cv_text: s.cvText,
    job_description: s.jobDescription,
    structured_cv: s.cv,
    original_cv: s.original,
    layout: s.layout ?? null,
    analysis: s.analysis,
    match_score: s.analysis.match_score,
    updated_score: s.updatedScore ?? null,
    pdf_state: pdf
      ? {
          filename: pdf.file.name,
          blocks: pdf.blocks,
          edits: pdf.edits,
          active: pdf.active,
          separate: pdf.separate,
        }
      : s.sourceFile
        ? { filename: s.sourceFile.name, templateOnly: true }
        : null,
  };
}

function check(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (error.message.includes("CV_LIMIT"))
    throw new Error("You have 5 saved CVs. Delete one before saving another.");
  if (error.code === "PGRST205" || error.code === "42P01")
    throw new Error(
      "My CVs needs the Supabase setup. Your open CV is still available.",
    );
  throw new Error(
    "Could not reach your CVs. Check your connection and account, then retry.",
  );
}

export function documents(client: SupabaseClient, owner: string) {
  const table = () => client.from("saved_cvs");
  const bucket = () => client.storage.from("cv-files");
  async function list(): Promise<Card[]> {
    const { data, error } = await table()
      .select(fields)
      .eq("user_id", owner)
      .order("updated_at", { ascending: false });
    check(error);
    return data ?? [];
  }
  async function update(
    card: Card,
    changes: Partial<ReturnType<typeof encode>> &
      Partial<Pick<Card, "name" | "thumbnail" | "state">>,
  ): Promise<Card> {
    const { data, error } = await table()
      .update(changes)
      .eq("user_id", owner)
      .eq("id", card.id)
      .eq("revision", card.revision)
      .select(fields)
      .maybeSingle();
    check(error);
    if (!data) throw new Error(conflict);
    return data;
  }
  async function remove(card: Card) {
    // Keep a retriable row until the private object has been removed.
    const pending =
      card.state === "deleting"
        ? card
        : await update(card, { state: "deleting" });
    if (pending.pdf_path) {
      const { error } = await bucket().remove([pending.pdf_path]);
      check(error);
    }
    const { data, error } = await table()
      .delete()
      .eq("user_id", owner)
      .eq("id", card.id)
      .eq("revision", pending.revision)
      .select("id");
    check(error);
    if (!data?.length)
      throw new Error(
        "Deletion incomplete. Refresh My CVs and retry if the document is still listed.",
      );
  }
  async function create(
    name: string,
    snapshot: Snapshot,
    thumbnail: string | null,
  ): Promise<Card> {
    const id = crypto.randomUUID();
    const file = snapshot.pdf?.file ?? snapshot.sourceFile;
    const path = file ? owner + "/" + id + "/original.pdf" : null;
    const { data, error } = await table()
      .insert({
        ...encode(snapshot),
        name,
        thumbnail,
        id,
        user_id: owner,
        pdf_path: path,
      })
      .select(fields)
      .single();
    check(error);
    if (!data) throw new Error("Check My CVs before retrying this save.");
    if (!file || !path) return data;
    try {
      const result = await bucket().upload(path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
      check(result.error);
      return await update(data, { state: "ready" });
    } catch {
      // Revision guards protect a successful finalisation with a lost response.
      try {
        await remove(data);
      } catch {
        /* Dashboard exposes unfinished rows for cleanup. */
      }
      throw new Error(
        "PDF save interrupted. Check My CVs before trying again.",
      );
    }
  }
  async function read(card: Card): Promise<Snapshot> {
    const { data: row, error } = await table()
      .select("*")
      .eq("user_id", owner)
      .eq("id", card.id)
      .eq("revision", card.revision)
      .eq("state", "ready")
      .maybeSingle();
    check(error);
    if (!row) throw new Error(conflict);
    if (row.schema_version !== 1)
      throw new Error("This CV needs a newer version of Joblyst.");
    let pdf: Original | undefined;
    let sourceFile: File | undefined;
    if (row.pdf_path) {
      const { data, error } = await bucket().download(row.pdf_path);
      if (error || !data)
        throw new Error("Could not retrieve the original PDF. Try again.");
      const { filename, ...state } = row.pdf_state;
      sourceFile = new File([data], filename, { type: "application/pdf" });
      if (!state.templateOnly) pdf = { ...state, file: sourceFile };
    }
    return {
      cvText: row.cv_text,
      jobDescription: row.job_description,
      analysis: row.analysis,
      cv: row.structured_cv,
      original: row.original_cv,
      layout: row.layout ?? undefined,
      updatedScore: row.updated_score ?? undefined,
      pdf,
      sourceFile,
    };
  }
  return { list, create, read, update, remove };
}
export type Documents = ReturnType<typeof documents>;
