import { authHeaders } from "./auth";
import { API_BASE_URL } from "./base";
let consent = false;
export function resetConsent() {
  consent = false;
}
export async function aiFetch(url: string, options: RequestInit) {
  if (!consent) {
    consent = window.confirm(
      "Send CV content, job details and any chat messages to OpenAI for AI assistance? Remove sensitive details first. This permission lasts until you reload. Manual editing and scoring work without AI.",
    );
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
