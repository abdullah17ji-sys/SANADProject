import { headers } from "next/headers";
import { requestHost, slugFromHost } from "@/lib/academies/url";

/**
 * Which site the request is on. SANAD itself (the root domain) is the instructors' platform;
 * <slug>.<root> is that academy's student site. The same account is an instructor on SANAD
 * and a student on academy sites, including on its own academy's site (decided 2026-11-12).
 *
 * Server-only (reads the request's Host header). Outside a request it reports SANAD.
 */
export async function academySlugOfRequest() {
  try {
    return slugFromHost(requestHost(await headers()));
  } catch {
    return null;
  }
}

export async function onAcademySite() {
  return Boolean(await academySlugOfRequest());
}
