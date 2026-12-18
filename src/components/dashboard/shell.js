"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { SkipLink } from "@/components/dashboard/shell-controls";
import { X } from "lucide-react";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { DashboardHeader } from "@/components/dashboard/header";
import { StudentShell } from "@/components/dashboard/student-shell";
import { LiveRefresh } from "@/components/dashboard/live-refresh";
import { LiveCallProvider } from "@/components/live/live-call-provider";

// The desktop sidebar can fold into an icon rail; the choice is kept in this browser.
const SIDEBAR_KEY = "sanad:sidebar-collapsed";
const sidebarListeners = new Set();
function subscribeSidebar(fn) {
  sidebarListeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    sidebarListeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function readSidebar() {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Instructors get the green sidebar and a top bar (57:2). Students, and anyone on
 * an academy's own site (that academy's student area), get the green top bar (60:2).
 */
export function DashboardShell({
  userId,
  name,
  email,
  photoUrl,
  academy,
  instructor,
  portal = null,
  children,
}) {
  return (
    <LiveCallProvider>
      {instructor ? <LiveRefresh userId={userId} /> : null}
      {instructor && !portal ? (
        <InstructorShell
          name={name}
          email={email}
          photoUrl={photoUrl}
          academy={academy}
        >
          {children}
        </InstructorShell>
      ) : (
        <StudentShell
          name={name}
          email={email}
          photoUrl={photoUrl}
          portal={portal}
          instructor={instructor}
        >
          {children}
        </StudentShell>
      )}
    </LiveCallProvider>
  );
}

function InstructorShell({ name, email, photoUrl, academy, children }) {
  const t = useTranslations("Dashboard");
  const pathname = usePathname();
  const drawerId = useId();
  const closeRef = useRef(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Following a link in the drawer closes it.
  const [drawerPath, setDrawerPath] = useState(pathname);
  if (drawerPath !== pathname) {
    setDrawerPath(pathname);
    setMobileNavOpen(false);
  }

  // A modal drawer: focus moves in, Escape closes, focus goes back to the opener.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const opener = document.activeElement;
    closeRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === "Escape") setMobileNavOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [mobileNavOpen]);
  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    readSidebar,
    () => false,
  );
  const toggleSidebar = useCallback(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, readSidebar() ? "0" : "1");
    } catch {}
    sidebarListeners.forEach((fn) => fn());
  }, []);
  const user = { name, email, photoUrl, academy };

  return (
    <div className="app-bg flex min-h-screen w-full">
      <SkipLink />
      <DashboardSidebar
        {...user}
        collapsed={collapsed}
        onToggle={toggleSidebar}
      />

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          {/* Pointer-only scrim; the X is the one named close control. */}
          <div
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
            className="absolute inset-0 bg-black/50"
          />
          <div
            id={drawerId}
            role="dialog"
            aria-modal="true"
            aria-label={t("sidebar.navLabel")}
            className="absolute inset-y-0 start-0 flex"
          >
            <button
              ref={closeRef}
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label={t("closeNav")}
              data-surface="green"
              className="absolute end-9 top-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <DashboardSidebar {...user} mobile />
          </div>
        </div>
      ) : null}

      {/* Inert while the drawer is open, so focus stays inside it. */}
      <div
        inert={mobileNavOpen || undefined}
        className="flex min-w-0 flex-1 flex-col"
      >
        <DashboardHeader
          name={name}
          email={email}
          photoUrl={photoUrl}
          instructor
          onOpenMobileNav={() => setMobileNavOpen(true)}
          navOpen={mobileNavOpen}
          navId={drawerId}
        />
        <main id="main" tabIndex={-1} className="flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
