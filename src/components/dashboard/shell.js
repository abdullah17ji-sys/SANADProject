"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { DashboardHeader } from "@/components/dashboard/header";
import { LiveRefresh } from "@/components/dashboard/live-refresh";
import { LiveCallProvider } from "@/components/live/live-call-provider";

export function DashboardShell({
  userId,
  name,
  email,
  photoUrl,
  academy,
  instructor,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <LiveCallProvider>
    <div className="flex min-h-screen w-full bg-paper">
      {instructor ? <LiveRefresh userId={userId} /> : null}
      <DashboardSidebar
        name={name}
        email={email}
        photoUrl={photoUrl}
        academy={academy}
        instructor={instructor}
      />

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setMobileNavOpen(false)}
            className="absolute inset-0 bg-ink/40"
          />
          <div className="shadow-lifted absolute inset-y-0 start-0 w-64">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close"
              className="absolute end-2 top-2 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper-sunken"
            >
              <X className="h-5 w-5" />
            </button>
            <DashboardSidebar
              name={name}
              email={email}
              photoUrl={photoUrl}
              academy={academy}
              instructor={instructor}
              mobile
            />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          name={name}
          email={email}
          photoUrl={photoUrl}
          instructor={instructor}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />
        <main className="flex-1">{children}</main>
      </div>
    </div>
    </LiveCallProvider>
  );
}
