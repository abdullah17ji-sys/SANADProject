import { redirect } from "next/navigation";

/**
 * The old post-sign-up landing pad. Sign-in now lands on /dashboard, which
 * shows each audience its own home; this route stays only so old links and
 * bookmarks still work.
 */
export default function WelcomePage() {
  redirect("/dashboard");
}
