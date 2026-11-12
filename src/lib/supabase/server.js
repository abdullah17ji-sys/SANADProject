import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/**
 * Server Supabase client bound to the request cookies.
 *
 * Next.js 16: `cookies()` is async, and cookies may only be *written* from a
 * Server Action or Route Handler. During Server Component render the write
 * throws, so `setAll` swallows it deliberately — `src/proxy.js` performs the
 * real refresh on every request.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called during Server Component render — expected. proxy.js refreshes.
          }
        },
      },
    },
  );
}

/**
 * The authorisation primitive. `getUser()` revalidates the JWT with the auth
 * server; `getSession()` only decodes the cookie and would accept a forgery.
 * Never swap this for getSession() in server code.
 */
export async function getAuthenticatedUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data?.user ?? null;
}
