import type { SupabaseClient } from "@supabase/supabase-js";
import { API_BASE_URL } from "./base";

let verifiedId: string | undefined;
export function setVerifiedUser(id?: string) {
  verifiedId = id;
}

let connection: Promise<SupabaseClient | null> | undefined;
let client: SupabaseClient | null = null;

export function connect() {
  if (!connection) connection = load();
  return connection;
}
async function load() {
  const response = await fetch(API_BASE_URL + "/api/auth/config", {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("Cannot reach sign-in service.");
  const { url, publishableKey } = await response.json();
  if (!url || !publishableKey) return null;
  const { createClient } = await import("@supabase/supabase-js");
  client = createClient(url, publishableKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}
export async function authHeaders(original?: HeadersInit) {
  const headers = new Headers(original);
  if (client && verifiedId) {
    const expected = verifiedId;
    const { data, error } = await client.auth.getSession();
    if (error || expected !== verifiedId || data.session?.user.id !== expected)
      throw new Error("Sign in again to use your account.");
    headers.set("Authorization", "Bearer " + data.session.access_token);
  }
  return headers;
}
