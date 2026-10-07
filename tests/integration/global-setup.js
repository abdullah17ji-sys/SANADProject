import { execSync } from "node:child_process";

/**
 * Reads the local stack's URL and keys from `supabase status` (local demo keys, never the
 * cloud project's) and hands them to the tests. Provides null when the stack is not running,
 * so the suites skip instead of failing.
 */
export default function setup({ provide }) {
  let local = null;
  try {
    const status = JSON.parse(
      execSync("supabase status -o json", {
        stdio: ["ignore", "pipe", "ignore"],
      }).toString(),
    );
    if (
      status.API_URL?.includes("127.0.0.1") ||
      status.API_URL?.includes("localhost")
    ) {
      local = {
        url: status.API_URL,
        anonKey: status.ANON_KEY,
        serviceRoleKey: status.SERVICE_ROLE_KEY,
      };
    }
  } catch {
    // stack not running
  }
  if (!local)
    console.warn(
      "[integration] local Supabase is not running — run `supabase start`. Skipping.",
    );
  provide("supabase", local);
}
