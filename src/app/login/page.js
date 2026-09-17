import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { AuthCardLayout } from "@/components/auth/auth-card-layout";

export const metadata = {
  title: "Sign in | SANAD",
};

// Auth pages are per-request by nature: the form reads searchParams (?next,
// ?error) and must never be served from a cache. Prerendering it also breaks
// next-intl context during the useSearchParams bailout (ENVIRONMENT_FALLBACK).
export const dynamic = "force-dynamic";

/**
 * Signed-in visitors are bounced away by src/proxy.js before they get here,
 * so this page only ever renders for signed-out users.
 *
 * LoginForm reads searchParams, which Next.js 16 requires to sit inside a
 * Suspense boundary.
 */
export default function LoginPage() {
  return (
    <AuthCardLayout>
      <Suspense
        fallback={
          <div className="h-80 w-full animate-pulse rounded-xl bg-paper-sunken" />
        }
      >
        <LoginForm variant="card" />
      </Suspense>
    </AuthCardLayout>
  );
}
