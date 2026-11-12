"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Client-side session state for DISPLAY ONLY.
 *
 * Real authorisation happens on the server (getUser + RLS). Nothing here may
 * ever be the basis of an access decision — it exists so the header can show a
 * user menu instead of a login link.
 *
 * onAuthStateChange also keeps other tabs in step: signing out in one tab fires
 * SIGNED_OUT in the others, which flips this state and refreshes the router.
 */
const AuthContext = createContext({
  user: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) {
        setUser(data?.user ?? null);
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setLoading(false);
      if (event === "SIGNED_OUT" || event === "SIGNED_IN") router.refresh();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const value = useMemo(
    () => ({
      user,
      loading,
      async signOut() {
        // Server route, not the browser client: clearing the auth cookies is a
        // cookie write, which Next.js 16 only allows in a Route Handler.
        try {
          await fetch("/api/auth/signout", { method: "POST" });
        } catch {
          // Even if the network call fails, drop local state so the UI is not
          // stuck looking signed in.
        }
        setUser(null);
        router.replace("/");
        router.refresh();
      },
    }),
    [user, loading, router],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
