"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { useLocale, useTranslations } from "next-intl";
import {
  Award,
  BookOpen,
  Bell,
  Check,
  CheckCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserRound,
  UserPlus,
  CalendarClock,
  CalendarX,
  Radio,
} from "lucide-react";
import {
  deleteNotificationAction,
  listNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  searchAction,
} from "@/app/dashboard/header-actions";
import { cx, formatDate } from "@/components/courses/ui";
import { ENROLLMENT_EVENT } from "@/lib/realtime/enrollment-live";

const POLL_MS = 60_000;

/* ----------------------------------------------------------------- create */

const CREATE_ITEMS = [
  { key: "course", href: "/dashboard/courses/new", icon: BookOpen },
  { key: "quiz", href: "/dashboard/courses", icon: ClipboardList },
  { key: "material", href: "/dashboard/courses", icon: FileText },
];

/** Instructor-only: students don't create courses. */
export function CreateMenu() {
  const t = useTranslations("Dashboard.createMenu");
  const tc = useTranslations("Dashboard");

  return (
    <Menu.Root>
      {/* Ring stays the page's (ink on paper): it is drawn outside the dark fill. */}
      <Menu.Trigger className="hidden min-h-11 items-center gap-2 rounded-full border-2 border-transparent bg-surface-dark px-5 text-base font-semibold text-white transition-opacity hover:opacity-90 data-[popup-open]:opacity-90 sm:inline-flex">
        <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
        {tc("create")}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 outline-none"
        >
          <Menu.Popup className="shadow-lifted w-64 origin-[var(--transform-origin)] rounded-xl border border-border bg-paper-raised p-1.5 transition-[transform,opacity] duration-150 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {CREATE_ITEMS.map(({ key, href, icon: Icon }) => (
              <Menu.Item
                key={key}
                render={<Link href={href} />}
                className="flex cursor-default items-start gap-3 rounded-lg px-2.5 py-2 outline-none data-[highlighted]:bg-paper-sunken"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warm-50 text-warm-800">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">
                    {t(`${key}.title`)}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {t(`${key}.body`)}
                  </span>
                </span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/* ---------------------------------------------------------- notifications */

const KIND_ICON = {
  enrollment: UserPlus,
  completion: GraduationCap,
  certificate: Award,
  live_scheduled: CalendarClock,
  live_rescheduled: CalendarClock,
  live_cancelled: CalendarX,
  live_started: Radio,
};

/** `triggerClassName` replaces the trigger's look (the shells pass a 44px one). */
export function NotificationsBell({ triggerClassName } = {}) {
  const t = useTranslations("Dashboard.notificationsPanel");
  const tc = useTranslations("Dashboard");
  const locale = useLocale();
  const router = useRouter();
  const [state, setState] = useState({ items: [], unread: 0, loaded: false });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () =>
      listNotificationsAction()
        .then((next) => active && setState({ ...next, loaded: true }))
        .catch(() => {
          // Keep what we have; the next poll retries.
        });
    load();
    const id = setInterval(load, POLL_MS);
    window.addEventListener(ENROLLMENT_EVENT, load);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener(ENROLLMENT_EVENT, load);
    };
  }, [open]);

  async function openItem(n) {
    setOpen(false);
    if (!n.read) {
      setState((s) => ({
        ...s,
        items: s.items.map((i) => (i.id === n.id ? { ...i, read: true } : i)),
        unread: Math.max(0, s.unread - 1),
      }));
      markNotificationReadAction(n.id);
    }
    if (n.url) router.push(n.url);
  }

  async function markAll() {
    setState((s) => ({
      ...s,
      items: s.items.map((i) => ({ ...i, read: true })),
      unread: 0,
    }));
    await markAllNotificationsReadAction();
  }

  async function remove(n) {
    setState((s) => ({
      ...s,
      items: s.items.filter((i) => i.id !== n.id),
      unread: n.read ? s.unread : Math.max(0, s.unread - 1),
    }));
    await deleteNotificationAction(n.id);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={
          state.unread > 0
            ? tc("notificationsUnread", { count: state.unread })
            : tc("notifications")
        }
        className={
          triggerClassName ??
          "relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-ink-soft transition-colors outline-none hover:border-primary/40 hover:text-primary data-[popup-open]:border-primary/40"
        }
      >
        <Bell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        {state.unread > 0 ? (
          // Gold fill keeps dark text in both themes (text-ink turns light in dark mode).
          <span
            aria-hidden="true"
            className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-warm px-1 text-xs font-bold text-warm-foreground tabular-nums"
          >
            {state.unread > 9 ? "9+" : state.unread}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 outline-none"
        >
          <Popover.Popup className="shadow-lifted w-[22rem] max-w-[calc(100vw-1.5rem)] origin-[var(--transform-origin)] rounded-2xl border border-border bg-paper-raised transition-[transform,opacity] duration-150 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <Popover.Title className="text-sm font-semibold text-ink">
                {t("title")}
              </Popover.Title>
              {state.unread > 0 ? (
                <button
                  type="button"
                  onClick={markAll}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-warm-800 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("markAll")}
                </button>
              ) : null}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {!state.loaded ? (
                <div className="flex justify-center py-10">
                  <Loader2
                    className="h-4 w-4 animate-spin text-ink-muted"
                    aria-hidden="true"
                  />
                </div>
              ) : state.items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-50 text-warm-800">
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-sm text-ink-muted">{t("empty")}</p>
                </div>
              ) : (
                <ul>
                  {state.items.map((n) => {
                    const Icon = KIND_ICON[n.kind] ?? Bell;
                    return (
                      <li
                        key={n.id}
                        className={cx(
                          "group flex items-start gap-3 border-t border-border/60 px-4 py-3 first:border-t-0",
                          !n.read && "bg-warm-50/50",
                        )}
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800 ring-1 ring-warm-200/60">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <button
                          type="button"
                          onClick={() => openItem(n)}
                          className="min-w-0 flex-1 text-start"
                        >
                          <span
                            className={cx(
                              "block text-sm text-ink",
                              !n.read && "font-semibold",
                            )}
                          >
                            {t(`kinds.${n.kind}`, {
                              student: n.data.student || t("someone"),
                              course: n.data.course || "",
                              title: n.data.title || "",
                            })}
                          </span>
                          <span className="block text-[11px] text-ink-muted">
                            {formatDate(n.createdAt, locale)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(n)}
                          aria-label={t("delete")}
                          className="shrink-0 rounded-full p-1.5 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 hover:bg-paper-sunken hover:text-danger focus-visible:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="border-t border-border px-4 py-2.5 text-center">
              <Link
                href="/dashboard/settings/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-ink-soft hover:text-ink"
              >
                {t("settings")}
              </Link>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ----------------------------------------------------------------- search */

const GROUPS = [
  { key: "courses", icon: BookOpen },
  { key: "materials", icon: FileText },
  { key: "students", icon: UserRound },
];

export function SearchBox() {
  const t = useTranslations("Dashboard");
  const ts = useTranslations("Dashboard.searchPanel");
  const router = useRouter();
  const wrapper = useRef(null);
  const input = useRef(null);
  const requestId = useRef(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [open, setOpen] = useState(false);

  // Cmd/Ctrl+K focuses the box from anywhere.
  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    function onPointer(e) {
      if (wrapper.current && !wrapper.current.contains(e.target))
        setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, []);

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const data = await searchAction(q);
        if (id === requestId.current) setResults({ q, data });
      } catch {
        if (id === requestId.current) setResults({ q, data: null });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  function go(href) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  const settled = results !== null && results.q === q;
  const found = settled ? results.data : null;
  const total = found ? GROUPS.reduce((n, g) => n + found[g.key].length, 0) : 0;
  const showPanel = open && q.length >= 2;

  return (
    <div ref={wrapper} className="relative w-full max-w-sm">
      <Search
        className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-faint"
        aria-hidden="true"
      />
      <input
        ref={input}
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
        placeholder={t("search")}
        aria-label={t("search")}
        className="h-9 w-full rounded-full border border-border bg-paper-raised ps-9 pe-4 text-[13px] text-ink transition-colors outline-none placeholder:text-ink-faint focus:border-primary/50"
      />
      {showPanel ? (
        <div className="shadow-lifted absolute inset-x-0 top-11 z-50 max-h-96 overflow-y-auto rounded-2xl border border-border bg-paper-raised p-1.5">
          {!settled ? (
            <div className="flex justify-center py-6">
              <Loader2
                className="h-4 w-4 animate-spin text-ink-muted"
                aria-hidden="true"
              />
            </div>
          ) : total === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-muted">
              {ts("noResults")}
            </p>
          ) : (
            GROUPS.filter((g) => found[g.key].length > 0).map(
              ({ key, icon: Icon }) => (
                <div key={key} className="py-1">
                  <p className="px-3 pt-1 pb-1 text-[10px] font-semibold tracking-[0.18em] text-ink-muted uppercase">
                    {ts(`groups.${key}`)}
                  </p>
                  {found[key].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => go(r.href)}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-paper-sunken"
                    >
                      <Icon
                        className="h-4 w-4 shrink-0 text-warm-800"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">
                          {r.title}
                        </span>
                        {r.subtitle ? (
                          <span className="block truncate text-[11px] text-ink-muted">
                            {r.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ))}
                </div>
              ),
            )
          )}
        </div>
      ) : null}
    </div>
  );
}
