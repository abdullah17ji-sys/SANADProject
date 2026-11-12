"use client";

import { createContext, useContext } from "react";
import { academyLabel, academyUrl, rootDomain } from "@/lib/academies/url";

// The root domain with the port this request came in on (see siteRoot). Set by the dashboard
// layout from the request's Host, so server and browser render the same academy links.
const SiteRootContext = createContext(null);

export function SiteRootProvider({ root, children }) {
  return (
    <SiteRootContext.Provider value={root}>{children}</SiteRootContext.Provider>
  );
}

/** Academy address helpers bound to the visitor's root (configured root outside a provider). */
export function useAcademyLinks() {
  const root = useContext(SiteRootContext) ?? rootDomain();
  return {
    root,
    academyUrl: (slug) => academyUrl(slug, root),
    academyLabel: (slug) => academyLabel(slug, root),
  };
}
