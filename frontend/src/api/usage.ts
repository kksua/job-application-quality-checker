import { askConfirmation } from "../confirmation";
import { authHeaders } from "./auth";
import { API_BASE_URL } from "./base";
let consent = false;
export function resetConsent() {
  consent = false;
}
export async function aiFetch(url: string, options: RequestInit) {
  if (!consent) {
    consent = await askConfirmation({
      section: "AI assistance",
      title: "Share your CV with OpenAI?",
      detail:
        "AI assistance sends CV content, job details and chat messages to OpenAI. Remove sensitive details first. Permission lasts until you reload or change accounts. You can still edit and score your CV without AI.",
      action: "Allow AI",
    });
    if (!consent) throw new Error("AI request cancelled.");
  }
  try {
    return await fetch(url, {
      ...options,
      headers: await authHeaders(options.headers),
      credentials: "include",
    });
  } finally {
    window.dispatchEvent(new Event("ai-usage"));
  }
}
export async function getUsage(): Promise<{
  available: boolean;
  remaining: number;
  limit: number;
}> {
  const result = await fetch(API_BASE_URL + "/api/ai/usage", {
    credentials: "include",
    cache: "no-store",
    headers: await authHeaders(),
  });
  if (!result.ok) throw new Error("Unavailable");
  return result.json();
}
