import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  academyUrl,
  requestHost,
  rootDomain,
  siteRoot,
  slugFromHost,
} from "@/lib/academies/url";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { isAcademyStudentJoin } from "@/lib/academies/public-page";
import { sessionIsCurrent } from "@/lib/auth/active-session";

/**
 * Next.js 16 renamed `middleware.js` to `proxy.js`. The runtime is Node.js and
 * cannot be changed. (Verified in node_modules/next/dist/docs — every Supabase
 * tutorial written for Next 15 or earlier names this file middleware.js.)
 *
 * Responsibilities, in order of importance:
 *   1. Refresh the Supabase session cookie on every request.
 *   2. Optimistic routing only — bounce signed-out users away from protected
 *      pages and signed-in users away from the auth pages.
 *
 * This is NOT the security boundary. Per the Next.js auth guide, real checks
 * belong next to the data. Pages and route handlers re-verify with getUser().
 */

const PROTECTED_PREFIXES = [
  "/onboarding",
  "/welcome",
  "/dashboard",
  "/academy",
];
const AUTH_PAGES = new Set([
  "/login",
  "/register",
  "/join/student",
  "/join/instructor",
]);

const STUDENT_AUTH_REDIRECTS = new Set([
  "/login",
  "/register",
  "/join/instructor",
]);
// Student pages live on academy sites only. SANAD itself is the instructors' platform.
const STUDENT_PREFIXES = [
  "/dashboard/explore",
  "/dashboard/learning",
  "/dashboard/certificates",
];
const INSTRUCTOR_PREFIXES = [
  "/dashboard/academy",
  "/dashboard/courses",
  "/dashboard/students",
  "/dashboard/rag-demo",
];

export async function proxy(request) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // getUser() revalidates with the auth server and refreshes the cookie.
  // Do not swap this for getSession(), which only decodes the cookie.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  // <slug>.<root domain> serves that academy's public page.
  const root = rootDomain();
  const academySlug = slugFromHost(requestHost(request.headers), root);

  // NFR04: a newer sign-in (another device) replaced this session. API routes skip this
  // extra lookup: the replaced session was deleted, so their own getUser() refuses it.
  if (user && !pathname.startsWith("/api/")) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const current = await sessionIsCurrent(supabase, session?.access_token);
    if (!current) {
      // Clears the cookies on both the request and `response` (see setAll above).
      await supabase.auth.signOut({ scope: "local" });
      // The auth callback continues signed out; pages go to sign-in with a notice.
      if (pathname.startsWith("/auth/")) return response;
      const url = new URL(
        academySlug ? "/join/student" : "/login",
        request.url,
      );
      url.searchParams.set("error", "session_replaced");
      url.searchParams.set("next", pathname + search);
      const redirect = NextResponse.redirect(url);
      for (const cookie of response.cookies.getAll())
        redirect.cookies.set(cookie);
      return redirect;
    }
  }
  const academyPath =
    pathname === "/" ? "" : pathname.match(/^\/courses\/[^/]+\/?$/)?.[0];
  if (academySlug && academyPath !== undefined) {
    const rewrite = NextResponse.rewrite(
      new URL(`/a/${academySlug}${academyPath}`, request.url),
    );
    for (const cookie of response.cookies.getAll()) rewrite.cookies.set(cookie);
    return rewrite;
  }
  // Academy subdomains are student-only: no instructor sign-in or tools.
  if (academySlug) {
    if (STUDENT_AUTH_REDIRECTS.has(pathname)) {
      const next = request.nextUrl.searchParams.get("next") ?? "/";
      const url = new URL("/join/student", request.url);
      url.searchParams.set("next", next);
      return NextResponse.redirect(url);
    }
    if (INSTRUCTOR_PREFIXES.some((p) => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  } else if (
    root &&
    STUDENT_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    // On SANAD, learning happens on each academy's own site; the dashboard lists them.
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // The old /a/<slug> path moves to the academy's own address.
  const legacy =
    root && !academySlug
      ? pathname.match(/^\/a\/([^/]+)(\/courses\/[^/]+)?\/?$/)
      : null;
  if (legacy) {
    return NextResponse.redirect(
      academyUrl(legacy[1], siteRoot(requestHost(request.headers), root)) +
        (legacy[2] ?? ""),
    );
  }

  if (
    pathname === "/join/student" &&
    !isAcademyStudentJoin({
      onAcademyHost: Boolean(academySlug),
      next: request.nextUrl.searchParams.get("next"),
    })
  ) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (!user && PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (user && AUTH_PAGES.has(pathname)) {
    // Already signed in: go where the link was heading (validated), else home.
    const target = safeRedirectPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(target, request.url));
  }

  return response;
}

export const config = {
  // Skip static assets and image optimisation; everything else refreshes.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|logo.png|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
