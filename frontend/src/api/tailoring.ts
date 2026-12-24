import { API_BASE_URL } from "./base";
import { aiFetch } from "./usage";
import type {
  BulletRewriteResponse,
  TailoringResponse,
} from "../types/analysis";
import type { StructuredCv } from "../types/cv";

interface TailoringRequest {
  cvText: string;
  jobDescription: string;
}

interface BulletRewriteRequest {
  action?: "improve" | "tailor" | "shorten";
  bullet: string;
  cvContext: string;
  jobDescription: string;
}

export interface CvConversationMessage {
  role: "user" | "assistant";
  content: string;
}

interface CvConversationRequest<T> {
  cv: T;
  jobDescription: string;
  messages: CvConversationMessage[];
}

interface CvConversationResponse<T> {
  reply: string;
  structured_cv: T;
}

export async function generateTailoringSuggestions({
  cvText,
  jobDescription,
}: TailoringRequest): Promise<TailoringResponse> {
  const response = await aiFetch(`${API_BASE_URL}/api/tailoring`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      cv_text: cvText,
      job_description: jobDescription,
    }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "AI tailoring suggestions could not be generated.",
    );
  }

  return response.json() as Promise<TailoringResponse>;
}

export async function rewriteBullet({
  action,
  bullet,
  cvContext,
  jobDescription,
}: BulletRewriteRequest): Promise<BulletRewriteResponse> {
  const response = await aiFetch(`${API_BASE_URL}/api/tailoring/bullet`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action,
      bullet,
      cv_context: cvContext,
      job_description: jobDescription,
    }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "AI bullet rewrite could not be generated.",
    );
  }

  const data = (await response.json()) as { rewritten_bullet: string };

  return {
    rewrittenBullet: data.rewritten_bullet,
  };
}

export async function converseAboutCv<
  T extends StructuredCv | { description: string } = StructuredCv,
>({
  cv,
  jobDescription,
  messages,
}: CvConversationRequest<T>): Promise<{
  reply: string;
  cv: T;
}> {
  const original = "personalInfo" in cv ? cv as StructuredCv : undefined;
  const requestCv = original
    ? {...original,personalInfo:{...original.personalInfo,photoUrl:null}}
    : cv;
  const response = await aiFetch(`${API_BASE_URL}/api/tailoring/conversation`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structured_cv: requestCv,
      job_description: jobDescription,
      messages: messages.slice(-8),
    }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "The CV could not be updated from this conversation.",
    );
  }

  const data = (await response.json()) as CvConversationResponse<T>;

  return {
    reply: data.reply,
    cv: (original && "personalInfo" in data.structured_cv
      ? {...data.structured_cv,personalInfo:{
          ...(data.structured_cv as StructuredCv).personalInfo,
          photoUrl:original.personalInfo.photoUrl,
        }}
      : data.structured_cv) as T,
  };
}
