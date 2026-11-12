import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role client. BYPASSES ALL RLS.
 *
 * Server-only. Reachable from the OTP bridge and from the RAG ingestion worker
 * (src/repositories/ingestion-repository.js), which runs without a user session;
 * both authorize the user before using it. It is never imported by a client
 * component, and the key has no NEXT_PUBLIC_ prefix so it cannot be inlined into
 * a browser bundle. The runtime guard below turns a mistaken
 * client import into a loud crash rather than a silent key leak.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "supabase/admin.js was imported in the browser — never do this.",
  );
}

export class AdminUnavailableError extends Error {
  constructor() {
    super("SUPABASE_SERVICE_ROLE_KEY is not configured");
    this.name = "AdminUnavailableError";
  }
}

export function isAdminConfigured() {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new AdminUnavailableError();

  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
